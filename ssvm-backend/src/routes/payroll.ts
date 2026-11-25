import { randomUUID } from "node:crypto";
import { Router, Response } from "express";
import { AuthRequest, authenticate, requireRole } from "../middleware/auth";
import { Prisma, LedgerReferenceType, LedgerModule, LedgerSource } from "@prisma/client";
import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import { LedgerService } from "../services/ledger.service";
import {
  calculateStatutoryDeductions,
  prorateMonthlyAmount,
  roundMoney,
  StatutorySetting,
  EmployeeStatutoryProfile,
} from "../lib/payroll-calculator";
import {
  ELIGIBLE_EMPLOYEE_ROLES,
  EmployeeEligibilityError,
  assertEligibleEmployeeInTx,
} from "../lib/employee-eligibility";

const router = Router();
const payrollAccess = requireRole("ERP_ADMIN", "HR", "ACCOUNTANT");
const payrollEditor = requireRole("ERP_ADMIN", "HR", "ACCOUNTANT");
const erpAdmin = requireRole("ERP_ADMIN");

type RawRow = Record<string, any>;
type TenantTx = Prisma.TransactionClient;

function schoolIdFor(req: AuthRequest): string | null {
  if (req.user?.role !== "SUPER_ADMIN") return req.user?.schoolId ?? null;
  const fromQuery = typeof req.query.schoolId === "string" ? req.query.schoolId : null;
  const fromBody = typeof req.body?.schoolId === "string" ? req.body.schoolId : null;
  return fromQuery || fromBody || null;
}

function dateKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function objectValue(value: unknown): Record<string, any> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, any>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function jsonValue(value: unknown, fallback: unknown): string {
  try {
    return JSON.stringify(value ?? fallback);
  } catch {
    return JSON.stringify(fallback);
  }
}

function requireSchool(req: AuthRequest, res: Response): string | null {
  const schoolId = schoolIdFor(req);
  if (!schoolId) {
    res.status(400).json({ success: false, error: "A school context is required. Select a school before opening payroll." });
    return null;
  }
  return schoolId;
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

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return '"' + text.replace(/"/g, '""') + '"';
}

router.get("/employees", authenticate, payrollAccess, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const eligibleRoles = [...ELIGIBLE_EMPLOYEE_ROLES];
    const employees = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "name", "email", role::text AS "role", "employeeId", "department" FROM "users" WHERE "schoolId" = $1 AND "isActive" = TRUE AND "deletedAt" IS NULL AND role::text = ANY($2::text[]) ORDER BY "name" ASC',
        schoolId,
        eligibleRoles,
      ),
    );
    res.json({ success: true, data: employees });
  } catch (error) {
    logger.error({ err: error }, "Payroll employee list failed");
    res.status(500).json({ success: false, error: "Unable to load employees" });
  }
});

router.get("/assignments", authenticate, payrollAccess, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const assignments = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT a."id", a."userId", u."name" AS "employeeName", u."email", u."employeeId", u."department", u.role::text AS "employeeRole", a."effectiveFrom"::text AS "effectiveFrom", a."effectiveTo"::text AS "effectiveTo", a."basicPay", a."payFrequency", a."currencyCode", a."calendarCode", a."statutoryProfile", a."status", a."version", a."previousAssignmentId", a."createdById", a."approvedById", a."approvedAt", a."rejectedById", a."rejectedAt", a."rejectionReason", a."supersededAt", a."createdAt", COALESCE((SELECT json_agg(json_build_object(\'id\', c."id", \'code\', c."code", \'name\', c."name", \'kind\', c."kind", \'calculation\', c."calculation", \'amount\', c."amount", \'percentage\', c."percentage", \'isActive\', c."isActive", \'sortOrder\', c."sortOrder") ORDER BY c."sortOrder") FROM "salary_components" c WHERE c."assignmentId" = a."id" AND c."schoolId" = a."schoolId"), \'[]\'::json) AS "components" FROM "salary_assignments" a INNER JOIN "users" u ON u."id" = a."userId" AND u."schoolId" = a."schoolId" WHERE a."schoolId" = $1 ORDER BY a."effectiveFrom" DESC, a."version" DESC, u."name" ASC LIMIT 500',
        schoolId,
      ),
    );
    res.json({ success: true, data: assignments });
  } catch (error) {
    logger.error({ err: error }, "Payroll assignment list failed");
    res.status(500).json({ success: false, error: "Unable to load salary assignments" });
  }
});

router.post("/assignments", authenticate, payrollEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const userId = String(req.body?.userId ?? "");
  const effectiveFrom = req.body?.effectiveFrom;
  const basicPay = Number(req.body?.basicPay);
  const calendarCode = String(req.body?.calendarCode ?? "SCHOOL").trim().toUpperCase();
  const components = Array.isArray(req.body?.components) ? req.body.components : [];
  const statutoryProfile = objectValue(req.body?.statutoryProfile);
  if (!userId || !isValidDateKey(effectiveFrom) || !Number.isFinite(basicPay) || basicPay < 0 || !calendarCode) {
    res.status(400).json({ success: false, error: "Provide employee, effective date, non-negative monthly basic pay and calendar code." });
    return;
  }
  for (const component of components) {
    if (!component || !/^[A-Z0-9_-]{2,24}$/.test(String(component.code ?? "").toUpperCase()) ||
        !String(component.name ?? "").trim() ||
        !["EARNING", "DEDUCTION"].includes(String(component.kind).toUpperCase()) ||
        !["FIXED", "PERCENT_OF_BASIC"].includes(String(component.calculation).toUpperCase())) {
      res.status(400).json({ success: false, error: "Invalid salary component. Use EARNING/DEDUCTION and FIXED/PERCENT_OF_BASIC." });
      return;
    }
    const amount = Number(component.amount ?? 0);
    const percentage = Number(component.percentage ?? 0);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(percentage) || percentage < 0 ||
        (String(component.calculation).toUpperCase() === "FIXED" && amount < 0)) {
      res.status(400).json({ success: false, error: "Salary component amounts and percentages must be non-negative." });
      return;
    }
  }

  try {
    const assignmentId = randomUUID();
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await assertEligibleEmployeeInTx(tx, schoolId, userId);

      const history = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "effectiveFrom"::text AS "effectiveFrom", "effectiveTo"::text AS "effectiveTo", "status", "version" FROM "salary_assignments" WHERE "schoolId" = $1 AND "userId" = $2 ORDER BY "version" DESC, "effectiveFrom" DESC FOR UPDATE',
        schoolId, userId,
      );
      const blocking = history.find((entry) =>
        ["PENDING_APPROVAL", "APPROVED", "ACTIVE"].includes(String(entry.status)) &&
        dateKey(entry.effectiveFrom) >= effectiveFrom,
      );
      if (blocking) throw new Error("SALARY_ASSIGNMENT_DATE_CONFLICT");

      const nextVersion = history.reduce((max, entry) => Math.max(max, Number(entry.version ?? 0)), 0) + 1;
      const previousActive = history.find((entry) => ["ACTIVE", "APPROVED"].includes(String(entry.status)));

      await tx.$executeRawUnsafe(
        'INSERT INTO "salary_assignments" ("id", "schoolId", "userId", "effectiveFrom", "basicPay", "payFrequency", "currencyCode", "calendarCode", "statutoryProfile", "status", "version", "previousAssignmentId", "createdById", "createdAt") VALUES ($1, $2, $3, $4::date, $5, \'MONTHLY\', \'INR\', $6, $7::jsonb, \'PENDING_APPROVAL\', $8, $9, $10, NOW())',
        assignmentId, schoolId, userId, effectiveFrom, roundMoney(basicPay), calendarCode, jsonValue(statutoryProfile, {}), nextVersion, previousActive ? String(previousActive.id) : null, req.user!.id,
      );

      for (let index = 0; index < components.length; index += 1) {
        const component = components[index];
        const id = randomUUID();
        const kind = String(component.kind).toUpperCase();
        const calculation = String(component.calculation).toUpperCase();
        const amount = calculation === "FIXED" ? roundMoney(Number(component.amount ?? 0)) : null;
        const percentage = calculation === "PERCENT_OF_BASIC" ? roundMoney(Number(component.percentage ?? 0)) : null;
        await tx.$executeRawUnsafe(
          'INSERT INTO "salary_components" ("id", "schoolId", "assignmentId", "code", "name", "kind", "calculation", "amount", "percentage", "isActive", "sortOrder", "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10, NOW())',
          id, schoolId, assignmentId, String(component.code).toUpperCase(), String(component.name).trim(), kind, calculation, amount, percentage, index,
        );
      }
      await audit(tx, schoolId, req.user!.id, "SALARY_ASSIGNMENT_CREATED", "SalaryAssignment", assignmentId, {
        userId, effectiveFrom, basicPay: roundMoney(basicPay), componentCount: components.length,
      });
    });
    res.status(201).json({ success: true, data: { id: assignmentId, status: "PENDING_APPROVAL" } });
  } catch (error) {
    if (error instanceof EmployeeEligibilityError) {
      res.status(error.statusCode).json({ success: false, error: error.message, code: error.code });
      return;
    }
    const message = error instanceof Error ? error.message : "";
    const pgCode = (error as { code?: string })?.code;
    if (message === "EMPLOYEE_NOT_FOUND") {
      res.status(404).json({ success: false, error: "Employee does not exist in this school." });
      return;
    }
    if (message === "SALARY_ASSIGNMENT_DATE_CONFLICT" || pgCode === "23505") {
      res.status(409).json({ success: false, error: "A pending, approved, or active salary assignment already exists on or after this effective date." });
      return;
    }
    logger.error({ err: error }, "Create salary assignment failed");
    res.status(500).json({ success: false, error: "Unable to create salary assignment" });
  }
});

router.post("/assignments/:id/approve", authenticate, erpAdmin, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const assignmentId = String(req.params.id);
  const todayKey = new Date().toISOString().slice(0, 10);

  try {
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const targetRows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "userId", "effectiveFrom"::text AS "effectiveFrom", "status", "createdById" FROM "salary_assignments" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, assignmentId,
      );
      const target = targetRows[0];
      if (!target) throw new Error("ASSIGNMENT_NOT_FOUND");
      if (target.status !== "PENDING_APPROVAL") throw new Error("ASSIGNMENT_NOT_PENDING");
      if (target.createdById === req.user!.id) throw new Error("MAKER_CANNOT_APPROVE");

      const employeeId = String(target.userId);
      await assertEligibleEmployeeInTx(tx, schoolId, employeeId);

      const effectiveFrom = dateKey(target.effectiveFrom);
      const history = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "effectiveFrom"::text AS "effectiveFrom", "effectiveTo"::text AS "effectiveTo", "status" FROM "salary_assignments" WHERE "schoolId" = $1 AND "userId" = $2 AND "id" <> $3 ORDER BY "effectiveFrom" DESC FOR UPDATE',
        schoolId, employeeId, assignmentId,
      );

      const conflict = history.find((entry) =>
        ["APPROVED", "ACTIVE"].includes(String(entry.status)) &&
        dateKey(entry.effectiveFrom) >= effectiveFrom,
      );
      if (conflict) throw new Error("SALARY_ASSIGNMENT_DATE_CONFLICT");

      const nextStatus = effectiveFrom <= todayKey ? "ACTIVE" : "APPROVED";
      const previous = history.find((entry) =>
        ["APPROVED", "ACTIVE"].includes(String(entry.status)) &&
        dateKey(entry.effectiveFrom) < effectiveFrom,
      );
      if (previous) {
        const supersedePrevious = nextStatus === "ACTIVE" && String(previous.status) === "ACTIVE";
        await tx.$executeRawUnsafe(
          'UPDATE "salary_assignments" SET "effectiveTo" = ($3::date - INTERVAL \'1 day\')::date, "status" = CASE WHEN $4 THEN \'SUPERSEDED\' ELSE "status" END, "supersededAt" = CASE WHEN $4 THEN NOW() ELSE "supersededAt" END WHERE "id" = $1 AND "schoolId" = $2',
          previous.id, schoolId, effectiveFrom, supersedePrevious,
        );
      }

      await tx.$executeRawUnsafe(
        'UPDATE "salary_assignments" SET "status" = $3, "approvedById" = $4, "approvedAt" = NOW() WHERE "id" = $1 AND "schoolId" = $2',
        assignmentId, schoolId, nextStatus, req.user!.id,
      );

      await audit(tx, schoolId, req.user!.id, "SALARY_ASSIGNMENT_APPROVED", "SalaryAssignment", assignmentId, {
        userId: employeeId, effectiveFrom, status: nextStatus, previousAssignmentId: previous?.id ?? null,
      });

      return { id: assignmentId, status: nextStatus };
    });
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof EmployeeEligibilityError) {
      res.status(error.statusCode).json({ success: false, error: error.message, code: error.code });
      return;
    }
    const message = error instanceof Error ? error.message : "";
    if (message === "ASSIGNMENT_NOT_FOUND") return void res.status(404).json({ success: false, error: "Salary assignment not found." });
    if (message === "ASSIGNMENT_NOT_PENDING") return void res.status(409).json({ success: false, error: "Only pending salary assignments can be approved." });
    if (message === "MAKER_CANNOT_APPROVE") return void res.status(403).json({ success: false, error: "Maker-checker rule: the person who created the salary assignment cannot approve it." });
    if (message === "SALARY_ASSIGNMENT_DATE_CONFLICT") return void res.status(409).json({ success: false, error: "An active or approved salary assignment already exists on or after this effective date." });
    logger.error({ err: error }, "Approve salary assignment failed");
    res.status(500).json({ success: false, error: "Unable to approve salary assignment" });
  }
});

router.post("/assignments/:id/reject", authenticate, erpAdmin, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const assignmentId = String(req.params.id);
  const reason = String(req.body?.reason ?? req.body?.rejectionReason ?? "").trim();
  if (reason.length < 3 || reason.length > 500) {
    res.status(400).json({ success: false, error: "Provide a rejection reason (3–500 characters)." });
    return;
  }

  try {
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "userId", "status", "createdById" FROM "salary_assignments" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, assignmentId,
      );
      const target = rows[0];
      if (!target) throw new Error("ASSIGNMENT_NOT_FOUND");
      if (target.status !== "PENDING_APPROVAL") throw new Error("ASSIGNMENT_NOT_PENDING");
      if (target.createdById === req.user!.id) throw new Error("MAKER_CANNOT_REJECT");

      await tx.$executeRawUnsafe(
        'UPDATE "salary_assignments" SET "status" = \'REJECTED\', "rejectedById" = $3, "rejectedAt" = NOW(), "rejectionReason" = $4 WHERE "id" = $1 AND "schoolId" = $2',
        assignmentId, schoolId, req.user!.id, reason,
      );

      await audit(tx, schoolId, req.user!.id, "SALARY_ASSIGNMENT_REJECTED", "SalaryAssignment", assignmentId, {
        userId: target.userId, reason,
      });

      return { id: assignmentId, status: "REJECTED", rejectionReason: reason };
    });
    res.json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "ASSIGNMENT_NOT_FOUND") return void res.status(404).json({ success: false, error: "Salary assignment not found." });
    if (message === "ASSIGNMENT_NOT_PENDING") return void res.status(409).json({ success: false, error: "Only pending salary assignments can be rejected." });
    if (message === "MAKER_CANNOT_REJECT") return void res.status(403).json({ success: false, error: "Maker-checker rule: the person who created the salary assignment cannot reject it." });
    logger.error({ err: error }, "Reject salary assignment failed");
    res.status(500).json({ success: false, error: "Unable to reject salary assignment" });
  }
});

router.get("/calendar", authenticate, payrollAccess, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const month = Number(req.query.month);
  const year = Number(req.query.year);
  const calendarCode = String(req.query.calendarCode ?? "SCHOOL").trim().toUpperCase();
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100) {
    res.status(400).json({ success: false, error: "Provide a valid month and year." });
    return;
  }
  const start = year + "-" + String(month).padStart(2, "0") + "-01";
  const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  try {
    const days = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "calendarCode", "date"::text AS "date", "dayType", "scheduledUnits", "isPaid", "note" FROM "payroll_calendar_days" WHERE "schoolId" = $1 AND "calendarCode" = $2 AND "date" BETWEEN $3::date AND $4::date ORDER BY "date" ASC',
        schoolId, calendarCode, start, endDate,
      ),
    );
    res.json({ success: true, data: days });
  } catch (error) {
    logger.error({ err: error }, "Read payroll calendar failed");
    res.status(500).json({ success: false, error: "Unable to load the work calendar" });
  }
});

router.put("/calendar", authenticate, payrollEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const calendarCode = String(req.body?.calendarCode ?? "SCHOOL").trim().toUpperCase();
  const days = Array.isArray(req.body?.days) ? req.body.days : [];
  if (!/^[A-Z0-9_-]{2,24}$/.test(calendarCode) || days.length < 1 || days.length > 62) {
    res.status(400).json({ success: false, error: "Provide a calendar code and 1–62 calendar-day entries." });
    return;
  }
  for (const day of days) {
    if (!isValidDateKey(day.date) ||
        !["WORKING", "PAID_HOLIDAY", "UNPAID_HOLIDAY", "NON_WORKING"].includes(String(day.dayType).toUpperCase()) ||
        !Number.isFinite(Number(day.scheduledUnits ?? 0)) || Number(day.scheduledUnits ?? 0) < 0 || Number(day.scheduledUnits ?? 0) > 2) {
      res.status(400).json({ success: false, error: "Calendar entries need a valid date, supported day type and scheduled units from 0 to 2." });
      return;
    }
  }
  try {
    const written = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      for (const day of days) {
        await tx.$executeRawUnsafe(
          'INSERT INTO "payroll_calendar_days" ("id", "schoolId", "calendarCode", "date", "dayType", "scheduledUnits", "isPaid", "note", "createdAt") VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, NOW()) ON CONFLICT ("schoolId", "calendarCode", "date") DO UPDATE SET "dayType" = EXCLUDED."dayType", "scheduledUnits" = EXCLUDED."scheduledUnits", "isPaid" = EXCLUDED."isPaid", "note" = EXCLUDED."note"',
          randomUUID(), schoolId, calendarCode, day.date, String(day.dayType).toUpperCase(), Number(day.scheduledUnits ?? 0), Boolean(day.isPaid), day.note ? String(day.note).slice(0, 250) : null,
        );
      }
      await audit(tx, schoolId, req.user!.id, "PAYROLL_CALENDAR_UPDATED", "PayrollCalendar", calendarCode, { count: days.length });
      return days.length;
    });
    res.json({ success: true, data: { saved: written, calendarCode } });
  } catch (error) {
    logger.error({ err: error }, "Write payroll calendar failed");
    res.status(500).json({ success: false, error: "Unable to save the work calendar" });
  }
});

router.post("/absences", authenticate, payrollEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const userId = String(req.body?.userId ?? "");
  const date = req.body?.date;
  const units = Number(req.body?.units ?? 1);
  if (!userId || !isValidDateKey(date) || !Number.isFinite(units) || units <= 0 || units > 2) {
    res.status(400).json({ success: false, error: "Provide an employee, date and absence units between 0 and 2." });
    return;
  }
  try {
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await assertEligibleEmployeeInTx(tx, schoolId, userId);
      await tx.$executeRawUnsafe(
        'INSERT INTO "payroll_absences" ("id", "schoolId", "userId", "date", "units", "isPaid", "notes", "createdById", "source", "leaveRequestId", "createdAt") VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, \'MANUAL\', NULL, NOW()) ON CONFLICT ("schoolId", "userId", "date") DO UPDATE SET "units" = EXCLUDED."units", "isPaid" = EXCLUDED."isPaid", "notes" = EXCLUDED."notes", "createdById" = EXCLUDED."createdById", "source" = \'MANUAL\', "leaveRequestId" = NULL',
        randomUUID(), schoolId, userId, date, roundMoney(units), Boolean(req.body?.isPaid), req.body?.notes ? String(req.body.notes).slice(0, 500) : null, req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "PAYROLL_ABSENCE_UPSERTED", "PayrollAbsence", userId, { date, units, isPaid: Boolean(req.body?.isPaid) });
    });
    res.status(200).json({ success: true });
  } catch (error) {
    if (error instanceof EmployeeEligibilityError) {
      res.status(error.statusCode).json({ success: false, error: error.message, code: error.code });
      return;
    }
    if (error instanceof Error && error.message === "EMPLOYEE_NOT_FOUND") {
      res.status(404).json({ success: false, error: "Employee does not exist in this school." });
      return;
    }
    logger.error({ err: error }, "Save payroll absence failed");
    res.status(500).json({ success: false, error: "Unable to save absence entry" });
  }
});

const DEFAULT_STATUTORY: Record<string, { enabled: boolean; config: Record<string, unknown> }> = {
  PF: { enabled: false, config: { employeeRatePercent: 12, employerRatePercent: 12, wageCeiling: 25000 } },
  ESI: { enabled: false, config: { employeeRatePercent: 0.75, employerRatePercent: 3.25, wageCeiling: 21000 } },
  PT: { enabled: false, config: { stateCode: "ODISHA" } },
  TDS: { enabled: false, config: { method: "DECLARED_MONTHLY_WITHHOLDING" } },
  LEDGER: { enabled: false, config: {
    salaryExpenseCode: "5010-SAL",
    bankAccountCode: "1010-BANK",
    cashAccountCode: "1020-CASH",
    employeeDeductionsPayableCode: "",
    employerContributionExpenseCode: "",
    employerContributionsPayableCode: "",
  } },
  LEAVE_POLICY: { enabled: false, config: { paidLeaveTypes: [], unpaidLeaveTypes: [] } },
};

router.get("/statutory-settings", authenticate, payrollAccess, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const rows = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "code", "enabled", "config", "updatedAt" FROM "payroll_statutory_settings" WHERE "schoolId" = $1 ORDER BY "code"',
        schoolId,
      ),
    );
    const byCode = new Map(rows.map((row) => [String(row.code), row]));
    const data = Object.entries(DEFAULT_STATUTORY).map(([code, defaults]) => {
      const stored = byCode.get(code);
      return stored
        ? { code, enabled: Boolean(stored.enabled), config: objectValue(stored.config), updatedAt: stored.updatedAt }
        : { code, enabled: defaults.enabled, config: defaults.config, updatedAt: null };
    });
    res.json({ success: true, data });
  } catch (error) {
    logger.error({ err: error }, "Read statutory settings failed");
    res.status(500).json({ success: false, error: "Unable to load statutory settings" });
  }
});

router.put("/statutory-settings/:code", authenticate, erpAdmin, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const code = String(req.params.code ?? "").toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_STATUTORY, code)) {
    res.status(400).json({ success: false, error: "Supported statutory codes are PF, ESI, PT and TDS." });
    return;
  }
  const enabled = Boolean(req.body?.enabled);
  const config = objectValue(req.body?.config);
  if (code === "PT" && enabled && String(config.stateCode ?? "").toUpperCase() !== "ODISHA") {
    res.status(400).json({ success: false, error: "This payroll configuration currently supports Odisha professional-tax rules only." });
    return;
  }
  try {
    const row = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const existing = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id" FROM "payroll_statutory_settings" WHERE "schoolId" = $1 AND "code" = $2 LIMIT 1',
        schoolId, code,
      );
      const id = existing[0]?.id ?? randomUUID();
      await tx.$executeRawUnsafe(
        'INSERT INTO "payroll_statutory_settings" ("id", "schoolId", "code", "enabled", "config", "updatedById", "updatedAt") VALUES ($1, $2, $3, $4, $5::jsonb, $6, NOW()) ON CONFLICT ("schoolId", "code") DO UPDATE SET "enabled" = EXCLUDED."enabled", "config" = EXCLUDED."config", "updatedById" = EXCLUDED."updatedById", "updatedAt" = NOW()',
        id, schoolId, code, enabled, jsonValue(config, DEFAULT_STATUTORY[code].config), req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "PAYROLL_STATUTORY_SETTING_CHANGED", "PayrollStatutorySetting", id, { code, enabled });
      return { id, code, enabled, config };
    });
    res.json({ success: true, data: row });
  } catch (error) {
    logger.error({ err: error }, "Update statutory setting failed");
    res.status(500).json({ success: false, error: "Unable to update statutory setting" });
  }
});


function payrollPeriod(req: AuthRequest): { month: number; year: number; start: string; end: string } | null {
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100) return null;
  return {
    month, year,
    start: year + "-" + String(month).padStart(2, "0") + "-01",
    end: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

function eachDate(start: string, end: string): string[] {
  const values: string[] = [];
  for (let cursor = start; cursor <= end; ) {
    values.push(cursor);
    const next = new Date(cursor + "T00:00:00.000Z");
    next.setUTCDate(next.getUTCDate() + 1);
    cursor = next.toISOString().slice(0, 10);
  }
  return values;
}

router.post("/absences/sync-approved-leave", authenticate, payrollEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const period = payrollPeriod(req);
  if (!period) {
    res.status(400).json({ success: false, error: "Provide a valid payroll month and year." });
    return;
  }
  try {
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const settings = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "enabled", "config" FROM "payroll_statutory_settings" WHERE "schoolId" = $1 AND "code" = \'LEAVE_POLICY\' LIMIT 1',
        schoolId,
      );
      const config = objectValue(settings[0]?.config);
      const paidTypes = Array.isArray(config.paidLeaveTypes) ? config.paidLeaveTypes.map((value: unknown) => String(value).trim().toUpperCase()) : [];
      const unpaidTypes = Array.isArray(config.unpaidLeaveTypes) ? config.unpaidLeaveTypes.map((value: unknown) => String(value).trim().toUpperCase()) : [];
      if (!settings[0]?.enabled || (!paidTypes.length && !unpaidTypes.length)) throw new Error("LEAVE_POLICY_REQUIRED");

      const [assignments, calendarRows, leaves] = await Promise.all([
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "userId", "calendarCode", "effectiveFrom"::text AS "effectiveFrom", "effectiveTo"::text AS "effectiveTo" FROM "salary_assignments" WHERE "schoolId" = $1 AND "status" IN (\'ACTIVE\', \'APPROVED\', \'SUPERSEDED\') AND "effectiveFrom" <= $3::date AND ("effectiveTo" IS NULL OR "effectiveTo" >= $2::date) ORDER BY "effectiveFrom"',
          schoolId, period.start, period.end,
        ),
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "calendarCode", "date"::text AS "dateKey", "dayType", "scheduledUnits" FROM "payroll_calendar_days" WHERE "schoolId" = $1 AND "date" BETWEEN $2::date AND $3::date',
          schoolId, period.start, period.end,
        ),
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT l."id", l."requesterId" AS "teacherId", u."id" AS "userId", l."leaveType", l."startDate"::date::text AS "startDate", l."endDate"::date::text AS "endDate" FROM "leave_requests" l INNER JOIN "teachers" t ON t."id" = l."requesterId" AND t."schoolId" = $1 INNER JOIN "users" u ON u."id" = t."userId" AND u."schoolId" = $1 WHERE l."requesterType" = \'TEACHER\' AND l."status"::text = \'APPROVED\' AND l."startDate"::date <= $3::date AND l."endDate"::date >= $2::date',
          schoolId, period.start, period.end,
        ),
      ]);
      const calendars = new Map(calendarRows.map((day) => [String(day.calendarCode) + ":" + dateKey(day.dateKey), day]));
      const assignmentFor = (userId: string, date: string) =>
        assignments.find((entry) => String(entry.userId) === userId &&
          dateKey(entry.effectiveFrom) <= date &&
          (!entry.effectiveTo || dateKey(entry.effectiveTo) >= date));
      let synced = 0;
      let paid = 0;
      let unpaid = 0;
      let unclassified = 0;
      let skippedNonWorking = 0;
      const seen = new Set<string>();

      for (const leave of leaves) {
        const type = String(leave.leaveType ?? "").trim().toUpperCase();
        const isPaid = paidTypes.includes(type);
        const isUnpaid = unpaidTypes.includes(type);
        if (!isPaid && !isUnpaid) { unclassified += 1; continue; }
        const userId = String(leave.userId);
        const start = dateKey(leave.startDate) > period.start ? dateKey(leave.startDate) : period.start;
        const end = dateKey(leave.endDate) < period.end ? dateKey(leave.endDate) : period.end;
        for (const date of eachDate(start, end)) {
          const unique = userId + ":" + date;
          if (seen.has(unique)) continue;
          seen.add(unique);
          const assignment = assignmentFor(userId, date);
          const calendarCode = String(assignment?.calendarCode ?? "SCHOOL");
          const day = calendars.get(calendarCode + ":" + date);
          if (!day || String(day.dayType).toUpperCase() !== "WORKING" || Number(day.scheduledUnits) <= 0) {
            skippedNonWorking += 1;
            continue;
          }
          await tx.$executeRawUnsafe(
            "INSERT INTO \"payroll_absences\" (\"id\", \"schoolId\", \"userId\", \"date\", \"units\", \"isPaid\", \"notes\", \"createdById\", \"source\", \"leaveRequestId\", \"createdAt\") VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, 'LEAVE_REQUEST', $9, NOW()) ON CONFLICT (\"schoolId\", \"userId\", \"date\") DO UPDATE SET \"units\" = EXCLUDED.\"units\", \"isPaid\" = EXCLUDED.\"isPaid\", \"notes\" = EXCLUDED.\"notes\", \"createdById\" = EXCLUDED.\"createdById\", \"source\" = EXCLUDED.\"source\", \"leaveRequestId\" = EXCLUDED.\"leaveRequestId\" WHERE \"payroll_absences\".\"source\" <> 'MANUAL'",
            randomUUID(), schoolId, userId, date, Number(day.scheduledUnits), isPaid,
            "Approved " + type + " leave", req.user!.id, String(leave.id),
          );
          synced += 1;
          if (isPaid) paid += 1; else unpaid += 1;
        }
      }
      await audit(tx, schoolId, req.user!.id, "PAYROLL_LEAVE_ABSENCES_SYNCED", "PayrollAbsence", period.start, {
        month: period.month, year: period.year, synced, paid, unpaid, unclassified, skippedNonWorking,
      });
      return { synced, paid, unpaid, unclassified, skippedNonWorking };
    }, { timeout: 60000 });
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof Error && error.message === "LEAVE_POLICY_REQUIRED") return void res.status(422).json({ success: false, error: "Configure paid and unpaid leave types in HR & Payroll compliance settings before syncing approved leave." });
    logger.error({ err: error }, "Sync approved leave into payroll failed");
    res.status(500).json({ success: false, error: "Unable to sync approved leave" });
  }
});

router.post("/absences/sync-teacher-attendance", authenticate, payrollEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const period = payrollPeriod(req);
  if (!period) {
    res.status(400).json({ success: false, error: "Provide a valid payroll month and year." });
    return;
  }
  try {
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const [assignments, calendarRows, attendanceRows] = await Promise.all([
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "userId", "calendarCode", "effectiveFrom"::text AS "effectiveFrom", "effectiveTo"::text AS "effectiveTo" FROM "salary_assignments" WHERE "schoolId" = $1 AND "status" IN (\'ACTIVE\', \'APPROVED\', \'SUPERSEDED\') AND "effectiveFrom" <= $3::date AND ("effectiveTo" IS NULL OR "effectiveTo" >= $2::date) ORDER BY "effectiveFrom"',
          schoolId, period.start, period.end,
        ),
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "calendarCode", "date"::text AS "dateKey", "dayType", "scheduledUnits" FROM "payroll_calendar_days" WHERE "schoolId" = $1 AND "date" BETWEEN $2::date AND $3::date',
          schoolId, period.start, period.end,
        ),
        tx.$queryRawUnsafe<RawRow[]>(
          'SELECT u."id" AS "userId", ta."date"::date::text AS "dateKey" FROM "teacher_attendance" ta INNER JOIN "teachers" t ON t."id" = ta."teacherId" AND t."schoolId" = $1 INNER JOIN "users" u ON u."id" = t."userId" AND u."schoolId" = $1 WHERE ta."status"::text = \'ABSENT\' AND ta."date"::date BETWEEN $2::date AND $3::date AND NOT EXISTS (SELECT 1 FROM "leave_requests" l WHERE l."requesterType" = \'TEACHER\' AND l."requesterId" = t."id" AND l."status"::text = \'APPROVED\' AND l."startDate"::date <= ta."date"::date AND l."endDate"::date >= ta."date"::date)',
          schoolId, period.start, period.end,
        ),
      ]);
      const calendars = new Map(calendarRows.map((day) => [String(day.calendarCode) + ":" + dateKey(day.dateKey), day]));
      const assignmentFor = (userId: string, date: string) =>
        assignments.find((entry) => String(entry.userId) === userId &&
          dateKey(entry.effectiveFrom) <= date &&
          (!entry.effectiveTo || dateKey(entry.effectiveTo) >= date));
      let synced = 0;
      let skippedNonWorking = 0;
      for (const attendance of attendanceRows) {
        const userId = String(attendance.userId);
        const date = dateKey(attendance.dateKey);
        const assignment = assignmentFor(userId, date);
        const calendarCode = String(assignment?.calendarCode ?? "SCHOOL");
        const day = calendars.get(calendarCode + ":" + date);
        if (!day || String(day.dayType).toUpperCase() !== "WORKING" || Number(day.scheduledUnits) <= 0) {
          skippedNonWorking += 1;
          continue;
        }
        await tx.$executeRawUnsafe(
          "INSERT INTO \"payroll_absences\" (\"id\", \"schoolId\", \"userId\", \"date\", \"units\", \"isPaid\", \"notes\", \"createdById\", \"source\", \"leaveRequestId\", \"createdAt\") VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, 'ATTENDANCE', NULL, NOW()) ON CONFLICT (\"schoolId\", \"userId\", \"date\") DO UPDATE SET \"units\" = EXCLUDED.\"units\", \"isPaid\" = EXCLUDED.\"isPaid\", \"notes\" = EXCLUDED.\"notes\", \"createdById\" = EXCLUDED.\"createdById\", \"source\" = EXCLUDED.\"source\", \"leaveRequestId\" = EXCLUDED.\"leaveRequestId\" WHERE \"payroll_absences\".\"source\" <> 'MANUAL'",
          randomUUID(), schoolId, userId, date, Number(day.scheduledUnits), false,
          "Imported from teacher attendance", req.user!.id,
        );
        synced += 1;
      }
      await audit(tx, schoolId, req.user!.id, "PAYROLL_ATTENDANCE_ABSENCES_SYNCED", "PayrollAbsence", period.start, {
        month: period.month, year: period.year, synced, skippedNonWorking,
      });
      return { synced, skippedNonWorking, employeesCovered: new Set(attendanceRows.map((row) => String(row.userId))).size };
    }, { timeout: 60000 });
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error({ err: error }, "Sync teacher attendance into payroll failed");
    res.status(500).json({ success: false, error: "Unable to sync teacher attendance" });
  }
});

router.get("/runs", authenticate, payrollAccess, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const runs = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "month", "year", "periodStart"::text AS "periodStart", "periodEnd"::text AS "periodEnd", "status", "totalGross", "totalDeductions", "totalNet", "createdById", "approvedById", "approvedAt", "lockedById", "lockedAt", "paidById", "paidAt", "paymentMode", "paymentReference", "ledgerTransactionId", "createdAt" FROM "payroll_runs" WHERE "schoolId" = $1 ORDER BY "year" DESC, "month" DESC LIMIT 48',
        schoolId,
      ),
    );
    res.json({ success: true, data: runs });
  } catch (error) {
    logger.error({ err: error }, "List payroll runs failed");
    res.status(500).json({ success: false, error: "Unable to load payroll runs" });
  }
});

router.post("/runs", authenticate, payrollEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100) {
    res.status(400).json({ success: false, error: "Provide a valid payroll month and year." });
    return;
  }
  const periodStart = year + "-" + String(month).padStart(2, "0") + "-01";
  const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const runId = randomUUID();

  try {
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const existing = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "status" FROM "payroll_runs" WHERE "schoolId" = $1 AND "month" = $2 AND "year" = $3 LIMIT 1 FOR UPDATE',
        schoolId, month, year,
      );
      if (existing.length) throw new Error("PAYROLL_RUN_EXISTS");

      const eligibleRoles = [...ELIGIBLE_EMPLOYEE_ROLES];
      const assignments = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT a."id", a."userId", a."effectiveFrom"::text AS "effectiveFrom", a."effectiveTo"::text AS "effectiveTo", a."basicPay", a."calendarCode", a."statutoryProfile", u."name" AS "employeeName", u."employeeId" AS "employeeId", u.role::text AS "employeeRole" FROM "salary_assignments" a INNER JOIN "users" u ON u."id" = a."userId" AND u."schoolId" = a."schoolId" WHERE a."schoolId" = $1 AND (a."status" = \'ACTIVE\' OR (a."status" IN (\'APPROVED\', \'SUPERSEDED\') AND a."approvedById" IS NOT NULL)) AND u."isActive" = TRUE AND u."deletedAt" IS NULL AND u.role::text = ANY($4::text[]) AND a."effectiveFrom" <= $3::date AND (a."effectiveTo" IS NULL OR a."effectiveTo" >= $2::date) ORDER BY a."userId", a."effectiveFrom"',
        schoolId, periodStart, periodEnd, eligibleRoles,
      );
      if (!assignments.length) throw new Error("NO_SALARY_ASSIGNMENTS");

      const assignmentIds = assignments.map((row) => String(row.id));
      const components = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "assignmentId", "code", "name", "kind", "calculation", "amount", "percentage" FROM "salary_components" WHERE "schoolId" = $1 AND "assignmentId" = ANY($2::text[]) AND "isActive" = TRUE ORDER BY "sortOrder"',
        schoolId, assignmentIds,
      );
      const calendarRows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "calendarCode", "date"::text AS "dateKey", "dayType", "scheduledUnits" FROM "payroll_calendar_days" WHERE "schoolId" = $1 AND "date" BETWEEN $2::date AND $3::date',
        schoolId, periodStart, periodEnd,
      );
      const absenceRows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "userId", "date"::text AS "dateKey", "units", "isPaid" FROM "payroll_absences" WHERE "schoolId" = $1 AND "date" BETWEEN $2::date AND $3::date',
        schoolId, periodStart, periodEnd,
      );
      const settingRows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "code", "enabled", "config" FROM "payroll_statutory_settings" WHERE "schoolId" = $1',
        schoolId,
      );
      const settings: Record<string, StatutorySetting> = {};
      for (const [code, defaults] of Object.entries(DEFAULT_STATUTORY)) {
        settings[code] = { enabled: defaults.enabled, config: defaults.config };
      }
      for (const row of settingRows) {
        const code = String(row.code);
        if (settings[code]) settings[code] = { enabled: Boolean(row.enabled), config: objectValue(row.config) };
      }

      const componentsByAssignment = new Map<string, RawRow[]>();
      for (const component of components) {
        const key = String(component.assignmentId);
        const group = componentsByAssignment.get(key) ?? [];
        group.push(component);
        componentsByAssignment.set(key, group);
      }
      const calendarByCode = new Map<string, RawRow[]>();
      for (const day of calendarRows) {
        const code = String(day.calendarCode);
        const group = calendarByCode.get(code) ?? [];
        group.push(day);
        calendarByCode.set(code, group);
      }
      const absencesByUser = new Map<string, RawRow[]>();
      for (const absence of absenceRows) {
        const key = String(absence.userId);
        const group = absencesByUser.get(key) ?? [];
        group.push(absence);
        absencesByUser.set(key, group);
      }

      const grouped = new Map<string, RawRow[]>();
      for (const assignment of assignments) {
        const key = String(assignment.userId);
        const group = grouped.get(key) ?? [];
        group.push(assignment);
        grouped.set(key, group);
      }

      const payrollItems: RawRow[] = [];
      let totalGross = 0;
      let totalDeductions = 0;
      let totalNet = 0;

      for (const [employeeUserId, employeeAssignments] of grouped) {
        let employeeBasicPay = 0;
        let grossEarnings = 0;
        let otherDeductions = 0;
        let unpaidUnits = 0;
        let basicAndDa = 0;
        const usedAssignmentIds: string[] = [];
        const componentSnapshot: RawRow[] = [];
        let latestProfile: EmployeeStatutoryProfile = {};
        let latestProfileDate = "";
        let latestName = "";
        let latestEmployeeId = "";
        let latestRole = "";
        
        for (const assignment of employeeAssignments) {
          const calendarCode = String(assignment.calendarCode || "SCHOOL");
          const monthCalendar = calendarByCode.get(calendarCode) ?? [];
          const expectedCalendarDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
          if (monthCalendar.length !== expectedCalendarDays) throw new Error("CALENDAR_INCOMPLETE:" + calendarCode);
          const monthScheduledUnits = monthCalendar
            .filter((day) => String(day.dayType).toUpperCase() === "WORKING")
            .reduce((sum, day) => sum + Number(day.scheduledUnits), 0);
          if (monthScheduledUnits <= 0) throw new Error("CALENDAR_NOT_CONFIGURED:" + calendarCode);

          const start = dateKey(assignment.effectiveFrom) > periodStart ? dateKey(assignment.effectiveFrom) : periodStart;
          const assignmentEnd = assignment.effectiveTo ? dateKey(assignment.effectiveTo) : periodEnd;
          const end = assignmentEnd < periodEnd ? assignmentEnd : periodEnd;
          if (start > end) continue;

          const segmentDays = monthCalendar.filter((day) =>
            String(day.dayType).toUpperCase() === "WORKING" &&
            dateKey(day.dateKey) >= start && dateKey(day.dateKey) <= end
          );
          const segmentScheduledUnits = segmentDays.reduce((sum, day) => sum + Number(day.scheduledUnits), 0);
          const dayByDate = new Map(segmentDays.map((day) => [dateKey(day.dateKey), Number(day.scheduledUnits)]));
          const unpaidAbsences = (absencesByUser.get(employeeUserId) ?? [])
            .filter((absence) => !Boolean(absence.isPaid) && dayByDate.has(dateKey(absence.dateKey)))
            .reduce((sum, absence) => sum + Math.min(Number(absence.units), dayByDate.get(dateKey(absence.dateKey)) ?? 0), 0);
          const payableUnits = Math.max(0, segmentScheduledUnits - unpaidAbsences);
          const factorPay = payableUnits / monthScheduledUnits;
          const monthlyBasic = Number(assignment.basicPay);
          const earnedBasic = prorateMonthlyAmount(monthlyBasic, payableUnits, monthScheduledUnits);
          employeeBasicPay += earnedBasic;
          basicAndDa += earnedBasic;
          unpaidUnits += unpaidAbsences;
          usedAssignmentIds.push(String(assignment.id));

          const profile = objectValue(assignment.statutoryProfile) as EmployeeStatutoryProfile;
          const profileDate = dateKey(assignment.effectiveFrom);
          if (profileDate >= latestProfileDate) {
            latestProfile = profile;
            latestProfileDate = profileDate;
          }
          latestName = String(assignment.employeeName || latestName);
          latestEmployeeId = String(assignment.employeeId || latestEmployeeId);
          latestRole = String(assignment.employeeRole || latestRole);

          for (const component of componentsByAssignment.get(String(assignment.id)) ?? []) {
            const kind = String(component.kind).toUpperCase();
            const calculation = String(component.calculation).toUpperCase();
            const monthlyValue = calculation === "PERCENT_OF_BASIC"
              ? monthlyBasic * Number(component.percentage ?? 0) / 100
              : Number(component.amount ?? 0);
            const earnedAmount = prorateMonthlyAmount(monthlyValue, payableUnits, monthScheduledUnits);
            componentSnapshot.push({
              code: component.code,
              name: component.name,
              kind,
              calculation,
              monthlyValue: roundMoney(monthlyValue),
              amount: earnedAmount,
            });
            if (kind === "EARNING") {
              grossEarnings += earnedAmount;
              if (String(component.code).toUpperCase() === "DA") basicAndDa += earnedAmount;
            } else {
              otherDeductions += earnedAmount;
            }
          }
          if (unpaidAbsences > 0) {
            componentSnapshot.push({
              code: "LOSS_OF_PAY",
              name: "Loss of pay",
              kind: "INFORMATION",
              scheduledUnits: segmentScheduledUnits,
              unpaidUnits: unpaidAbsences,
              payableUnits,
            });
          }
        }

        const gross = roundMoney(employeeBasicPay + grossEarnings);
        const statutory = calculateStatutoryDeductions({
          grossRemuneration: gross,
          basicAndDa,
          month,
          profile: latestProfile,
          settings,
        });
        const totalEmployeeDeductions = roundMoney(otherDeductions + statutory.totalEmployeeDeductions);
        const netPay = roundMoney(gross - totalEmployeeDeductions);
        if (netPay < 0) throw new Error("NEGATIVE_NET_PAY:" + latestName);

        const item = {
          id: randomUUID(),
          userId: employeeUserId,
          employeeName: latestName,
          employeeId: latestEmployeeId,
          employeeRole: latestRole,
          basicPay: roundMoney(employeeBasicPay),
          grossEarnings: roundMoney(gross),
          statutoryDeductions: statutory.totalEmployeeDeductions,
          otherDeductions: roundMoney(otherDeductions),
          netPay,
          scheduledUnits: roundMoney(employeeAssignments.reduce((sum, assignment) => {
            const code = String(assignment.calendarCode || "SCHOOL");
            const days = calendarByCode.get(code) ?? [];
            const start = dateKey(assignment.effectiveFrom) > periodStart ? dateKey(assignment.effectiveFrom) : periodStart;
            const end = assignment.effectiveTo && dateKey(assignment.effectiveTo) < periodEnd ? dateKey(assignment.effectiveTo) : periodEnd;
            return sum + days.filter((day) => String(day.dayType).toUpperCase() === "WORKING" && dateKey(day.dateKey) >= start && dateKey(day.dateKey) <= end).reduce((n, day) => n + Number(day.scheduledUnits), 0);
          }, 0)),
          unpaidUnits: roundMoney(unpaidUnits),
          componentSnapshot: componentSnapshot.concat(
            Object.entries(statutory.employeeDeductions).map(([code, amount]) => ({ code, name: code + " deduction", kind: "STATUTORY_DEDUCTION", amount })),
          ),
          employerContributions: statutory.employerContributions,
          salaryAssignmentIds: usedAssignmentIds,
        };
        payrollItems.push(item);
        totalGross += gross;
        totalDeductions += totalEmployeeDeductions;
        totalNet += netPay;
      }

      if (!payrollItems.length) throw new Error("NO_PAYROLL_ITEMS");

      await tx.$executeRawUnsafe(
        'INSERT INTO "payroll_runs" ("id", "schoolId", "month", "year", "periodStart", "periodEnd", "status", "totalGross", "totalDeductions", "totalNet", "createdById", "createdAt") VALUES ($1, $2, $3, $4, $5::date, $6::date, \'DRAFT\', $7, $8, $9, $10, NOW())',
        runId, schoolId, month, year, periodStart, periodEnd, roundMoney(totalGross), roundMoney(totalDeductions), roundMoney(totalNet), req.user!.id,
      );
      for (const item of payrollItems) {
        await tx.$executeRawUnsafe(
          'INSERT INTO "payroll_items" ("id", "schoolId", "runId", "userId", "employeeNameSnapshot", "employeeIdSnapshot", "employeeRoleSnapshot", "basicPay", "grossEarnings", "statutoryDeductions", "otherDeductions", "netPay", "scheduledUnits", "unpaidUnits", "componentSnapshot", "employerContributions", "salaryAssignmentIds", "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16::jsonb, $17::jsonb, NOW())',
          item.id, schoolId, runId, item.userId, item.employeeName, item.employeeId || null, item.employeeRole, item.basicPay, item.grossEarnings, item.statutoryDeductions, item.otherDeductions, item.netPay, item.scheduledUnits, item.unpaidUnits, JSON.stringify(item.componentSnapshot), JSON.stringify(item.employerContributions), JSON.stringify(item.salaryAssignmentIds),
        );
      }
      await audit(tx, schoolId, req.user!.id, "PAYROLL_RUN_CREATED", "PayrollRun", runId, {
        month, year, employeeCount: payrollItems.length, totalGross: roundMoney(totalGross),
        totalDeductions: roundMoney(totalDeductions), totalNet: roundMoney(totalNet),
      });
      return {
        id: runId, month, year, status: "DRAFT", employeeCount: payrollItems.length,
        totalGross: roundMoney(totalGross), totalDeductions: roundMoney(totalDeductions), totalNet: roundMoney(totalNet),
      };
    }, { timeout: 60000 });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PAYROLL_RUN_EXISTS") {
      res.status(409).json({ success: false, error: "A payroll run already exists for this month. Delete the draft before regenerating." });
      return;
    }
    if (message === "NO_SALARY_ASSIGNMENTS" || message === "NO_PAYROLL_ITEMS") {
      res.status(422).json({ success: false, error: "No effective salary assignments were found for this payroll period." });
      return;
    }
    if (message.startsWith("CALENDAR_INCOMPLETE:")) {
      res.status(422).json({ success: false, error: "The work calendar " + message.split(":")[1] + " does not contain an entry for every day in this payroll month. Complete the calendar before generating payroll." });
      return;
    }
    if (message.startsWith("CALENDAR_NOT_CONFIGURED:")) {
      res.status(422).json({ success: false, error: "The work calendar " + message.split(":")[1] + " has no scheduled working days for this month. Configure the school calendar first." });
      return;
    }
    if (message.startsWith("NEGATIVE_NET_PAY:")) {
      res.status(422).json({ success: false, error: "Deductions exceed earnings for " + message.split(":")[1] + ". Correct the salary components before generating payroll." });
      return;
    }
    logger.error({ err: error }, "Generate payroll draft failed");
    res.status(500).json({ success: false, error: "Unable to generate payroll draft" });
  }
});

router.post("/runs/:id/approve", authenticate, erpAdmin, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const runId = String(req.params.id);
  try {
    const approved = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "status", "createdById" FROM "payroll_runs" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, runId,
      );
      const run = rows[0];
      if (!run) throw new Error("PAYROLL_RUN_NOT_FOUND");
      if (run.status !== "DRAFT") throw new Error("PAYROLL_RUN_NOT_DRAFT");
      if (run.createdById === req.user!.id) throw new Error("MAKER_CANNOT_APPROVE");
      await tx.$executeRawUnsafe(
        'UPDATE "payroll_runs" SET "status" = \'APPROVED\', "approvedById" = $3, "approvedAt" = NOW() WHERE "schoolId" = $1 AND "id" = $2',
        schoolId, runId, req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "PAYROLL_RUN_APPROVED", "PayrollRun", runId, {});
      return { id: runId, status: "APPROVED" };
    });
    res.json({ success: true, data: approved });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PAYROLL_RUN_NOT_FOUND") return void res.status(404).json({ success: false, error: "Payroll run not found." });
    if (message === "PAYROLL_RUN_NOT_DRAFT") return void res.status(409).json({ success: false, error: "Only a draft payroll run can be approved." });
    if (message === "MAKER_CANNOT_APPROVE") return void res.status(403).json({ success: false, error: "Maker-checker rule: the person who created the draft cannot approve it." });
    logger.error({ err: error }, "Approve payroll run failed");
    res.status(500).json({ success: false, error: "Unable to approve payroll run" });
  }
});

router.post("/runs/:id/lock", authenticate, erpAdmin, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const runId = String(req.params.id);
  try {
    const locked = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "status" FROM "payroll_runs" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, runId,
      );
      if (!rows.length) throw new Error("PAYROLL_RUN_NOT_FOUND");
      if (rows[0].status !== "APPROVED") throw new Error("PAYROLL_RUN_NOT_APPROVED");
      await tx.$executeRawUnsafe(
        'UPDATE "payroll_runs" SET "status" = \'LOCKED\', "lockedById" = $3, "lockedAt" = NOW() WHERE "schoolId" = $1 AND "id" = $2',
        schoolId, runId, req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "PAYROLL_RUN_LOCKED", "PayrollRun", runId, {});
      return { id: runId, status: "LOCKED" };
    });
    res.json({ success: true, data: locked });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PAYROLL_RUN_NOT_FOUND") return void res.status(404).json({ success: false, error: "Payroll run not found." });
    if (message === "PAYROLL_RUN_NOT_APPROVED") return void res.status(409).json({ success: false, error: "Only an approved payroll run can be locked." });
    logger.error({ err: error }, "Lock payroll run failed");
    res.status(500).json({ success: false, error: "Unable to lock payroll run" });
  }
});

router.delete("/runs/:id", authenticate, payrollEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const runId = String(req.params.id);
  try {
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "status", "createdById" FROM "payroll_runs" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, runId,
      );
      if (!rows.length) throw new Error("PAYROLL_RUN_NOT_FOUND");
      if (rows[0].status !== "DRAFT") throw new Error("PAYROLL_RUN_NOT_DRAFT");
      if (rows[0].createdById !== req.user!.id && req.user!.role !== "ERP_ADMIN") throw new Error("DELETE_FORBIDDEN");
      await tx.$executeRawUnsafe('DELETE FROM "payroll_runs" WHERE "schoolId" = $1 AND "id" = $2', schoolId, runId);
      await audit(tx, schoolId, req.user!.id, "PAYROLL_DRAFT_DELETED", "PayrollRun", runId, {});
    });
    res.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PAYROLL_RUN_NOT_FOUND") return void res.status(404).json({ success: false, error: "Payroll run not found." });
    if (message === "PAYROLL_RUN_NOT_DRAFT") return void res.status(409).json({ success: false, error: "Approved or locked runs cannot be deleted." });
    if (message === "DELETE_FORBIDDEN") return void res.status(403).json({ success: false, error: "Only the draft maker or ERP Admin can delete this draft." });
    logger.error({ err: error }, "Delete payroll draft failed");
    res.status(500).json({ success: false, error: "Unable to delete payroll draft" });
  }
});


router.post("/runs/:id/pay", authenticate, erpAdmin, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const runId = String(req.params.id);
  const paymentMode = String(req.body?.paymentMode ?? "").toUpperCase();
  const paymentReference = String(req.body?.paymentReference ?? "").trim();
  const postingDate = req.body?.postingDate ? new Date(req.body.postingDate) : new Date();
  if (!["BANK", "CASH"].includes(paymentMode) || paymentReference.length < 4 || paymentReference.length > 100 || !Number.isFinite(postingDate.getTime())) {
    res.status(400).json({ success: false, error: "Provide BANK or CASH, an external payment reference (4–100 characters), and a valid posting date." });
    return;
  }
  try {
    const payment = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "status", "totalGross", "totalDeductions", "totalNet" FROM "payroll_runs" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, runId,
      );
      const run = rows[0];
      if (!run) throw new Error("PAYROLL_RUN_NOT_FOUND");
      if (run.status !== "LOCKED") throw new Error("PAYROLL_RUN_NOT_LOCKED");

      const settings = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "enabled", "config" FROM "payroll_statutory_settings" WHERE "schoolId" = $1 AND "code" = \'LEDGER\' LIMIT 1',
        schoolId,
      );
      const ledgerConfig = objectValue(settings[0]?.config);
      if (!settings[0]?.enabled || !ledgerConfig.salaryExpenseCode ||
          !(paymentMode === "BANK" ? ledgerConfig.bankAccountCode : ledgerConfig.cashAccountCode)) {
        throw new Error("PAYROLL_LEDGER_CONFIG_REQUIRED");
      }

      const items = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "employerContributions" FROM "payroll_items" WHERE "schoolId" = $1 AND "runId" = $2',
        schoolId, runId,
      );
      const employerContributions = items.reduce((total, item) =>
        total + Object.values(objectValue(item.employerContributions)).reduce((sum, amount) => sum + Number(amount || 0), 0), 0,
      );
      const gross = Number(run.totalGross);
      const deductions = Number(run.totalDeductions);
      const net = Number(run.totalNet);
      if (![gross, deductions, net, employerContributions].every(Number.isFinite) || gross <= 0 || deductions < 0 || net < 0 ||
          Math.abs(roundMoney(gross - deductions - net)) > 0.01) {
        throw new Error("PAYROLL_TOTALS_INVALID");
      }
      if (deductions > 0 && !ledgerConfig.employeeDeductionsPayableCode) throw new Error("EMPLOYEE_DEDUCTIONS_LEDGER_CONFIG_REQUIRED");
      if (employerContributions > 0 && (!ledgerConfig.employerContributionExpenseCode || !ledgerConfig.employerContributionsPayableCode)) {
        throw new Error("EMPLOYER_LEDGER_CONFIG_REQUIRED");
      }

      const codes = [
        String(ledgerConfig.salaryExpenseCode),
        String(paymentMode === "BANK" ? ledgerConfig.bankAccountCode : ledgerConfig.cashAccountCode),
        ...(deductions > 0 ? [String(ledgerConfig.employeeDeductionsPayableCode)] : []),
        ...(employerContributions > 0 ? [String(ledgerConfig.employerContributionExpenseCode), String(ledgerConfig.employerContributionsPayableCode)] : []),
      ];
      const accounts = await Promise.all(codes.map((code) =>
        tx.ledgerAccount.findUnique({ where: { schoolId_code: { schoolId, code } } }),
      ));
      if (accounts.some((account) => !account || !account.isActive)) {
        throw new Error("PAYROLL_LEDGER_ACCOUNTS_MISSING");
      }
      const accountByCode = new Map(codes.map((code, index) => [code, accounts[index]!.id]));
      const expenseCode = String(ledgerConfig.salaryExpenseCode);
      const paymentCode = String(paymentMode === "BANK" ? ledgerConfig.bankAccountCode : ledgerConfig.cashAccountCode);
      const entries = [
        { accountId: accountByCode.get(expenseCode)!, debitAmount: gross, creditAmount: 0, description: "Gross salary expense" },
        { accountId: accountByCode.get(paymentCode)!, debitAmount: 0, creditAmount: net, description: paymentMode + " salary payout — " + paymentReference },
      ];
      if (deductions > 0) entries.push({
        accountId: accountByCode.get(String(ledgerConfig.employeeDeductionsPayableCode))!,
        debitAmount: 0, creditAmount: deductions, description: "Employee statutory and other deductions payable",
      });
      if (employerContributions > 0) {
        entries.push({
          accountId: accountByCode.get(String(ledgerConfig.employerContributionExpenseCode))!,
          debitAmount: employerContributions, creditAmount: 0, description: "Employer statutory contribution expense",
        });
        entries.push({
          accountId: accountByCode.get(String(ledgerConfig.employerContributionsPayableCode))!,
          debitAmount: 0, creditAmount: employerContributions, description: "Employer statutory contributions payable",
        });
      }
      const ledgerTxn = await LedgerService.postTransaction({
        schoolId,
        referenceType: LedgerReferenceType.SALARY,
        referenceId: runId,
        sourceModule: LedgerModule.PAYROLL,
        description: "Payroll payout for " + String(run.month) + "/" + String(run.year) + " — " + paymentReference,
        postingDate,
        source: LedgerSource.USER,
        createdBy: req.user!.id,
        entries,
      }, tx);
      await tx.$executeRawUnsafe(
        'UPDATE "payroll_runs" SET "status" = \'PAID\', "paidById" = $3, "paidAt" = NOW(), "paymentMode" = $4, "paymentReference" = $5, "ledgerTransactionId" = $6 WHERE "schoolId" = $1 AND "id" = $2',
        schoolId, runId, req.user!.id, paymentMode, paymentReference, ledgerTxn.id,
      );
      await audit(tx, schoolId, req.user!.id, "PAYROLL_RUN_PAID", "PayrollRun", runId, {
        paymentMode, paymentReference, ledgerTransactionId: ledgerTxn.id,
        gross, deductions, net, employerContributions,
      });
      return { id: runId, status: "PAID", paymentMode, paymentReference, ledgerTransactionId: ledgerTxn.id };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
    res.json({ success: true, data: payment });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PAYROLL_RUN_NOT_FOUND") return void res.status(404).json({ success: false, error: "Payroll run not found." });
    if (message === "PAYROLL_RUN_NOT_LOCKED") return void res.status(409).json({ success: false, error: "Approve and lock the payroll run before recording payment." });
    if (message === "PAYROLL_LEDGER_CONFIG_REQUIRED") return void res.status(422).json({ success: false, error: "Configure salary expense, the selected bank/cash account, and employee deduction liability accounts in payroll statutory settings before payment." });
    if (message === "EMPLOYEE_DEDUCTIONS_LEDGER_CONFIG_REQUIRED") return void res.status(422).json({ success: false, error: "Configure the employee deductions payable account before posting payroll deductions." });
    if (message === "EMPLOYER_LEDGER_CONFIG_REQUIRED") return void res.status(422).json({ success: false, error: "Configure employer contribution expense and liability accounts before posting payroll with employer contributions." });
    if (message === "PAYROLL_LEDGER_ACCOUNTS_MISSING") return void res.status(422).json({ success: false, error: "One or more configured payroll ledger accounts are missing or inactive. Verify the account codes." });
    if (message === "PAYROLL_TOTALS_INVALID") return void res.status(422).json({ success: false, error: "Payroll totals do not balance. Review the draft before payment." });
    logger.error({ err: error }, "Record payroll payment failed");
    res.status(500).json({ success: false, error: "Unable to record payroll payment" });
  }
});

router.get("/runs/:id/items", authenticate, payrollAccess, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const items = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT i."id", i."userId", i."employeeNameSnapshot", i."employeeIdSnapshot", i."employeeRoleSnapshot", i."basicPay", i."grossEarnings", i."statutoryDeductions", i."otherDeductions", i."netPay", i."scheduledUnits", i."unpaidUnits", i."componentSnapshot", i."employerContributions", r."status" AS "runStatus", r."month", r."year" FROM "payroll_items" i INNER JOIN "payroll_runs" r ON r."id" = i."runId" AND r."schoolId" = i."schoolId" WHERE i."schoolId" = $1 AND i."runId" = $2 ORDER BY i."employeeNameSnapshot"',
        schoolId, String(req.params.id),
      ),
    );
    res.json({ success: true, data: items });
  } catch (error) {
    logger.error({ err: error }, "Read payroll items failed");
    res.status(500).json({ success: false, error: "Unable to load payroll register" });
  }
});

router.get("/register/:id.csv", authenticate, payrollAccess, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const items = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "employeeIdSnapshot", "employeeNameSnapshot", "employeeRoleSnapshot", "basicPay", "grossEarnings", "statutoryDeductions", "otherDeductions", "netPay" FROM "payroll_items" WHERE "schoolId" = $1 AND "runId" = $2 ORDER BY "employeeNameSnapshot"',
        schoolId, String(req.params.id),
      ),
    );
    const header = ["Employee ID", "Employee Name", "Role", "Basic Pay", "Gross Earnings", "Statutory Deductions", "Other Deductions", "Net Pay"];
    const body = items.map((item) => [
      item.employeeIdSnapshot, item.employeeNameSnapshot, item.employeeRoleSnapshot, item.basicPay,
      item.grossEarnings, item.statutoryDeductions, item.otherDeductions, item.netPay,
    ].map(csvCell).join(","));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="payroll-register.csv"');
    res.send([header.map(csvCell).join(","), ...body].join("\r\n"));
  } catch (error) {
    logger.error({ err: error }, "Export payroll register failed");
    res.status(500).json({ success: false, error: "Unable to export payroll register" });
  }
});

router.get("/payslips/me", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) {
    res.status(403).json({ success: false, error: "A school account is required." });
    return;
  }
  try {
    const slips = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT i."id", i."employeeNameSnapshot", i."basicPay", i."grossEarnings", i."statutoryDeductions", i."otherDeductions", i."netPay", r."month", r."year", r."status", r."lockedAt" FROM "payroll_items" i INNER JOIN "payroll_runs" r ON r."id" = i."runId" AND r."schoolId" = i."schoolId" WHERE i."schoolId" = $1 AND i."userId" = $2 AND r."status" IN (\'LOCKED\', \'PAID\') ORDER BY r."year" DESC, r."month" DESC',
        schoolId, req.user!.id,
      ),
    );
    res.json({
      success: true,
      data: slips.map((slip) => ({
        id: slip.id,
        month: new Date(Date.UTC(Number(slip.year), Number(slip.month) - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }),
        year: slip.year,
        status: slip.status,
        basicPay: Number(slip.basicPay),
        grossEarnings: Number(slip.grossEarnings),
        statutoryDeductions: Number(slip.statutoryDeductions),
        otherDeductions: Number(slip.otherDeductions),
        netSalary: Number(slip.netPay),
      })),
    });
  } catch (error) {
    logger.error({ err: error }, "List employee payslips failed");
    res.status(500).json({ success: false, error: "Unable to load payslips" });
  }
});

router.get("/payslips/:id", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) {
    res.status(403).send("A school account is required.");
    return;
  }
  try {
    const rows = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT i.*, r."month", r."year", r."status" AS "runStatus", s."name" AS "schoolName", s."address" AS "schoolAddress" FROM "payroll_items" i INNER JOIN "payroll_runs" r ON r."id" = i."runId" AND r."schoolId" = i."schoolId" INNER JOIN "schools" s ON s."id" = i."schoolId" WHERE i."schoolId" = $1 AND i."id" = $2 AND i."userId" = $3 AND r."status" IN (\'LOCKED\', \'PAID\') LIMIT 1',
        schoolId, String(req.params.id), req.user!.id,
      ),
    );
    if (!rows.length) {
      res.status(404).send("Payslip not found.");
      return;
    }
    const slip = rows[0];
    const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[char] ?? char));
    const monthName = new Date(Date.UTC(Number(slip.year), Number(slip.month) - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
    const rowsHtml = [
      ["Basic Pay", slip.basicPay],
      ["Gross Earnings", slip.grossEarnings],
      ["Statutory Deductions", slip.statutoryDeductions],
      ["Other Deductions", slip.otherDeductions],
      ["Net Pay", slip.netPay],
    ].map((entry) => "<tr><td>" + escape(entry[0]) + "</td><td>₹" + Number(entry[1]).toFixed(2) + "</td></tr>").join("");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send("<!doctype html><html><head><meta charset=\"utf-8\"><title>Payslip</title><style>body{font-family:Arial,sans-serif;margin:40px;color:#172033}main{max-width:760px;margin:auto}h1{margin-bottom:4px}table{border-collapse:collapse;width:100%;margin-top:24px}td{border:1px solid #ddd;padding:12px}tr:last-child{font-weight:700;background:#eef2f7}</style></head><body><main><h1>" + escape(slip.schoolName) + "</h1><p>" + escape(slip.schoolAddress) + "</p><h2>Payslip — " + escape(monthName) + "</h2><p>Employee: " + escape(slip.employeeNameSnapshot) + "</p><table>" + rowsHtml + "</table><p>Payroll status: " + escape(slip.runStatus) + "</p></main></body></html>");
  } catch (error) {
    logger.error({ err: error }, "Render employee payslip failed");
    res.status(500).send("Unable to render payslip.");
  }
});

export default router;
