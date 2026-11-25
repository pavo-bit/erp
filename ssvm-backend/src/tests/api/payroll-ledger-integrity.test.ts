import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";
import { sumDecimals, toDecimal } from "../../lib/money";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Payroll Ledger Double-Entry Integrity (Block B4)", () => {
  let schoolId: string;
  let hrToken: string;
  let adminToken: string;
  let teacherId: string;

  beforeEach(async () => {
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;
    const hr = await createTestUser(Role.HR, schoolId);
    const admin = await createTestUser(Role.ERP_ADMIN, schoolId);
    const teacher = await createTestUser(Role.TEACHER, schoolId);
    hrToken = hr.token;
    adminToken = admin.token;
    teacherId = teacher.user.id;

    await request(app)
      .post("/api/v1/hr/payroll/governance/designate-approver")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ userId: hr.user.id });

    // Seed calendar
    const days = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, "0")}`,
      dayType: "WORKING",
      scheduledUnits: 1,
      isPaid: true,
    }));
    await request(app).put("/api/v1/hr/payroll/calendar").set("Authorization", `Bearer ${hrToken}`).send({ calendarCode: "SCHOOL", days });

    // Enable PF & Ledger mapping
    await request(app).put("/api/v1/hr/payroll/statutory-settings/PF").set("Authorization", `Bearer ${adminToken}`).send({
      enabled: true,
      config: { employeeRatePercent: 12, employerRatePercent: 12, wageCeiling: 25000 },
    });
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await tx.ledgerAccount.createMany({
        data: [
          { schoolId, code: "5010-SAL", name: "Salary Expense", category: "EXPENSE", type: "EXPENSE", isActive: true },
          { schoolId, code: "1010-BANK", name: "Operating Bank", category: "ASSET", type: "BANK", isActive: true },
          { schoolId, code: "2210-DED", name: "Employee Deductions Payable", category: "LIABILITY", type: "PAYABLE", isActive: true },
          { schoolId, code: "5020-ERPF", name: "Employer PF Expense", category: "EXPENSE", type: "EXPENSE", isActive: true },
          { schoolId, code: "2220-ERPF", name: "Employer PF Payable", category: "LIABILITY", type: "PAYABLE", isActive: true },
        ],
      });
    });
    await request(app).put("/api/v1/hr/payroll/statutory-settings/LEDGER").set("Authorization", `Bearer ${adminToken}`).send({
      enabled: true,
      config: {
        salaryExpenseCode: "5010-SAL",
        bankAccountCode: "1010-BANK",
        cashAccountCode: "1020-CASH",
        employeeDeductionsPayableCode: "2210-DED",
        employerContributionExpenseCode: "5020-ERPF",
        employerContributionsPayableCode: "2220-ERPF",
      },
    });

    // Create & approve assignment with PF covered (basicPay = 20,000 -> PF emp = 2,400, ER = 2,400, net = 17,600)
    const assign = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        userId: teacherId,
        effectiveFrom: "2026-11-01",
        basicPay: 20000,
        calendarCode: "SCHOOL",
        statutoryProfile: { pfCovered: true },
      });
    await request(app).post(`/api/v1/hr/payroll/assignments/${assign.body.data.id}/approve`).set("Authorization", `Bearer ${adminToken}`).send({});
  });

  it("posts balanced debit/credit entries for gross, net, employee deductions, and employer contributions, and rejects duplicate payment", async () => {
    const draft = await request(app).post("/api/v1/hr/payroll/runs").set("Authorization", `Bearer ${hrToken}`).send({ month: 11, year: 2026 });
    expect(draft.status).toBe(201);
    const runId = draft.body.data.id;

    await request(app).post(`/api/v1/hr/payroll/runs/${runId}/approve`).set("Authorization", `Bearer ${adminToken}`).send({});
    await request(app).post(`/api/v1/hr/payroll/runs/${runId}/lock`).set("Authorization", `Bearer ${adminToken}`).send({});

    const payRes = await request(app)
      .post(`/api/v1/hr/payroll/runs/${runId}/pay`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ paymentMode: "BANK", paymentReference: "NEFT-2026-9988" });
    expect(payRes.status).toBe(200);
    const ledgerTxnId = payRes.body.data.ledgerTransactionId;

    // Duplicate payment attempt must be rejected with 409 without creating a second ledger transaction
    const dupPayRes = await request(app)
      .post(`/api/v1/hr/payroll/runs/${runId}/pay`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ paymentMode: "BANK", paymentReference: "NEFT-2026-9989" });
    expect(dupPayRes.status).toBe(409);

    const txns = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.ledgerTransaction.findMany({
        where: { schoolId, referenceId: runId },
        include: { LedgerEntry: { include: { LedgerAccount: true } } },
      }),
    );
    expect(txns).toHaveLength(1);
    expect(txns[0].id).toBe(ledgerTxnId);

    const totalDebits = sumDecimals(...txns[0].LedgerEntry.map((e) => e.debitAmount));
    const totalCredits = sumDecimals(...txns[0].LedgerEntry.map((e) => e.creditAmount));
    expect(totalDebits.eq(totalCredits)).toBe(true);
    // Gross 20,000 + Employer PF 2,400 = 22,400
    expect(totalDebits.toFixed(2)).toBe("22400.00");

    const byCode = new Map(txns[0].LedgerEntry.map((e) => [e.LedgerAccount.code, e]));
    expect(toDecimal(byCode.get("5010-SAL")!.debitAmount).toFixed(2)).toBe("20000.00");
    expect(toDecimal(byCode.get("1010-BANK")!.creditAmount).toFixed(2)).toBe("17600.00");
    expect(toDecimal(byCode.get("2210-DED")!.creditAmount).toFixed(2)).toBe("2400.00");
    expect(toDecimal(byCode.get("5020-ERPF")!.debitAmount).toFixed(2)).toBe("2400.00");
    expect(toDecimal(byCode.get("2220-ERPF")!.creditAmount).toFixed(2)).toBe("2400.00");
  });
});
