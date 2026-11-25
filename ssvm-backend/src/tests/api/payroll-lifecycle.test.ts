import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";

const app = createTestApp();
const prisma = getTestPrisma();

async function seedMonthCalendar(token: string, year: number, month: number) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => ({
    date: `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`,
    dayType: "WORKING",
    scheduledUnits: 1,
    isPaid: true,
  }));
  await request(app).put("/api/v1/hr/payroll/calendar").set("Authorization", `Bearer ${token}`).send({ calendarCode: "SCHOOL", days });
}

describe("Payroll Run Lifecycle & Maker-Checker (Block B4)", () => {
  let schoolId: string;
  let hrToken: string;
  let admin1Token: string;
  let admin2Token: string;
  let teacherId: string;

  beforeEach(async () => {
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;
    const hr = await createTestUser(Role.HR, schoolId);
    const admin1 = await createTestUser(Role.ERP_ADMIN, schoolId);
    const admin2 = await createTestUser(Role.ERP_ADMIN, schoolId);
    const teacher = await createTestUser(Role.TEACHER, schoolId);
    hrToken = hr.token;
    admin1Token = admin1.token;
    admin2Token = admin2.token;
    teacherId = teacher.user.id;

    await seedMonthCalendar(hrToken, 2026, 11);
    const assign = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ userId: teacherId, effectiveFrom: "2026-11-01", basicPay: 30000, calendarCode: "SCHOOL" });
    await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assign.body.data.id}/approve`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({});
  });

  it("enforces DRAFT -> APPROVED -> LOCKED -> PAID and rejects invalid transitions", async () => {
    // Maker (admin1) creates draft
    const draftRes = await request(app)
      .post("/api/v1/hr/payroll/runs")
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ month: 11, year: 2026 });
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.data.status).toBe("DRAFT");
    const runId = draftRes.body.data.id;

    // Cannot lock or pay while DRAFT
    const lockDraft = await request(app).post(`/api/v1/hr/payroll/runs/${runId}/lock`).set("Authorization", `Bearer ${admin2Token}`).send({});
    expect(lockDraft.status).toBe(409);
    const payDraft = await request(app).post(`/api/v1/hr/payroll/runs/${runId}/pay`).set("Authorization", `Bearer ${admin2Token}`).send({ paymentMode: "BANK", paymentReference: "UTR-123456" });
    expect(payDraft.status).toBe(409);

    // Maker cannot approve own draft
    const selfApprove = await request(app).post(`/api/v1/hr/payroll/runs/${runId}/approve`).set("Authorization", `Bearer ${admin1Token}`).send({});
    expect(selfApprove.status).toBe(403);

    // Independent ERP Admin approves
    const approveRes = await request(app).post(`/api/v1/hr/payroll/runs/${runId}/approve`).set("Authorization", `Bearer ${admin2Token}`).send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("APPROVED");

    // Cannot delete approved run
    const deleteApproved = await request(app).delete(`/api/v1/hr/payroll/runs/${runId}`).set("Authorization", `Bearer ${admin2Token}`);
    expect(deleteApproved.status).toBe(409);

    // Cannot pay before lock
    const payUnlocked = await request(app).post(`/api/v1/hr/payroll/runs/${runId}/pay`).set("Authorization", `Bearer ${admin2Token}`).send({ paymentMode: "BANK", paymentReference: "UTR-123456" });
    expect(payUnlocked.status).toBe(409);

    // Lock approved run
    const lockRes = await request(app).post(`/api/v1/hr/payroll/runs/${runId}/lock`).set("Authorization", `Bearer ${admin2Token}`).send({});
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.data.status).toBe("LOCKED");

    // Cannot approve or delete locked run
    const approveLocked = await request(app).post(`/api/v1/hr/payroll/runs/${runId}/approve`).set("Authorization", `Bearer ${admin2Token}`).send({});
    expect(approveLocked.status).toBe(409);

    // Setup ledger accounts & mapping so payment succeeds
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await tx.ledgerAccount.createMany({
        data: [
          { schoolId, code: "5010-SAL", name: "Salary Expense", category: "EXPENSE", type: "EXPENSE", isActive: true },
          { schoolId, code: "1010-BANK", name: "School Bank", category: "ASSET", type: "BANK", isActive: true },
        ],
      });
    });
    await request(app)
      .put("/api/v1/hr/payroll/statutory-settings/LEDGER")
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({
        enabled: true,
        config: { salaryExpenseCode: "5010-SAL", bankAccountCode: "1010-BANK", cashAccountCode: "1020-CASH" },
      });

    // Pay locked run
    const payRes = await request(app)
      .post(`/api/v1/hr/payroll/runs/${runId}/pay`)
      .set("Authorization", `Bearer ${admin2Token}`)
      .send({ paymentMode: "BANK", paymentReference: "UTR-2026-001" });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.status).toBe("PAID");
    expect(payRes.body.data.ledgerTransactionId).toBeTruthy();
  });
});
