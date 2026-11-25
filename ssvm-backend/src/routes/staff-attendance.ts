import { randomUUID } from "node:crypto";
import { Router, Response } from "express";
import { Prisma } from "@prisma/client";
import { AuthRequest, authenticate } from "../middleware/auth";
import { hasPayrollPermission, requirePayrollPermission } from "../lib/payroll-permissions";
import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import logger from "../lib/logger";
import { assertEligibleEmployeeInTx, EmployeeEligibilityError, isEligibleEmployeeRole } from "../lib/employee-eligibility";
import { roundMoney } from "../lib/payroll-calculator";

const router = Router();
const attendanceManager = requirePayrollPermission("STAFF_ATTENDANCE_MANAGE", "PAYROLL_RUN_CREATE");
const leaveManager = requirePayrollPermission("STAFF_LEAVE_MANAGE");
const leaveApprover = requirePayrollPermission("STAFF_LEAVE_APPROVE");

type RawRow = Record<string, any>;
type TenantTx = Prisma.TransactionClient;

const VALID_ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "HALF_DAY", "PAID_LEAVE", "UNPAID_LEAVE"] as const;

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

function eachDate(start: string, end: string): string[] {
  const values: string[] = [];
  for (let cursor = start; cursor <= end;) {
    values.push(cursor);
    const next = new Date(cursor + "T00:00:00.000Z");
    next.setUTCDate(next.getUTCDate() + 1);
    cursor = next.toISOString().slice(0, 10);
  }
  return values;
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
// Daily Attendance (All Eligible School Employees)
// ═══════════════════════════════════════════════

router.post("/attendance", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;

  const isHrOperator = hasPayrollPermission(req.user, "STAFF_ATTENDANCE_MANAGE");
  const targetUserId = isHrOperator && req.body?.userId ? String(req.body.userId) : req.user!.id;
  if (!isHrOperator && targetUserId !== req.user!.id) {
    res.status(403).json({ success: false, error: "Employees can only record their own attendance." });
    return;
  }

  const date = req.body?.date;
  const status = String(req.body?.status ?? "").trim().toUpperCase();
  const checkInAt = req.body?.checkInAt ? new Date(req.body.checkInAt) : null;
  const checkOutAt = req.body?.checkOutAt ? new Date(req.body.checkOutAt) : null;
  const defaultUnits = status === "HALF_DAY" ? 0.5 : 1;
  const units = req.body?.units !== undefined ? Number(req.body.units) : defaultUnits;
  const remarks = req.body?.remarks ? String(req.body.remarks).slice(0, 300) : null;

  if (!isValidDateKey(date) || !(VALID_ATTENDANCE_STATUSES as readonly string[]).includes(status) ||
      !Number.isFinite(units) || units <= 0 || units > 2) {
    res.status(400).json({ success: false, error: "Provide valid date, status, and units (0–2)." });
    return;
  }

  try {
    const saved = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await assertEligibleEmployeeInTx(tx, schoolId, targetUserId);
      const id = randomUUID();
      await tx.$executeRawUnsafe(
        'INSERT INTO "employee_attendance" ("id", "schoolId", "userId", "date", "status", "checkInAt", "checkOutAt", "units", "remarks", "source", "recordedById", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW()) ON CONFLICT ("schoolId", "userId", "date") DO UPDATE SET "status" = EXCLUDED."status", "checkInAt" = COALESCE(EXCLUDED."checkInAt", "employee_attendance"."checkInAt"), "checkOutAt" = COALESCE(EXCLUDED."checkOutAt", "employee_attendance"."checkOutAt"), "units" = EXCLUDED."units", "remarks" = EXCLUDED."remarks", "source" = EXCLUDED."source", "recordedById" = EXCLUDED."recordedById", "updatedAt" = NOW()',
        id, schoolId, targetUserId, date, status, checkInAt, checkOutAt, roundMoney(units), remarks, isHrOperator ? "MANUAL" : "CHECK_IN", req.user!.id,
      );
      await audit(tx, schoolId, req.user!.id, "STAFF_ATTENDANCE_RECORDED", "EmployeeAttendance", targetUserId, {
        date, status, units: roundMoney(units),
      });
      return { userId: targetUserId, date, status, units: roundMoney(units) };
    });
    res.json({ success: true, data: saved });
  } catch (error) {
    if (error instanceof EmployeeEligibilityError) {
      res.status(error.statusCode).json({ success: false, error: error.message, code: error.code });
      return;
    }
    logger.error({ err: error }, "Save staff attendance failed");
    res.status(500).json({ success: false, error: "Unable to save staff attendance" });
  }
});

router.get("/attendance", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const isHrOperator = hasPayrollPermission(req.user, "STAFF_ATTENDANCE_MANAGE");
  const filterUserId = isHrOperator ? (req.query.userId ? String(req.query.userId) : null) : req.user!.id;
  const month = req.query.month ? Number(req.query.month) : new Date().getUTCMonth() + 1;
  const year = req.query.year ? Number(req.query.year) : new Date().getUTCFullYear();
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100) {
    res.status(400).json({ success: false, error: "Provide valid month and year." });
    return;
  }
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  try {
    const data = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        `SELECT a."id", a."userId", u."name" AS "employeeName", u.role::text AS "employeeRole", a."date"::text AS "date", a."status", a."checkInAt", a."checkOutAt", a."units", a."remarks", a."source" FROM "employee_attendance" a INNER JOIN "users" u ON u."id" = a."userId" AND u."schoolId" = a."schoolId" WHERE a."schoolId" = $1 AND a."date" BETWEEN $2::date AND $3::date ${filterUserId ? 'AND a."userId" = $4' : ""} ORDER BY a."date" DESC, u."name" ASC`,
        ...(filterUserId ? [schoolId, start, end, filterUserId] : [schoolId, start, end]),
      );
      const summary = {
        presentDays: rows.filter((r) => r.status === "PRESENT").length,
        absentDays: rows.filter((r) => r.status === "ABSENT").length,
        halfDays: rows.filter((r) => r.status === "HALF_DAY").length,
        paidLeaveDays: rows.filter((r) => r.status === "PAID_LEAVE").length,
        unpaidLeaveDays: rows.filter((r) => r.status === "UNPAID_LEAVE").length,
      };
      return { records: rows, summary };
    });
    res.json({ success: true, data });
  } catch (error) {
    logger.error({ err: error }, "Load staff attendance failed");
    res.status(500).json({ success: false, error: "Unable to load staff attendance" });
  }
});

// ═══════════════════════════════════════════════
// Leave Balances & Leave Applications
// ═══════════════════════════════════════════════

router.get("/leave-balances", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const isHrOperator = hasPayrollPermission(req.user, "STAFF_LEAVE_MANAGE");
  const targetUserId = isHrOperator && req.query.userId ? String(req.query.userId) : req.user!.id;
  const year = req.query.year ? Number(req.query.year) : new Date().getUTCFullYear();

  try {
    const rows = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "userId", "year", "leaveType", "allocated", "used", ("allocated" - "used") AS "remaining" FROM "employee_leave_balances" WHERE "schoolId" = $1 AND "userId" = $2 AND "year" = $3 ORDER BY "leaveType" ASC',
        schoolId, targetUserId, year,
      ),
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    logger.error({ err: error }, "Load leave balances failed");
    res.status(500).json({ success: false, error: "Unable to load leave balances" });
  }
});

router.put("/leave-balances", authenticate, leaveManager, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const userId = String(req.body?.userId ?? "");
  const year = Number(req.body?.year ?? new Date().getUTCFullYear());
  const leaveType = String(req.body?.leaveType ?? "").trim().toUpperCase();
  const allocated = Number(req.body?.allocated);
  if (!userId || !Number.isInteger(year) || !leaveType || !Number.isFinite(allocated) || allocated < 0) {
    res.status(400).json({ success: false, error: "Provide valid userId, year, leaveType, and non-negative allocated days." });
    return;
  }

  try {
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await assertEligibleEmployeeInTx(tx, schoolId, userId);
      await tx.$executeRawUnsafe(
        'INSERT INTO "employee_leave_balances" ("id", "schoolId", "userId", "year", "leaveType", "allocated", "used", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, 0, NOW()) ON CONFLICT ("schoolId", "userId", "year", "leaveType") DO UPDATE SET "allocated" = EXCLUDED."allocated", "updatedAt" = NOW()',
        randomUUID(), schoolId, userId, year, leaveType, roundMoney(allocated),
      );
      await audit(tx, schoolId, req.user!.id, "STAFF_LEAVE_BALANCE_UPDATED", "EmployeeLeaveBalance", userId, {
        year, leaveType, allocated: roundMoney(allocated),
      });
    });
    res.json({ success: true });
  } catch (error) {
    if (error instanceof EmployeeEligibilityError) {
      res.status(error.statusCode).json({ success: false, error: error.message, code: error.code });
      return;
    }
    logger.error({ err: error }, "Save leave balance failed");
    res.status(500).json({ success: false, error: "Unable to save leave balance" });
  }
});

router.post("/leaves", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  if (!isEligibleEmployeeRole(req.user!.role)) {
    res.status(403).json({ success: false, error: "Only school employees can submit leave requests." });
    return;
  }

  const isHrOperator = ["ERP_ADMIN", "HR"].includes(req.user!.role);
  const targetUserId = isHrOperator && req.body?.userId ? String(req.body.userId) : req.user!.id;
  const leaveType = String(req.body?.leaveType ?? "CASUAL").trim().toUpperCase();
  const isPaid = req.body?.isPaid !== undefined ? Boolean(req.body.isPaid) : !["UNPAID", "LOSS_OF_PAY", "LOP"].includes(leaveType);
  const startDate = String(req.body?.startDate ?? "").slice(0, 10);
  const endDate = String(req.body?.endDate ?? "").slice(0, 10);
  const reason = String(req.body?.reason ?? "").trim();

  if (!isValidDateKey(startDate) || !isValidDateKey(endDate) || startDate > endDate || reason.length < 3) {
    res.status(400).json({ success: false, error: "Provide valid startDate, endDate, and reason." });
    return;
  }

  const totalDays = eachDate(startDate, endDate).length;

  try {
    const leaveId = randomUUID();
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await assertEligibleEmployeeInTx(tx, schoolId, targetUserId);
      if (isPaid) {
        const year = Number(startDate.slice(0, 4));
        const balRows = await tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "allocated", "used" FROM "employee_leave_balances" WHERE "schoolId" = $1 AND "userId" = $2 AND "year" = $3 AND "leaveType" = $4 LIMIT 1',
          schoolId, targetUserId, year, leaveType,
        );
        if (balRows.length > 0) {
          const remaining = Number(balRows[0].allocated) - Number(balRows[0].used);
          if (remaining < totalDays) throw new Error("INSUFFICIENT_LEAVE_BALANCE");
        }
      }
      await tx.$executeRawUnsafe(
        'INSERT INTO "employee_leave_requests" ("id", "schoolId", "userId", "leaveType", "isPaid", "startDate", "endDate", "totalDays", "reason", "status", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, \'PENDING\', NOW(), NOW())',
        leaveId, schoolId, targetUserId, leaveType, isPaid, startDate, endDate, totalDays, reason.slice(0, 500),
      );
      await audit(tx, schoolId, req.user!.id, "STAFF_LEAVE_APPLIED", "EmployeeLeaveRequest", leaveId, {
        userId: targetUserId, leaveType, isPaid, startDate, endDate, totalDays,
      });
    });
    res.status(201).json({ success: true, data: { id: leaveId, status: "PENDING", totalDays, isPaid } });
  } catch (error) {
    if (error instanceof EmployeeEligibilityError) {
      res.status(error.statusCode).json({ success: false, error: error.message, code: error.code });
      return;
    }
    if (error instanceof Error && error.message === "INSUFFICIENT_LEAVE_BALANCE") {
      res.status(422).json({ success: false, error: "Insufficient leave balance for this paid leave type." });
      return;
    }
    logger.error({ err: error }, "Apply staff leave failed");
    res.status(500).json({ success: false, error: "Unable to submit leave application" });
  }
});

router.get("/leaves", authenticate, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const isHrOperator = hasPayrollPermission(req.user, "STAFF_LEAVE_MANAGE");
  const filterUserId = isHrOperator ? (req.query.userId ? String(req.query.userId) : null) : req.user!.id;
  try {
    const rows = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.$queryRawUnsafe<RawRow[]>(
        `SELECT l."id", l."userId", u."name" AS "employeeName", u.role::text AS "employeeRole", l."leaveType", l."isPaid", l."startDate"::text AS "startDate", l."endDate"::text AS "endDate", l."totalDays", l."reason", l."status", l."approvedById", l."approvedAt", l."rejectionReason", l."createdAt" FROM "employee_leave_requests" l INNER JOIN "users" u ON u."id" = l."userId" AND u."schoolId" = l."schoolId" WHERE l."schoolId" = $1 ${filterUserId ? 'AND l."userId" = $2' : ""} ORDER BY l."createdAt" DESC LIMIT 200`,
        ...(filterUserId ? [schoolId, filterUserId] : [schoolId]),
      ),
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    logger.error({ err: error }, "Load staff leaves failed");
    res.status(500).json({ success: false, error: "Unable to load leave requests" });
  }
});

router.post("/leaves/:id/approve", authenticate, leaveApprover, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const leaveId = String(req.params.id);

  try {
    const result = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "userId", "leaveType", "isPaid", "startDate"::text AS "startDate", "endDate"::text AS "endDate", "totalDays", "status" FROM "employee_leave_requests" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, leaveId,
      );
      const leave = rows[0];
      if (!leave) throw new Error("LEAVE_NOT_FOUND");
      if (leave.status !== "PENDING") throw new Error("LEAVE_NOT_PENDING");
      if (String(leave.userId) === req.user!.id) throw new Error("SELF_APPROVAL_FORBIDDEN");

      if (Boolean(leave.isPaid)) {
        const year = Number(String(leave.startDate).slice(0, 4));
        const balRows = await tx.$queryRawUnsafe<RawRow[]>(
          'SELECT "id", "allocated", "used" FROM "employee_leave_balances" WHERE "schoolId" = $1 AND "userId" = $2 AND "year" = $3 AND "leaveType" = $4 LIMIT 1 FOR UPDATE',
          schoolId, leave.userId, year, leave.leaveType,
        );
        if (balRows.length > 0) {
          const remaining = Number(balRows[0].allocated) - Number(balRows[0].used);
          if (remaining < Number(leave.totalDays)) throw new Error("INSUFFICIENT_LEAVE_BALANCE");
          await tx.$executeRawUnsafe(
            'UPDATE "employee_leave_balances" SET "used" = "used" + $2, "updatedAt" = NOW() WHERE "id" = $1',
            balRows[0].id, Number(leave.totalDays),
          );
        }
      }

      await tx.$executeRawUnsafe(
        'UPDATE "employee_leave_requests" SET "status" = \'APPROVED\', "approvedById" = $3, "approvedAt" = NOW(), "updatedAt" = NOW() WHERE "schoolId" = $1 AND "id" = $2',
        schoolId, leaveId, req.user!.id,
      );

      const attStatus = Boolean(leave.isPaid) ? "PAID_LEAVE" : "UNPAID_LEAVE";
      for (const date of eachDate(String(leave.startDate).slice(0, 10), String(leave.endDate).slice(0, 10))) {
        await tx.$executeRawUnsafe(
          'INSERT INTO "employee_attendance" ("id", "schoolId", "userId", "date", "status", "units", "remarks", "source", "leaveRequestId", "recordedById", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4::date, $5, 1, $6, \'LEAVE_SYNC\', $7, $8, NOW(), NOW()) ON CONFLICT ("schoolId", "userId", "date") DO UPDATE SET "status" = EXCLUDED."status", "units" = EXCLUDED."units", "remarks" = EXCLUDED."remarks", "source" = \'LEAVE_SYNC\', "leaveRequestId" = EXCLUDED."leaveRequestId", "updatedAt" = NOW() WHERE "employee_attendance"."source" <> \'MANUAL\'',
          randomUUID(), schoolId, leave.userId, date, attStatus, `Approved ${leave.leaveType} leave`, leaveId, req.user!.id,
        );
      }

      await audit(tx, schoolId, req.user!.id, "STAFF_LEAVE_APPROVED", "EmployeeLeaveRequest", leaveId, {
        userId: leave.userId, leaveType: leave.leaveType, isPaid: leave.isPaid,
      });

      return { id: leaveId, status: "APPROVED" };
    });
    res.json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "LEAVE_NOT_FOUND") return void res.status(404).json({ success: false, error: "Leave request not found." });
    if (message === "LEAVE_NOT_PENDING") return void res.status(409).json({ success: false, error: "Only pending leave requests can be approved." });
    if (message === "SELF_APPROVAL_FORBIDDEN") return void res.status(403).json({ success: false, error: "Employees cannot approve their own leave request." });
    if (message === "INSUFFICIENT_LEAVE_BALANCE") return void res.status(422).json({ success: false, error: "Insufficient leave balance." });
    logger.error({ err: error }, "Approve staff leave failed");
    res.status(500).json({ success: false, error: "Unable to approve leave request" });
  }
});

router.post("/leaves/:id/reject", authenticate, leaveApprover, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const leaveId = String(req.params.id);
  const reason = String(req.body?.reason ?? req.body?.rejectionReason ?? "").trim();
  if (reason.length < 3 || reason.length > 500) {
    res.status(400).json({ success: false, error: "Provide a rejection reason (3–500 characters)." });
    return;
  }
  try {
    const updated = await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      const rows = await tx.$queryRawUnsafe<RawRow[]>(
        'SELECT "id", "userId", "status" FROM "employee_leave_requests" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE',
        schoolId, leaveId,
      );
      if (!rows.length) throw new Error("LEAVE_NOT_FOUND");
      if (rows[0].status !== "PENDING") throw new Error("LEAVE_NOT_PENDING");
      await tx.$executeRawUnsafe(
        'UPDATE "employee_leave_requests" SET "status" = \'REJECTED\', "approvedById" = $3, "approvedAt" = NOW(), "rejectionReason" = $4, "updatedAt" = NOW() WHERE "schoolId" = $1 AND "id" = $2',
        schoolId, leaveId, req.user!.id, reason,
      );
      await audit(tx, schoolId, req.user!.id, "STAFF_LEAVE_REJECTED", "EmployeeLeaveRequest", leaveId, {
        userId: rows[0].userId, reason,
      });
      return { id: leaveId, status: "REJECTED", rejectionReason: reason };
    });
    res.json({ success: true, data: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "LEAVE_NOT_FOUND") return void res.status(404).json({ success: false, error: "Leave request not found." });
    if (message === "LEAVE_NOT_PENDING") return void res.status(409).json({ success: false, error: "Only pending leave requests can be rejected." });
    logger.error({ err: error }, "Reject staff leave failed");
    res.status(500).json({ success: false, error: "Unable to reject leave request" });
  }
});

// ═══════════════════════════════════════════════
// Sync Employee Attendance & Leave -> Payroll Absences
// ═══════════════════════════════════════════════

export async function syncStaffAttendanceToPayroll(
  tx: TenantTx,
  schoolId: string,
  month: number,
  year: number,
  actorId: string,
): Promise<{ synced: number; paid: number; unpaid: number; skippedNonWorking: number; skippedManualOverride: number }> {
  const existingRun = await tx.$queryRawUnsafe<RawRow[]>(
    'SELECT "status" FROM "payroll_runs" WHERE "schoolId" = $1 AND "month" = $2 AND "year" = $3 LIMIT 1',
    schoolId, month, year,
  );
  if (existingRun.length && ["LOCKED", "PAID"].includes(String(existingRun[0].status))) {
    throw new Error("PAYROLL_RUN_LOCKED");
  }

  const periodStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  const [assignments, calendarRows, attRows, existingManual] = await Promise.all([
    tx.$queryRawUnsafe<RawRow[]>(
      'SELECT "userId", "calendarCode", "effectiveFrom"::text AS "effectiveFrom", "effectiveTo"::text AS "effectiveTo" FROM "salary_assignments" WHERE "schoolId" = $1 AND "status" IN (\'ACTIVE\', \'APPROVED\', \'SUPERSEDED\') AND "effectiveFrom" <= $3::date AND ("effectiveTo" IS NULL OR "effectiveTo" >= $2::date) ORDER BY "effectiveFrom"',
      schoolId, periodStart, periodEnd,
    ),
    tx.$queryRawUnsafe<RawRow[]>(
      'SELECT "calendarCode", "date"::text AS "dateKey", "dayType", "scheduledUnits" FROM "payroll_calendar_days" WHERE "schoolId" = $1 AND "date" BETWEEN $2::date AND $3::date',
      schoolId, periodStart, periodEnd,
    ),
    tx.$queryRawUnsafe<RawRow[]>(
      'SELECT "userId", "date"::text AS "dateKey", "status", "units", "leaveRequestId" FROM "employee_attendance" WHERE "schoolId" = $1 AND "date" BETWEEN $2::date AND $3::date AND "status" IN (\'ABSENT\', \'HALF_DAY\', \'PAID_LEAVE\', \'UNPAID_LEAVE\')',
      schoolId, periodStart, periodEnd,
    ),
    tx.$queryRawUnsafe<RawRow[]>(
      'SELECT "userId", "date"::text AS "dateKey" FROM "payroll_absences" WHERE "schoolId" = $1 AND "date" BETWEEN $2::date AND $3::date AND "source" = \'MANUAL\'',
      schoolId, periodStart, periodEnd,
    ),
  ]);

  const calendars = new Map(calendarRows.map((d) => [String(d.calendarCode) + ":" + String(d.dateKey).slice(0, 10), d]));
  const manualSet = new Set(existingManual.map((m) => `${m.userId}:${String(m.dateKey).slice(0, 10)}`));
  const assignmentFor = (userId: string, date: string) =>
    assignments.find((e) => String(e.userId) === userId && String(e.effectiveFrom).slice(0, 10) <= date && (!e.effectiveTo || String(e.effectiveTo).slice(0, 10) >= date));

  let synced = 0;
  let paid = 0;
  let unpaid = 0;
  let skippedNonWorking = 0;
  let skippedManualOverride = 0;

  for (const row of attRows) {
    const userId = String(row.userId);
    const date = String(row.dateKey).slice(0, 10);
    if (manualSet.has(`${userId}:${date}`)) {
      skippedManualOverride += 1;
      continue;
    }
    const assignment = assignmentFor(userId, date);
    const calendarCode = String(assignment?.calendarCode ?? "SCHOOL");
    const day = calendars.get(`${calendarCode}:${date}`);
    if (!day || String(day.dayType).toUpperCase() !== "WORKING" || Number(day.scheduledUnits) <= 0) {
      skippedNonWorking += 1;
      continue;
    }

    const isPaid = row.status === "PAID_LEAVE";
    const units = row.status === "HALF_DAY"
      ? Math.min(0.5, Number(day.scheduledUnits))
      : Math.min(Number(row.units ?? 1), Number(day.scheduledUnits));
    const source = row.leaveRequestId ? "LEAVE_REQUEST" : "ATTENDANCE";

    await tx.$executeRawUnsafe(
      'INSERT INTO "payroll_absences" ("id", "schoolId", "userId", "date", "units", "isPaid", "notes", "createdById", "source", "leaveRequestId", "createdAt") VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, NOW()) ON CONFLICT ("schoolId", "userId", "date") DO UPDATE SET "units" = EXCLUDED."units", "isPaid" = EXCLUDED."isPaid", "notes" = EXCLUDED."notes", "createdById" = EXCLUDED."createdById", "source" = EXCLUDED."source", "leaveRequestId" = EXCLUDED."leaveRequestId" WHERE "payroll_absences"."source" <> \'MANUAL\'',
      randomUUID(), schoolId, userId, date, roundMoney(units), isPaid, `Staff ${row.status}`, actorId, source, row.leaveRequestId ? String(row.leaveRequestId) : null,
    );
    synced += 1;
    if (isPaid) paid += 1;
    else unpaid += 1;
  }

  await audit(tx, schoolId, actorId, "PAYROLL_STAFF_ATTENDANCE_SYNCED", "PayrollAbsence", periodStart, {
    month, year, synced, paid, unpaid, skippedNonWorking, skippedManualOverride,
  });

  return { synced, paid, unpaid, skippedNonWorking, skippedManualOverride };
}

router.post("/sync-to-payroll", authenticate, attendanceManager, async (req: AuthRequest, res: Response) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100) {
    res.status(400).json({ success: false, error: "Provide valid month and year." });
    return;
  }

  try {
    const data = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      syncStaffAttendanceToPayroll(tx, schoolId, month, year, req.user!.id),
    );
    res.json({ success: true, data });
  } catch (error) {
    if (error instanceof Error && error.message === "PAYROLL_RUN_LOCKED") {
      res.status(409).json({ success: false, error: "Cannot modify absences for a locked or paid payroll month." });
      return;
    }
    logger.error({ err: error }, "Sync staff attendance to payroll failed");
    res.status(500).json({ success: false, error: "Unable to sync staff attendance to payroll" });
  }
});

export default router;
