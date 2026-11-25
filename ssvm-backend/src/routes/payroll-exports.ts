import { randomUUID } from "node:crypto";
import { Router, Response } from "express";
import { Prisma } from "@prisma/client";
import { AuthRequest, authenticate } from "../middleware/auth";
import { requirePayrollPermission } from "../lib/payroll-permissions";
import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import { assertEligibleEmployeeInTx, EmployeeEligibilityError } from "../lib/employee-eligibility";
import { PayslipPdfError, PayslipPdfService } from "../services/payslip-pdf.service";
import { sumDecimals, toDecimal } from "../lib/money";
import {
  BankCryptoError,
  decryptBankAccountNumber,
  encryptBankAccountNumber,
  maskAccountLast4,
} from "../lib/bank-crypto";

const router = Router();
const bankDetailsViewer = requirePayrollPermission("PAYROLL_BANK_DETAILS_VIEW", "PAYROLL_VIEW");
const bankDetailsEditor = requirePayrollPermission("PAYROLL_BANK_DETAILS_EDIT");
const bankDetailsApprover = requirePayrollPermission("SALARY_APPROVE", "PAYROLL_APPROVE");
const financeExporter = requirePayrollPermission("PAYROLL_EXPORT");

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

function maskAccountNumber(accountNumber: string): string {
  const clean = String(accountNumber ?? "").trim();
  if (clean.length <= 4) return "****";
  return "*".repeat(Math.max(4, clean.length - 4)) + clean.slice(-4);
}

function safeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const sanitized = /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw;
  return '"' + sanitized.replace(/"/g, '""') + '"';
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
// Employee Bank Details (Masked in Normal Views)
// ═══════════════════════════════════════════════

router.get("/bank-details", authenticate, bankDetailsViewer, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const rows = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT b."id", b."userId", u."name" AS "employeeName", u."employeeId", b."beneficiaryName", b."bankName", b."accountLast4", b."encryptionKeyVersion", b."ifscCode", b."accountType", b."status", b."isVerified", b."changeReason", b."approvedById", b."approvedAt", b."rejectedById", b."rejectedAt", b."rejectionReason", b."updatedById", b."updatedAt" FROM "employee_bank_accounts" b INNER JOIN "users" u ON u."id" = b."userId" AND u."schoolId" = b."schoolId" WHERE b."schoolId" = $1 ORDER BY u."name" ASC',
        schoolId,
      ),
    );
    res.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        employeeName: r.employeeName,
        employeeId: r.employeeId,
        beneficiaryName: r.beneficiaryName,
        bankName: r.bankName,
        accountNumberMasked: maskAccountLast4(r.accountLast4),
        encryptionKeyVersion: r.encryptionKeyVersion,
        ifscCode: r.ifscCode,
        accountType: r.accountType,
        status: r.status,
        isVerified: Boolean(r.isVerified),
        changeReason: r.changeReason ?? null,
        approvedById: r.approvedById ?? null,
        approvedAt: r.approvedAt ?? null,
        rejectedById: r.rejectedById ?? null,
        rejectedAt: r.rejectedAt ?? null,
        rejectionReason: r.rejectionReason ?? null,
        updatedById: r.updatedById,
        updatedAt: r.updatedAt,
      })),
    });
  } catch (error) {
    logger.error({ err: error }, "Load masked employee bank details failed");
    res.status(500).json({ success: false, error: "Unable to load employee bank details" });
  }
});

router.put("/bank-details/:userId", authenticate, bankDetailsEditor, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const userId = String(req.params.userId);
  const beneficiaryName = String(req.body?.beneficiaryName ?? "").trim();
  const bankName = req.body?.bankName ? String(req.body.bankName).trim().slice(0, 100) : null;
  const accountNumber = String(req.body?.accountNumber ?? "").replace(/\s+/g, "");
  const ifscCode = String(req.body?.ifscCode ?? "").trim().toUpperCase();
  const accountType = String(req.body?.accountType ?? "SAVINGS").trim().toUpperCase();
  const changeReason = req.body?.changeReason ? String(req.body.changeReason).trim().slice(0, 500) : null;

  if (beneficiaryName.length < 2 || beneficiaryName.length > 100 ||
      !/^\d{9,18}$/.test(accountNumber) ||
      !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode) ||
      !["SAVINGS", "CURRENT"].includes(accountType)) {
    res.status(400).json({
      success: false,
      error: "Provide valid beneficiaryName, numeric accountNumber (9–18 digits), valid 11-character IFSC code, and accountType (SAVINGS/CURRENT).",
    });
    return;
  }

  try {
    const encryptedPayload = encryptBankAccountNumber(accountNumber);
    const saved = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await assertEligibleEmployeeInTx(tx, schoolId, userId);
      const id = randomUUID();
      await tx.$executeRawUnsafe(
        'INSERT INTO "employee_bank_accounts" ("id", "schoolId", "userId", "beneficiaryName", "bankName", "accountNumberEncrypted", "accountLast4", "encryptionKeyVersion", "ifscCode", "accountType", "status", "isVerified", "changeReason", "updatedById", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, \'PENDING_APPROVAL\', FALSE, $11, $12, NOW(), NOW()) ON CONFLICT ("schoolId", "userId") DO UPDATE SET "beneficiaryName" = EXCLUDED."beneficiaryName", "bankName" = EXCLUDED."bankName", "accountNumberEncrypted" = EXCLUDED."accountNumberEncrypted", "accountLast4" = EXCLUDED."accountLast4", "encryptionKeyVersion" = EXCLUDED."encryptionKeyVersion", "ifscCode" = EXCLUDED."ifscCode", "accountType" = EXCLUDED."accountType", "status" = \'PENDING_APPROVAL\', "isVerified" = FALSE, "changeReason" = EXCLUDED."changeReason", "approvedById" = NULL, "approvedAt" = NULL, "rejectedById" = NULL, "rejectedAt" = NULL, "rejectionReason" = NULL, "updatedById" = EXCLUDED."updatedById", "updatedAt" = NOW()',
        id, schoolId, userId, beneficiaryName, bankName, encryptedPayload.encrypted, encryptedPayload.last4, encryptedPayload.keyVersion, ifscCode, accountType, changeReason, req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "EMPLOYEE_BANK_DETAILS_UPDATED", "EmployeeBankAccount", userId, {
        accountNumberMasked: maskAccountLast4(encryptedPayload.last4),
        encryptionKeyVersion: encryptedPayload.keyVersion,
        ifscCode,
        accountType,
        status: "PENDING_APPROVAL",
      });
      return {
        userId,
        beneficiaryName,
        bankName,
        accountNumberMasked: maskAccountLast4(encryptedPayload.last4),
        ifscCode,
        accountType,
        status: "PENDING_APPROVAL",
      };
    });
    res.json({ success: true, data: saved });
  } catch (error) {
    if (error instanceof EmployeeEligibilityError) {
      res.status(error.statusCode).json({ success: false, error: error.message, code: error.code });
      return;
    }
    if (error instanceof BankCryptoError) {
      logger.error({ err: error }, "Bank encryption configuration error");
      res.status(500).json({ success: false, error: "Bank encryption service is unavailable." });
      return;
    }
    logger.error({ err: error }, "Save employee bank details failed");
    res.status(500).json({ success: false, error: "Unable to save employee bank details" });
  }
});

router.post("/bank-details/:userId/approve", authenticate, bankDetailsApprover, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const userId = String(req.params.userId);
  try {
    const approved = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "status", "updatedById", "accountLast4" FROM "employee_bank_accounts" WHERE "schoolId" = $1 AND "userId" = $2 FOR UPDATE',
        schoolId, userId,
      );
      const record = rows[0];
      if (!record) throw new Error("BANK_ACCOUNT_NOT_FOUND");
      if (record.status !== "PENDING_APPROVAL") throw new Error("BANK_ACCOUNT_NOT_PENDING");
      if (record.updatedById === req.user!.id) throw new Error("MAKER_CANNOT_APPROVE");
      await tx.$executeRawUnsafe(
        'UPDATE "employee_bank_accounts" SET "status" = \'APPROVED\', "isVerified" = TRUE, "approvedById" = $3, "approvedAt" = NOW(), "rejectedById" = NULL, "rejectedAt" = NULL, "rejectionReason" = NULL WHERE "schoolId" = $1 AND "userId" = $2',
        schoolId, userId, req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "EMPLOYEE_BANK_DETAILS_APPROVED", "EmployeeBankAccount", userId, {
        accountNumberMasked: maskAccountLast4(record.accountLast4),
      });
      return { userId, status: "APPROVED", isVerified: true };
    });
    res.json({ success: true, data: approved });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg === "BANK_ACCOUNT_NOT_FOUND") return void res.status(404).json({ success: false, error: "Bank account record not found." });
    if (msg === "BANK_ACCOUNT_NOT_PENDING") return void res.status(409).json({ success: false, error: "Only pending bank details can be approved." });
    if (msg === "MAKER_CANNOT_APPROVE") return void res.status(403).json({ success: false, error: "Maker-checker rule: the person who submitted bank details cannot approve them." });
    logger.error({ err: error }, "Approve employee bank details failed");
    res.status(500).json({ success: false, error: "Unable to approve employee bank details" });
  }
});

router.post("/bank-details/:userId/reject", authenticate, bankDetailsApprover, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const userId = String(req.params.userId);
  const reason = String(req.body?.reason ?? req.body?.rejectionReason ?? "").trim();
  if (reason.length < 3 || reason.length > 500) {
    res.status(400).json({ success: false, error: "Provide a rejection reason (3–500 characters)." });
    return;
  }
  try {
    const rejected = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "status", "updatedById", "accountLast4" FROM "employee_bank_accounts" WHERE "schoolId" = $1 AND "userId" = $2 FOR UPDATE',
        schoolId, userId,
      );
      const record = rows[0];
      if (!record) throw new Error("BANK_ACCOUNT_NOT_FOUND");
      if (record.status !== "PENDING_APPROVAL") throw new Error("BANK_ACCOUNT_NOT_PENDING");
      if (record.updatedById === req.user!.id) throw new Error("MAKER_CANNOT_REJECT");
      await tx.$executeRawUnsafe(
        'UPDATE "employee_bank_accounts" SET "status" = \'REJECTED\', "isVerified" = FALSE, "rejectedById" = $3, "rejectedAt" = NOW(), "rejectionReason" = $4 WHERE "schoolId" = $1 AND "userId" = $2',
        schoolId, userId, req.user!.id, reason,
      );
      await audit(tx, schoolId, req.user!.id, "EMPLOYEE_BANK_DETAILS_REJECTED", "EmployeeBankAccount", userId, {
        accountNumberMasked: maskAccountLast4(record.accountLast4),
        reason,
      });
      return { userId, status: "REJECTED", rejectionReason: reason };
    });
    res.json({ success: true, data: rejected });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg === "BANK_ACCOUNT_NOT_FOUND") return void res.status(404).json({ success: false, error: "Bank account record not found." });
    if (msg === "BANK_ACCOUNT_NOT_PENDING") return void res.status(409).json({ success: false, error: "Only pending bank details can be rejected." });
    if (msg === "MAKER_CANNOT_REJECT") return void res.status(403).json({ success: false, error: "Maker-checker rule: the person who submitted bank details cannot reject them." });
    logger.error({ err: error }, "Reject employee bank details failed");
    res.status(500).json({ success: false, error: "Unable to reject employee bank details" });
  }
});

// ═══════════════════════════════════════════════
// Downloadable PDF Payslip (Employee Ownership)
// ═══════════════════════════════════════════════

router.get("/payslips/:id/pdf", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) {
    res.status(403).json({ success: false, error: "A school account is required." });
    return;
  }
  const payslipId = String(req.params.id);

  try {
    const slip = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT i.*, r."month", r."year", r."status" AS "runStatus", r."paymentReference", s."name" AS "schoolName", s."address" AS "schoolAddress" FROM "payroll_items" i INNER JOIN "payroll_runs" r ON r."id" = i."runId" AND r."schoolId" = i."schoolId" INNER JOIN "schools" s ON s."id" = i."schoolId" WHERE i."schoolId" = $1 AND i."id" = $2 AND i."userId" = $3 AND r."status" IN (\'LOCKED\', \'PAID\') LIMIT 1',
        schoolId, payslipId, req.user!.id,
      );
      return rows[0] ?? null;
    });

    if (!slip) {
      res.status(404).json({ success: false, error: "Payslip not found." });
      return;
    }

    const snapshot = Array.isArray(slip.componentSnapshot) ? slip.componentSnapshot : [];
    const earnings = snapshot
      .filter((c: RawRow) => String(c.kind).toUpperCase() === "EARNING")
      .map((c: RawRow) => ({ name: String(c.name ?? c.code), amount: Number(c.amount ?? 0).toFixed(2) }));
    const deductions = snapshot
      .filter((c: RawRow) => String(c.kind).toUpperCase() === "DEDUCTION")
      .map((c: RawRow) => ({ name: String(c.name ?? c.code), amount: Number(c.amount ?? 0).toFixed(2) }));
    const statutory = snapshot
      .filter((c: RawRow) => String(c.kind).toUpperCase() === "STATUTORY_DEDUCTION")
      .map((c: RawRow) => ({ name: String(c.name ?? c.code), amount: Number(c.amount ?? 0).toFixed(2) }));
    const erMap = objectValue(slip.employerContributions);
    const employerContributions = Object.entries(erMap).map(([code, amt]) => ({
      name: `${code} (Employer)`,
      amount: Number(amt ?? 0).toFixed(2),
    }));

    const monthLabel = new Date(Date.UTC(Number(slip.year), Number(slip.month) - 1, 1))
      .toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

    const pdfBuffer = await PayslipPdfService.generatePdfBuffer({
      schoolId,
      payslipId,
      schoolName: String(slip.schoolName ?? "SSVM School"),
      schoolAddress: String(slip.schoolAddress ?? ""),
      monthLabel,
      employeeName: String(slip.employeeNameSnapshot ?? ""),
      employeeId: String(slip.employeeIdSnapshot || slip.userId),
      employeeRole: String(slip.employeeRoleSnapshot ?? ""),
      basicPay: Number(slip.basicPay).toFixed(2),
      grossEarnings: Number(slip.grossEarnings).toFixed(2),
      statutoryDeductions: Number(slip.statutoryDeductions).toFixed(2),
      otherDeductions: Number(slip.otherDeductions).toFixed(2),
      netPay: Number(slip.netPay).toFixed(2),
      runStatus: String(slip.runStatus),
      paymentReference: String(slip.paymentReference || "Pending Transfer"),
      earnings,
      deductions,
      statutory,
      employerContributions,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="Payslip-${slip.year}-${String(slip.month).padStart(2, "0")}.pdf"`);
    res.send(pdfBuffer);
  } catch (error) {
    if (error instanceof PayslipPdfError) {
      res.status(500).json({ success: false, code: error.code, error: error.message });
      return;
    }
    logger.error({ err: error, payslipId }, "Generate employee PDF payslip failed");
    res.status(500).json({ success: false, code: "PAYSLIP_PDF_GENERATION_FAILED", error: "Unable to generate PDF payslip" });
  }
});

// ═══════════════════════════════════════════════
// Configurable Generic Bank-Transfer Export
// ═══════════════════════════════════════════════

router.get("/runs/:id/bank-export", authenticate, financeExporter, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const runId = String(req.params.id);

  try {
    const exported = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const runs = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "month", "year", "status", "totalNet" FROM "payroll_runs" WHERE "schoolId" = $1 AND "id" = $2 LIMIT 1',
        schoolId, runId,
      );
      const run = runs[0];
      if (!run) throw new Error("PAYROLL_RUN_NOT_FOUND");
      if (!["APPROVED", "LOCKED", "PAID"].includes(String(run.status))) {
        throw new Error("PAYROLL_RUN_NOT_APPROVED");
      }

      const items = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT i."userId", i."employeeNameSnapshot", i."employeeIdSnapshot", i."netPay", b."beneficiaryName", b."accountNumberEncrypted", b."status" AS "bankStatus", b."ifscCode", b."bankName" FROM "payroll_items" i LEFT JOIN "employee_bank_accounts" b ON b."schoolId" = i."schoolId" AND b."userId" = i."userId" WHERE i."schoolId" = $1 AND i."runId" = $2 ORDER BY i."employeeNameSnapshot" ASC',
        schoolId, runId,
      );

      const missingBank: string[] = [];
      const decryptedAccounts = new Map<string, string>();
      for (const item of items) {
        const net = toDecimal(item.netPay);
        if (net.gt(0)) {
          const ifsc = String(item.ifscCode ?? "");
          const ben = String(item.beneficiaryName ?? "");
          const status = String(item.bankStatus ?? "");
          const enc = String(item.accountNumberEncrypted ?? "");
          if (!ben || status !== "APPROVED" || !enc || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
            missingBank.push(String(item.employeeNameSnapshot || item.userId));
            continue;
          }
          try {
            const plainAcct = decryptBankAccountNumber(enc);
            if (!/^\d{9,18}$/.test(plainAcct)) {
              missingBank.push(String(item.employeeNameSnapshot || item.userId));
              continue;
            }
            decryptedAccounts.set(String(item.userId), plainAcct);
          } catch {
            missingBank.push(String(item.employeeNameSnapshot || item.userId));
          }
        }
      }
      if (missingBank.length > 0) {
        throw new Error("BANK_DETAILS_MISSING:" + missingBank.join(", "));
      }

      const exportTotal = sumDecimals(...items.map((i) => i.netPay));
      const runNet = toDecimal(run.totalNet);
      if (!exportTotal.eq(runNet)) {
        throw new Error("BANK_EXPORT_TOTAL_MISMATCH");
      }

      const periodLabel = `${run.year}-${String(run.month).padStart(2, "0")}`;
      const defaultHeaders = [
        "Beneficiary Name",
        "Bank Account Number",
        "IFSC",
        "Payment Amount",
        "Payment Reference",
        "Payroll Period",
      ];
      const customHeaders = typeof req.query.headers === "string"
        ? req.query.headers.split(",").map((h) => h.trim()).filter(Boolean)
        : null;
      const headers = customHeaders && customHeaders.length === 6 ? customHeaders : defaultHeaders;

      const rows = items
        .filter((item) => toDecimal(item.netPay).gt(0))
        .map((item, idx) => [
          item.beneficiaryName,
          decryptedAccounts.get(String(item.userId)) ?? "",
          item.ifscCode,
          toDecimal(item.netPay).toFixed(2),
          `SAL-${periodLabel}-${String(idx + 1).padStart(3, "0")}`,
          periodLabel,
        ]);

      await audit(tx, schoolId, req.user!.id, "PAYROLL_BANK_EXPORT_GENERATED", "PayrollRun", runId, {
        period: periodLabel,
        beneficiaryCount: rows.length,
        exportTotal: exportTotal.toFixed(2),
        runStatus: run.status,
      });

      return {
        periodLabel,
        csv: [headers.map(safeCsvCell).join(","), ...rows.map((r) => r.map(safeCsvCell).join(","))].join("\r\n"),
      };
    });

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="bank-transfer-${exported.periodLabel}.csv"`);
    res.send(exported.csv);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PAYROLL_RUN_NOT_FOUND") return void res.status(404).json({ success: false, error: "Payroll run not found." });
    if (message === "PAYROLL_RUN_NOT_APPROVED") return void res.status(409).json({ success: false, error: "Bank-transfer export requires an APPROVED, LOCKED, or PAID payroll run." });
    if (message.startsWith("BANK_DETAILS_MISSING:")) return void res.status(422).json({ success: false, error: "Valid bank account details (beneficiary, account number, IFSC) are missing for: " + message.split(":")[1] });
    if (message === "BANK_EXPORT_TOTAL_MISMATCH") return void res.status(422).json({ success: false, error: "Export total does not reconcile with approved payroll net total." });
    logger.error({ err: error }, "Bank-transfer export failed");
    res.status(500).json({ success: false, error: "Unable to generate bank-transfer export" });
  }
});

export default router;
