import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Payroll PDF Payslips & Bank-Transfer Export (Block B6)", () => {
  let schoolId: string;
  let hrToken: string;
  let adminToken: string;
  let accountantToken: string;
  let empAToken: string;
  let empAId: string;
  let empBToken: string;
  let runId: string;
  let empAPayslipId: string;

  beforeEach(async () => {
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;

    const hr = await createTestUser(Role.HR, schoolId);
    const admin = await createTestUser(Role.ERP_ADMIN, schoolId);
    const accountant = await createTestUser(Role.ACCOUNTANT, schoolId);
    const empA = await createTestUser(Role.TEACHER, schoolId);
    const empB = await createTestUser(Role.LIBRARIAN, schoolId);

    hrToken = hr.token;
    adminToken = admin.token;
    accountantToken = accountant.token;
    empAToken = empA.token;
    empAId = empA.user.id;
    empBToken = empB.token;

    await request(app)
      .post("/api/v1/hr/payroll/governance/designate-approver")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ userId: accountant.user.id });

    const days = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, "0")}`,
      dayType: "WORKING",
      scheduledUnits: 1,
      isPaid: true,
    }));
    await request(app).put("/api/v1/hr/payroll/calendar").set("Authorization", `Bearer ${hrToken}`).send({ calendarCode: "SCHOOL", days });

    const a1 = await request(app).post("/api/v1/hr/payroll/assignments").set("Authorization", `Bearer ${hrToken}`).send({
      userId: empAId,
      effectiveFrom: "2026-11-01",
      basicPay: 30000,
      calendarCode: "SCHOOL",
      components: [{ code: "HRA", name: "House Rent Allowance", kind: "EARNING", calculation: "FIXED", amount: 5000 }],
    });
    await request(app).post(`/api/v1/hr/payroll/assignments/${a1.body.data.id}/approve`).set("Authorization", `Bearer ${adminToken}`).send({});

    const runRes = await request(app).post("/api/v1/hr/payroll/runs").set("Authorization", `Bearer ${hrToken}`).send({ month: 11, year: 2026 });
    runId = runRes.body.data.id;
    await request(app).post(`/api/v1/hr/payroll/runs/${runId}/approve`).set("Authorization", `Bearer ${adminToken}`).send({});
    await request(app).post(`/api/v1/hr/payroll/runs/${runId}/lock`).set("Authorization", `Bearer ${adminToken}`).send({});

    const items = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.payrollItem.findMany({ where: { schoolId, runId } }),
    );
    empAPayslipId = items[0].id;
  });

  it("downloads actual PDF payslip for owner and blocks other employees", async () => {
    const res = await request(app)
      .get(`/api/v1/hr/payroll/payslips/${empAPayslipId}/pdf`)
      .set("Authorization", `Bearer ${empAToken}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.body.toString("utf8", 0, 5)).toBe("%PDF-");

    // Employee B cannot download Employee A's PDF
    const otherRes = await request(app)
      .get(`/api/v1/hr/payroll/payslips/${empAPayslipId}/pdf`)
      .set("Authorization", `Bearer ${empBToken}`);
    expect(otherRes.status).toBe(404);
  });

  it("masks bank details in normal views, enforces finance-only bank export, prevents formula injection, and does not auto-mark PAID", async () => {
    // Bank export must fail 422 before bank details are configured
    const missingBankRes = await request(app)
      .get(`/api/v1/hr/payroll/runs/${runId}/bank-export`)
      .set("Authorization", `Bearer ${accountantToken}`);
    expect(missingBankRes.status).toBe(422);

    // Save bank details (with potential formula-injection prefix in beneficiaryName to test CSV escaping)
    const saveBank = await request(app)
      .put(`/api/v1/hr/payroll/bank-details/${empAId}`)
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        beneficiaryName: "=CMD|'/C calc'!A0",
        bankName: "State Bank of India",
        accountNumber: "123456789012",
        ifscCode: "SBIN0001234",
        accountType: "SAVINGS",
      });
    expect(saveBank.status).toBe(200);
    expect(saveBank.body.data.accountNumberMasked).toBe("******9012");
    expect(saveBank.body.data.status).toBe("PENDING_APPROVAL");

    // Normal view masks account number and never exposes ciphertext
    const listBank = await request(app).get("/api/v1/hr/payroll/bank-details").set("Authorization", `Bearer ${hrToken}`);
    expect(listBank.status).toBe(200);
    expect(listBank.body.data[0].accountNumberMasked).toBe("******9012");
    expect(listBank.body.data[0].accountNumber).toBeUndefined();
    expect(listBank.body.data[0].accountNumberEncrypted).toBeUndefined();

    // Unapproved bank details cannot be exported
    const unapprovedExport = await request(app)
      .get(`/api/v1/hr/payroll/runs/${runId}/bank-export`)
      .set("Authorization", `Bearer ${accountantToken}`);
    expect(unapprovedExport.status).toBe(422);

    // Maker cannot approve own bank submission; admin approves
    const selfBankApprove = await request(app)
      .post(`/api/v1/hr/payroll/bank-details/${empAId}/approve`)
      .set("Authorization", `Bearer ${hrToken}`)
      .send({});
    expect(selfBankApprove.status).toBe(403);

    const adminBankApprove = await request(app)
      .post(`/api/v1/hr/payroll/bank-details/${empAId}/approve`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({});
    expect(adminBankApprove.status).toBe(200);
    expect(adminBankApprove.body.data.status).toBe("APPROVED");

    const dbBankRow = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.employeeBankAccount.findUnique({ where: { schoolId_userId: { schoolId, userId: empAId } } }),
    );
    expect(dbBankRow?.accountNumberEncrypted).toBeTruthy();
    expect(dbBankRow?.accountNumberEncrypted).not.toContain("123456789012");
    expect(dbBankRow?.accountLast4).toBe("9012");

    // HR (non-finance) cannot export bank transfer file
    const hrExport = await request(app).get(`/api/v1/hr/payroll/runs/${runId}/bank-export`).set("Authorization", `Bearer ${hrToken}`);
    expect(hrExport.status).toBe(403);

    // Accountant can export bank transfer file
    const exportRes = await request(app)
      .get(`/api/v1/hr/payroll/runs/${runId}/bank-export`)
      .set("Authorization", `Bearer ${accountantToken}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.text).toContain("Beneficiary Name");
    expect(exportRes.text).toContain("'=CMD|'/C calc'!A0");
    expect(exportRes.text).toContain("123456789012");
    expect(exportRes.text).toContain("SBIN0001234");
    expect(exportRes.text).toContain("35000.00");

    // Downloading bank export MUST NOT automatically change run status to PAID
    const runAfter = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.payrollRun.findUnique({ where: { id: runId } }),
    );
    expect(runAfter?.status).toBe("LOCKED");
  });
});
