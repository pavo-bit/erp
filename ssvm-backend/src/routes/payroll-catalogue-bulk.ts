import { randomUUID } from "node:crypto";
import { Router, Response } from "express";
import multer from "multer";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import { Prisma } from "@prisma/client";
import { AuthRequest, authenticate } from "../middleware/auth";
import { requirePayrollPermission } from "../lib/payroll-permissions";
import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import {
  ELIGIBLE_EMPLOYEE_ROLES,
  isEligibleEmployeeRole,
} from "../lib/employee-eligibility";
import {
  inferWageClassification,
  roundMoney,
  VALID_WAGE_CLASSIFICATIONS,
} from "../lib/payroll-calculator";
import { toDecimal } from "../lib/money";

const router = Router();
const payrollView = requirePayrollPermission("PAYROLL_VIEW");
const componentManager = requirePayrollPermission("PAYROLL_COMPONENT_MANAGE");
const assignmentCreator = requirePayrollPermission("PAYROLL_ASSIGNMENT_CREATE");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

type RawRow = Record<string, any>;
type TenantTx = Prisma.TransactionClient;

function schoolIdFor(req: AuthRequest): string | null {
  if (req.user?.role !== "SUPER_ADMIN") return req.user?.schoolId ?? null;
  const fromQuery = typeof req.query.schoolId === "string" ? req.query.schoolId : null;
  const fromBody = typeof req.body?.schoolId === "string" ? req.body.schoolId : null;
  return fromQuery || fromBody || null;
}

function requireSchool(req: AuthRequest, res: Response): string | null {
  const schoolId = schoolIdFor(req);
  if (!schoolId) {
    res.status(400).json({ success: false, error: "A school context is required." });
    return null;
  }
  return schoolId;
}

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function csvCell(value: unknown): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}

async function audit(
  tx: TenantTx,
  schoolId: string,
  userId: string,
  action: string,
  entity: string,
  entityId: string,
  details: Record<string, unknown>,
): Promise<void> {
  await tx.$executeRawUnsafe(
    'INSERT INTO "audit_logs" ("id", "schoolId", "userId", "action", "entity", "entityId", "details", "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())',
    randomUUID(), schoolId, userId, action, entity, entityId, JSON.stringify(details),
  );
}

// ═══════════════════════════════════════════════
// Component Catalogue (versioned, school-scoped)
// ═══════════════════════════════════════════════

router.get("/component-catalogue", authenticate, payrollView, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const activeOnly = req.query.activeOnly === "true";
  try {
    const rows = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        `SELECT "id", "code", "name", "kind", "calculation", "defaultAmount", "defaultPercentage", "statutoryClassification", "isActive", "version", "effectiveFrom"::text AS "effectiveFrom", "createdAt", "updatedAt" FROM "salary_component_catalogue" WHERE "schoolId" = $1 ${activeOnly ? 'AND "isActive" = TRUE' : ""} ORDER BY "code" ASC, "version" DESC`,
        schoolId,
      ),
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    logger.error({ err: error }, "Load salary component catalogue failed");
    res.status(500).json({ success: false, error: "Unable to load component catalogue" });
  }
});

router.post("/component-catalogue", authenticate, componentManager, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const code = String(req.body?.code ?? "").trim().toUpperCase();
  const name = String(req.body?.name ?? "").trim();
  const kind = String(req.body?.kind ?? "").trim().toUpperCase();
  const calculation = String(req.body?.calculation ?? "").trim().toUpperCase();
  const effectiveFrom = isValidDateKey(req.body?.effectiveFrom)
    ? String(req.body.effectiveFrom)
    : new Date().toISOString().slice(0, 10);
  const statutoryClassification = inferWageClassification(code, req.body?.statutoryClassification);

  if (!/^[A-Z0-9_-]{2,24}$/.test(code) || !name || !["EARNING", "DEDUCTION"].includes(kind) ||
      !["FIXED", "PERCENT_OF_BASIC"].includes(calculation)) {
    res.status(400).json({ success: false, error: "Provide valid code, name, kind (EARNING/DEDUCTION), and calculation (FIXED/PERCENT_OF_BASIC)." });
    return;
  }
  if (req.body?.statutoryClassification !== undefined &&
      !(VALID_WAGE_CLASSIFICATIONS as readonly string[]).includes(String(req.body.statutoryClassification).toUpperCase())) {
    res.status(400).json({ success: false, error: "Invalid statutoryClassification." });
    return;
  }

  const defaultAmount = calculation === "FIXED" && req.body?.defaultAmount !== undefined && req.body?.defaultAmount !== null
    ? roundMoney(toDecimal(req.body.defaultAmount))
    : null;
  const defaultPercentage = calculation === "PERCENT_OF_BASIC" && req.body?.defaultPercentage !== undefined && req.body?.defaultPercentage !== null
    ? roundMoney(toDecimal(req.body.defaultPercentage))
    : null;
  if ((defaultAmount !== null && defaultAmount < 0) || (defaultPercentage !== null && defaultPercentage < 0)) {
    res.status(400).json({ success: false, error: "Default amounts and percentages must be non-negative." });
    return;
  }

  try {
    const created = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const existing = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT COALESCE(MAX("version"), 0) AS "maxVersion" FROM "salary_component_catalogue" WHERE "schoolId" = $1 AND "code" = $2',
        schoolId, code,
      );
      const nextVersion = Number(existing[0]?.maxVersion ?? 0) + 1;
      const id = randomUUID();
      await tx.$executeRawUnsafe(
        'INSERT INTO "salary_component_catalogue" ("id", "schoolId", "code", "name", "kind", "calculation", "defaultAmount", "defaultPercentage", "statutoryClassification", "isActive", "version", "effectiveFrom", "createdById", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10, $11::date, $12, NOW(), NOW())',
        id, schoolId, code, name, kind, calculation, defaultAmount, defaultPercentage, statutoryClassification, nextVersion, effectiveFrom, req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "SALARY_COMPONENT_CATALOGUE_CREATED", "SalaryComponentCatalogue", id, {
        code, version: nextVersion, kind, calculation, statutoryClassification, effectiveFrom,
      });
      return { id, code, name, kind, calculation, defaultAmount, defaultPercentage, statutoryClassification, version: nextVersion, effectiveFrom, isActive: true };
    });
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    logger.error({ err: error }, "Create salary component catalogue failed");
    res.status(500).json({ success: false, error: "Unable to create component catalogue entry" });
  }
});

router.patch("/component-catalogue/:id/status", authenticate, componentManager, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const id = String(req.params.id);
  const isActive = Boolean(req.body?.isActive);
  try {
    const updated = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "code", "version" FROM "salary_component_catalogue" WHERE "schoolId" = $1 AND "id" = $2 LIMIT 1',
        schoolId, id,
      );
      if (!rows.length) return null;
      await tx.$executeRawUnsafe(
        'UPDATE "salary_component_catalogue" SET "isActive" = $3, "updatedById" = $4, "updatedAt" = NOW() WHERE "schoolId" = $1 AND "id" = $2',
        schoolId, id, isActive, req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "SALARY_COMPONENT_CATALOGUE_STATUS_CHANGED", "SalaryComponentCatalogue", id, {
        code: rows[0].code, version: rows[0].version, isActive,
      });
      return { id, isActive };
    });
    if (!updated) return void res.status(404).json({ success: false, error: "Catalogue component not found." });
    res.json({ success: true, data: updated });
  } catch (error) {
    logger.error({ err: error }, "Update component catalogue status failed");
    res.status(500).json({ success: false, error: "Unable to update component status" });
  }
});

// ═══════════════════════════════════════════════
// Bulk Salary Assignment Import (CSV / XLSX)
// ═══════════════════════════════════════════════

const BULK_HEADERS = [
  "employeeEmail",
  "employeeId",
  "effectiveFrom",
  "basicPay",
  "calendarCode",
  "pfCovered",
  "esiCovered",
  "ptCovered",
  "tdsMonthlyAmount",
  "componentCode",
  "componentAmount",
];

router.get("/assignments/bulk/template", authenticate, payrollView, async (req: AuthRequest, res: Response) => {
  const format = String(req.query.format ?? "csv").toLowerCase();
  const sampleRow = ["teacher@school.edu", "", "2026-11-01", "30000", "SCHOOL", "false", "false", "false", "0", "HRA", "6000"];

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Salary_Assignments");
    sheet.addRow(BULK_HEADERS);
    sheet.addRow(sampleRow);
    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="salary-assignments-template.xlsx"');
    res.send(Buffer.from(buffer));
    return;
  }

  const csv = [BULK_HEADERS.map(csvCell).join(","), sampleRow.map(csvCell).join(",")].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="salary-assignments-template.csv"');
  res.send(csv);
});

async function parseBulkRows(req: AuthRequest): Promise<{ fileName: string; fileFormat: "CSV" | "XLSX"; rows: RawRow[] }> {
  if (req.file) {
    const fileName = req.file.originalname || "upload.csv";
    const isXlsx = fileName.toLowerCase().endsWith(".xlsx");
    if (isXlsx) {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(req.file.buffer as unknown as ArrayBuffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) return { fileName, fileFormat: "XLSX", rows: [] };
      const headers: string[] = [];
      const rows: RawRow[] = [];
      sheet.eachRow((row, rowNumber) => {
        const values = (row.values as unknown[]).slice(1);
        if (rowNumber === 1) {
          for (const val of values) headers.push(String(val ?? "").trim());
        } else {
          const obj: RawRow = {};
          headers.forEach((h, idx) => { obj[h] = values[idx] ?? ""; });
          if (Object.values(obj).some((v) => String(v ?? "").trim() !== "")) rows.push(obj);
        }
      });
      return { fileName, fileFormat: "XLSX", rows };
    }
    const parsed = Papa.parse<RawRow>(req.file.buffer.toString("utf8"), { header: true, skipEmptyLines: true });
    return { fileName, fileFormat: "CSV", rows: parsed.data };
  }

  if (typeof req.body?.csv === "string") {
    const parsed = Papa.parse<RawRow>(req.body.csv, { header: true, skipEmptyLines: true });
    return { fileName: String(req.body?.fileName ?? "import.csv"), fileFormat: "CSV", rows: parsed.data };
  }
  if (Array.isArray(req.body?.rows)) {
    return { fileName: String(req.body?.fileName ?? "import.json"), fileFormat: "CSV", rows: req.body.rows };
  }
  return { fileName: "empty.csv", fileFormat: "CSV", rows: [] };
}

router.post("/assignments/bulk/preview", authenticate, assignmentCreator, upload.single("file"), async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;

  try {
    const { fileName, fileFormat, rows } = await parseBulkRows(req);
    if (!rows.length) {
      res.status(400).json({ success: false, error: "Provide at least one salary assignment row in CSV, XLSX, or JSON." });
      return;
    }

    const preview = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const [users, existingAssignments, catalogueRows] = await Promise.all([
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "id", "email", "employeeId", "name", role::text AS "role", "isActive", "deletedAt" FROM "users" WHERE "schoolId" = $1',
          schoolId,
        ),
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "userId", "effectiveFrom"::text AS "effectiveFrom", "status" FROM "salary_assignments" WHERE "schoolId" = $1 AND "status" IN (\'PENDING_APPROVAL\', \'APPROVED\', \'ACTIVE\')',
          schoolId,
        ),
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT DISTINCT ON ("code") "code", "name", "kind", "calculation", "defaultAmount", "defaultPercentage", "statutoryClassification", "isActive" FROM "salary_component_catalogue" WHERE "schoolId" = $1 ORDER BY "code", "version" DESC',
          schoolId,
        ),
      ]);

      const byEmail = new Map(users.map((u) => [String(u.email).toLowerCase(), u]));
      const byEmpId = new Map(users.filter((u) => u.employeeId).map((u) => [String(u.employeeId).toLowerCase(), u]));
      const catalogueByCode = new Map(catalogueRows.map((c) => [String(c.code).toUpperCase(), c]));
      const seenKeys = new Set<string>();
      const rowResults: RawRow[] = [];
      let validRows = 0;
      let errorRows = 0;

      for (let idx = 0; idx < rows.length; idx += 1) {
        const raw = rows[idx];
        const rowNumber = idx + 1;
        const email = String(raw.employeeEmail ?? "").trim().toLowerCase();
        const empId = String(raw.employeeId ?? "").trim().toLowerCase();
        const effectiveFrom = String(raw.effectiveFrom ?? "").trim().slice(0, 10);
        const basicPay = Number(raw.basicPay);
        const calendarCode = String(raw.calendarCode || "SCHOOL").trim().toUpperCase();
        const errors: string[] = [];

        const user = (email ? byEmail.get(email) : undefined) ?? (empId ? byEmpId.get(empId) : undefined);
        if (!user || user.deletedAt !== null) {
          errors.push("Employee not found in this school");
        } else {
          if (!user.isActive) errors.push("Employee is inactive");
          if (!isEligibleEmployeeRole(String(user.role))) errors.push(`Role ${user.role} is ineligible for payroll`);
        }

        if (!isValidDateKey(effectiveFrom)) errors.push("Invalid effectiveFrom date (use YYYY-MM-DD)");
        if (!Number.isFinite(basicPay) || basicPay < 0) errors.push("Invalid non-negative basicPay");

        const dupKey = `${user?.id ?? email ?? empId}:${effectiveFrom}`;
        if (seenKeys.has(dupKey)) errors.push("Duplicate employee + effectiveFrom in file");
        seenKeys.add(dupKey);

        if (user && isValidDateKey(effectiveFrom)) {
          const conflict = existingAssignments.find(
            (a) => String(a.userId) === String(user.id) && String(a.effectiveFrom).slice(0, 10) >= effectiveFrom,
          );
          if (conflict) errors.push(`Conflicts with existing ${conflict.status} assignment from ${String(conflict.effectiveFrom).slice(0, 10)}`);
        }

        const componentCode = String(raw.componentCode ?? "").trim().toUpperCase();
        const componentAmount = raw.componentAmount !== undefined && raw.componentAmount !== "" ? Number(raw.componentAmount) : null;
        let resolvedComponent: Record<string, unknown> | null = null;
        if (componentCode) {
          const cat = catalogueByCode.get(componentCode);
          if (cat && !cat.isActive) {
            errors.push(`Catalogue component ${componentCode} is inactive`);
          } else if (componentAmount !== null && (!Number.isFinite(componentAmount) || componentAmount < 0)) {
            errors.push("Invalid componentAmount");
          } else {
            resolvedComponent = {
              code: componentCode,
              name: cat ? String(cat.name) : componentCode,
              kind: cat ? String(cat.kind) : "EARNING",
              calculation: cat ? String(cat.calculation) : "FIXED",
              statutoryClassification: cat ? String(cat.statutoryClassification) : inferWageClassification(componentCode),
              amount: componentAmount ?? (cat?.defaultAmount ? Number(cat.defaultAmount) : 0),
              percentage: cat?.defaultPercentage ? Number(cat.defaultPercentage) : null,
            };
          }
        }

        if (errors.length > 0) errorRows += 1;
        else validRows += 1;

        rowResults.push({
          rowNumber,
          valid: errors.length === 0,
          errors,
          userId: user?.id ?? null,
          employeeName: user?.name ?? null,
          employeeEmail: email || null,
          employeeId: empId || null,
          effectiveFrom,
          basicPay: Number.isFinite(basicPay) ? roundMoney(basicPay) : null,
          calendarCode,
          statutoryProfile: {
            pfCovered: String(raw.pfCovered ?? "").toLowerCase() === "true",
            esiCovered: String(raw.esiCovered ?? "").toLowerCase() === "true",
            ptCovered: String(raw.ptCovered ?? "").toLowerCase() === "true",
            tdsMonthlyAmount: Number(raw.tdsMonthlyAmount ?? 0) || 0,
          },
          component: resolvedComponent,
        });
      }

      const importId = randomUUID();
      await tx.$executeRawUnsafe(
        'INSERT INTO "salary_bulk_imports" ("id", "schoolId", "fileName", "fileFormat", "status", "totalRows", "validRows", "errorRows", "rowResults", "createdById", "createdAt") VALUES ($1, $2, $3, $4, \'PREVIEW\', $5, $6, $7, $8::jsonb, $9, NOW())',
        importId, schoolId, fileName, fileFormat, rows.length, validRows, errorRows, JSON.stringify(rowResults), req.user!.id,
      );

      return { importId, fileName, fileFormat, totalRows: rows.length, validRows, errorRows, rows: rowResults };
    });

    res.status(201).json({ success: true, data: preview });
  } catch (error) {
    logger.error({ err: error }, "Bulk salary assignment preview failed");
    res.status(500).json({ success: false, error: "Unable to preview bulk salary import" });
  }
});

router.post("/assignments/bulk/:importId/commit", authenticate, assignmentCreator, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const importId = String(req.params.importId);

  try {
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const imports = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "status", "rowResults", "validRows", "errorRows" FROM "salary_bulk_imports" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, importId,
      );
      const batch = imports[0];
      if (!batch) throw new Error("IMPORT_NOT_FOUND");
      if (batch.status !== "PREVIEW") throw new Error("IMPORT_ALREADY_PROCESSED");

      const rowResults = Array.isArray(batch.rowResults) ? batch.rowResults : [];
      const validEntries = rowResults.filter((r: RawRow) => Boolean(r.valid) && r.userId);
      if (!validEntries.length) throw new Error("NO_VALID_ROWS");

      const createdIds: string[] = [];
      for (const entry of validEntries) {
        const userId = String(entry.userId);
        const effectiveFrom = String(entry.effectiveFrom);
        const history = await tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "id", "effectiveFrom"::text AS "effectiveFrom", "status", "version" FROM "salary_assignments" WHERE "schoolId" = $1 AND "userId" = $2 ORDER BY "version" DESC FOR UPDATE',
          schoolId, userId,
        );
        const blocking = history.find(
          (h) => ["PENDING_APPROVAL", "APPROVED", "ACTIVE"].includes(String(h.status)) && String(h.effectiveFrom).slice(0, 10) >= effectiveFrom,
        );
        if (blocking) throw new Error("BULK_CONFLICT:" + (entry.employeeName ?? userId));

        const nextVersion = history.reduce((max, h) => Math.max(max, Number(h.version ?? 0)), 0) + 1;
        const previousActive = history.find((h) => ["ACTIVE", "APPROVED"].includes(String(h.status)));
        const assignmentId = randomUUID();

        await tx.$executeRawUnsafe(
          'INSERT INTO "salary_assignments" ("id", "schoolId", "userId", "effectiveFrom", "basicPay", "payFrequency", "currencyCode", "calendarCode", "statutoryProfile", "status", "version", "previousAssignmentId", "createdById", "createdAt") VALUES ($1, $2, $3, $4::date, $5, \'MONTHLY\', \'INR\', $6, $7::jsonb, \'PENDING_APPROVAL\', $8, $9, $10, NOW())',
          assignmentId, schoolId, userId, effectiveFrom, roundMoney(entry.basicPay), String(entry.calendarCode || "SCHOOL"), JSON.stringify(entry.statutoryProfile ?? {}), nextVersion, previousActive ? String(previousActive.id) : null, req.user!.id,
        );

        if (entry.component) {
          const c = entry.component as RawRow;
          await tx.$executeRawUnsafe(
            'INSERT INTO "salary_components" ("id", "schoolId", "assignmentId", "code", "name", "kind", "calculation", "statutoryClassification", "amount", "percentage", "isActive", "sortOrder", "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, 0, NOW())',
            randomUUID(), schoolId, assignmentId, String(c.code), String(c.name), String(c.kind), String(c.calculation), String(c.statutoryClassification || "ALLOWANCE"), c.calculation === "FIXED" ? roundMoney(c.amount ?? 0) : null, c.calculation === "PERCENT_OF_BASIC" ? roundMoney(c.percentage ?? 0) : null,
          );
        }
        createdIds.push(assignmentId);
      }

      await tx.$executeRawUnsafe(
        'UPDATE "salary_bulk_imports" SET "status" = \'COMMITTED\', "createdAssignmentIds" = $3::jsonb, "committedAt" = NOW() WHERE "schoolId" = $1 AND "id" = $2',
        schoolId, importId, JSON.stringify(createdIds),
      );
      await audit(tx, schoolId, req.user!.id, "SALARY_BULK_IMPORT_COMMITTED", "SalaryBulkImport", importId, {
        createdCount: createdIds.length, createdAssignmentIds: createdIds,
      });
      return { importId, status: "COMMITTED", createdCount: createdIds.length, createdAssignmentIds: createdIds };
    });
    res.json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "IMPORT_NOT_FOUND") return void res.status(404).json({ success: false, error: "Bulk import batch not found." });
    if (message === "IMPORT_ALREADY_PROCESSED") return void res.status(409).json({ success: false, error: "This bulk import batch has already been committed." });
    if (message === "NO_VALID_ROWS") return void res.status(422).json({ success: false, error: "No valid rows to commit." });
    if (message.startsWith("BULK_CONFLICT:")) return void res.status(409).json({ success: false, error: "Salary date conflict for " + message.split(":")[1] });
    logger.error({ err: error }, "Commit bulk salary import failed");
    res.status(500).json({ success: false, error: "Unable to commit bulk salary import" });
  }
});

router.get("/assignments/bulk/history", authenticate, payrollView, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const rows = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "fileName", "fileFormat", "status", "totalRows", "validRows", "errorRows", "createdAssignmentIds", "createdById", "committedAt", "createdAt" FROM "salary_bulk_imports" WHERE "schoolId" = $1 ORDER BY "createdAt" DESC LIMIT 50',
        schoolId,
      ),
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    logger.error({ err: error }, "Read bulk salary import history failed");
    res.status(500).json({ success: false, error: "Unable to load bulk import history" });
  }
});

export { ELIGIBLE_EMPLOYEE_ROLES };
export default router;
