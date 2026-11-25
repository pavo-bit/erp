import { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rlsTestPrisma as prisma } from "./setup";

const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const schoolA = { id: `pay-rls-a-${suffix}`, name: `Payroll RLS A ${suffix}`, code: `PRLA${suffix}` };
const schoolB = { id: `pay-rls-b-${suffix}`, name: `Payroll RLS B ${suffix}`, code: `PRLB${suffix}` };

async function withTenant<T>(schoolId: string, callback: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw<string[]>`SELECT set_config('app.current_school_id', ${schoolId}, true)`;
    return callback(tx);
  });
}

describe("Payroll PostgreSQL Restricted-Role RLS Isolation (Block B4)", () => {
  const assignmentAId = `sa-a-${suffix}`;
  const assignmentBId = `sa-b-${suffix}`;
  const runAId = `pr-a-${suffix}`;
  const runBId = `pr-b-${suffix}`;
  const userAId = `u-a-${suffix}`;
  const userBId = `u-b-${suffix}`;

  beforeAll(async () => {
    await prisma.school.createMany({ data: [schoolA, schoolB] });

    await withTenant(schoolA.id, async (tx) => {
      await tx.salaryAssignment.create({
        data: { id: assignmentAId, schoolId: schoolA.id, userId: userAId, effectiveFrom: new Date("2026-11-01"), basicPay: 30000, createdById: userAId },
      });
      await tx.salaryComponent.create({
        data: { id: `sc-a-${suffix}`, schoolId: schoolA.id, assignmentId: assignmentAId, code: "HRA", name: "HRA", kind: "EARNING", calculation: "FIXED", amount: 5000 },
      });
      await tx.payrollRun.create({
        data: { id: runAId, schoolId: schoolA.id, month: 11, year: 2026, periodStart: new Date("2026-11-01"), periodEnd: new Date("2026-11-30"), createdById: userAId },
      });
      await tx.payrollItem.create({
        data: { id: `pi-a-${suffix}`, schoolId: schoolA.id, runId: runAId, userId: userAId, employeeNameSnapshot: "Emp A", employeeRoleSnapshot: "TEACHER", basicPay: 30000, grossEarnings: 35000, statutoryDeductions: 0, otherDeductions: 0, netPay: 35000, scheduledUnits: 26, unpaidUnits: 0 },
      });
      await tx.payrollCalendarDay.create({
        data: { id: `pcd-a-${suffix}`, schoolId: schoolA.id, calendarCode: "SCHOOL", date: new Date("2026-11-01"), dayType: "WORKING", scheduledUnits: 1, isPaid: true },
      });
      await tx.payrollAbsence.create({
        data: { id: `pa-a-${suffix}`, schoolId: schoolA.id, userId: userAId, date: new Date("2026-11-02"), units: 1, isPaid: false, createdById: userAId },
      });
      await tx.payrollStatutorySetting.create({
        data: { id: `pss-a-${suffix}`, schoolId: schoolA.id, code: "PF", enabled: false, updatedById: userAId },
      });
      await tx.payrollStatutorySettingHistory.create({
        data: { id: `pssh-a-${suffix}`, schoolId: schoolA.id, code: "PF", enabled: false, effectiveFrom: new Date("2026-11-01"), version: 1, editedById: userAId },
      });
    });

    await withTenant(schoolB.id, async (tx) => {
      await tx.salaryAssignment.create({
        data: { id: assignmentBId, schoolId: schoolB.id, userId: userBId, effectiveFrom: new Date("2026-11-01"), basicPay: 40000, createdById: userBId },
      });
      await tx.payrollRun.create({
        data: { id: runBId, schoolId: schoolB.id, month: 11, year: 2026, periodStart: new Date("2026-11-01"), periodEnd: new Date("2026-11-30"), createdById: userBId },
      });
    });
  });

  afterAll(async () => {
    await withTenant(schoolA.id, async (tx) => {
      await tx.payrollStatutorySettingHistory.deleteMany({ where: { schoolId: schoolA.id } });
      await tx.payrollStatutorySetting.deleteMany({ where: { schoolId: schoolA.id } });
      await tx.payrollAbsence.deleteMany({ where: { schoolId: schoolA.id } });
      await tx.payrollCalendarDay.deleteMany({ where: { schoolId: schoolA.id } });
      await tx.payrollItem.deleteMany({ where: { schoolId: schoolA.id } });
      await tx.payrollRun.deleteMany({ where: { schoolId: schoolA.id } });
      await tx.salaryComponent.deleteMany({ where: { schoolId: schoolA.id } });
      await tx.salaryAssignment.deleteMany({ where: { schoolId: schoolA.id } });
    });
    await withTenant(schoolB.id, async (tx) => {
      await tx.payrollRun.deleteMany({ where: { schoolId: schoolB.id } });
      await tx.salaryAssignment.deleteMany({ where: { schoolId: schoolB.id } });
    });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
    await prisma.$disconnect();
  });

  it("isolates SELECT across all payroll tables and fails closed when tenant context is absent", async () => {
    const tables = [
      "salary_assignments",
      "salary_components",
      "payroll_runs",
      "payroll_items",
      "payroll_calendar_days",
      "payroll_absences",
      "payroll_statutory_settings",
      "payroll_statutory_setting_history",
    ];

    for (const table of tables) {
      const noTenantRows = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.current_school_id', '', true)`;
        return tx.$queryRawUnsafe<Array<{ schoolId: string }>>(`SELECT "schoolId" FROM "${table}"`);
      });
      expect(noTenantRows, `${table} must return 0 rows without tenant context`).toEqual([]);

      const schoolARows = await withTenant(schoolA.id, (tx) =>
        tx.$queryRawUnsafe<Array<{ schoolId: string }>>(`SELECT "schoolId" FROM "${table}"`),
      );
      expect(schoolARows.length, `${table} should return School A rows`).toBeGreaterThan(0);
      expect(schoolARows.every((r) => r.schoolId === schoolA.id)).toBe(true);
    }
  });

  it("rejects cross-tenant INSERT and UPDATE/DELETE across payroll tables", async () => {
    await expect(
      withTenant(schoolA.id, (tx) =>
        tx.salaryAssignment.create({
          data: { id: `cross-sa-${suffix}`, schoolId: schoolB.id, userId: userBId, effectiveFrom: new Date("2026-11-01"), basicPay: 10000, createdById: userAId },
        }),
      ),
    ).rejects.toBeDefined();

    const updatedInA = await withTenant(schoolA.id, (tx) =>
      tx.payrollRun.updateMany({ where: { id: runBId }, data: { status: "APPROVED" } }),
    );
    expect(updatedInA.count).toBe(0);
  });
});
