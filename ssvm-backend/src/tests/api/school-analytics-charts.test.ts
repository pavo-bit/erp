/**
 * School dashboard chart API verification.
 *
 * Verifies academic-session enrolment counts, confirmed payment/refund
 * aggregation, and strict school tenant isolation.
 */
import "../db/env-setup";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";

interface SessionEnrollmentChartRow {
  session: string;
  studentCount: number;
}

interface PaymentActivityChartRow {
  month: string;
  received: number;
  refunded: number;
  net: number;
  receivedTransactions: number;
  refundedTransactions: number;
}

describe("School dashboard charts API", { timeout: 30000 }, () => {
  const app = createTestApp();
  const db = getTestPrisma();

  let schoolAId: string;
  let schoolBId: string;
  let schoolAdminAToken: string;
  let schoolAdminBToken: string;
  let superAdminToken: string;
  let sessionAOldName: string;
  let sessionACurrentName: string;

  beforeAll(async () => {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const [schoolA, schoolB] = await Promise.all([
      db.school.create({
        data: {
          code: `CHARTA_${suffix}`,
          name: `Charts School A ${suffix}`,
          email: `charts_a_${suffix}@test.com`,
          phone: "1111111111",
          status: "ACTIVE",
        },
      }),
      db.school.create({
        data: {
          code: `CHARTB_${suffix}`,
          name: `Charts School B ${suffix}`,
          email: `charts_b_${suffix}@test.com`,
          phone: "2222222222",
          status: "ACTIVE",
        },
      }),
    ]);
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const [adminA, adminB, superAdmin] = await Promise.all([
      createTestUser(Role.ERP_ADMIN, schoolAId),
      createTestUser(Role.ERP_ADMIN, schoolBId),
      createTestUser(Role.SUPER_ADMIN),
    ]);
    schoolAdminAToken = adminA.token;
    schoolAdminBToken = adminB.token;
    superAdminToken = superAdmin.token;

    const now = new Date();
    sessionAOldName = `2024-2025-${suffix}`;
    sessionACurrentName = `2025-2026-${suffix}`;
    const [sessionAOld, sessionACurrent, sessionB] = await Promise.all([
      db.academicSession.create({
        data: {
          schoolId: schoolAId,
          name: sessionAOldName,
          startDate: new Date("2024-04-01T00:00:00.000Z"),
          endDate: new Date("2025-03-31T23:59:59.999Z"),
          isCurrent: false,
        },
      }),
      db.academicSession.create({
        data: {
          schoolId: schoolAId,
          name: sessionACurrentName,
          startDate: new Date("2025-04-01T00:00:00.000Z"),
          endDate: new Date("2026-03-31T23:59:59.999Z"),
          isCurrent: true,
        },
      }),
      db.academicSession.create({
        data: {
          schoolId: schoolBId,
          name: `2025-2026-${suffix}`,
          startDate: new Date("2025-04-01T00:00:00.000Z"),
          endDate: new Date("2026-03-31T23:59:59.999Z"),
          isCurrent: true,
        },
      }),
    ]);

    const [classAOld, classACurrent, classB] = await Promise.all([
      db.class.create({ data: { schoolId: schoolAId, sessionId: sessionAOld.id, name: "10", sortOrder: 10 } }),
      db.class.create({ data: { schoolId: schoolAId, sessionId: sessionACurrent.id, name: "11", sortOrder: 11 } }),
      db.class.create({ data: { schoolId: schoolBId, sessionId: sessionB.id, name: "10", sortOrder: 10 } }),
    ]);

    const [studentA1, studentA2, studentB1] = await Promise.all([
      db.student.create({ data: { schoolId: schoolAId, rollNo: `A1-${suffix}`, name: "School A Student 1" } }),
      db.student.create({ data: { schoolId: schoolAId, rollNo: `A2-${suffix}`, name: "School A Student 2" } }),
      db.student.create({ data: { schoolId: schoolBId, rollNo: `B1-${suffix}`, name: "School B Student 1" } }),
    ]);

    await db.studentEnrollment.createMany({
      data: [
        { schoolId: schoolAId, studentId: studentA1.id, sessionId: sessionAOld.id, classId: classAOld.id, status: "COMPLETED" },
        { schoolId: schoolAId, studentId: studentA2.id, sessionId: sessionAOld.id, classId: classAOld.id, status: "COMPLETED" },
        { schoolId: schoolAId, studentId: studentA1.id, sessionId: sessionACurrent.id, classId: classACurrent.id, status: "ACTIVE" },
        { schoolId: schoolBId, studentId: studentB1.id, sessionId: sessionB.id, classId: classB.id, status: "ACTIVE" },
      ],
    });

    const [invoiceA, invoiceB] = await Promise.all([
      db.invoice.create({
        data: { schoolId: schoolAId, studentId: studentA1.id, amount: 2000, amountPaid: 2000, remainingAmount: 0, status: "PAID", dueDate: now },
      }),
      db.invoice.create({
        data: { schoolId: schoolBId, studentId: studentB1.id, amount: 3000, amountPaid: 3000, remainingAmount: 0, status: "PAID", dueDate: now },
      }),
    ]);

    await db.schoolSettings.createMany({
      data: [
        { schoolId: schoolAId, timezone: "Asia/Kolkata", currency: "INR" },
        { schoolId: schoolBId, timezone: "Asia/Kolkata", currency: "INR" },
      ],
    });

    await db.paymentTransaction.createMany({
      data: [
        {
          schoolId: schoolAId,
          invoiceId: invoiceA.id,
          amountPaid: 1500,
          gateway: "CASH",
          transactionId: `CHART-A-RECEIPT-${suffix}`,
          status: "SUCCESS",
          paidAt: now,
        },
        {
          schoolId: schoolAId,
          invoiceId: invoiceA.id,
          amountPaid: 200,
          gateway: "CASH",
          transactionId: `CHART-A-REFUND-${suffix}`,
          status: "REFUNDED",
          paidAt: now,
        },
        {
          schoolId: schoolAId,
          invoiceId: invoiceA.id,
          amountPaid: 999,
          gateway: "SCHOLARSHIP",
          transactionId: `CHART-A-SCHOLARSHIP-${suffix}`,
          status: "SUCCESS",
          paidAt: now,
        },
        {
          schoolId: schoolBId,
          invoiceId: invoiceB.id,
          amountPaid: 3000,
          gateway: "CASH",
          transactionId: `CHART-B-RECEIPT-${suffix}`,
          status: "SUCCESS",
          paidAt: now,
        },
      ],
    });
  });

  it("rejects anonymous access and forbids platform identities", async () => {
    const anonymous = await request(app).get("/api/v1/analytics/school/charts");
    expect(anonymous.status).toBe(401);

    const platform = await request(app)
      .get("/api/v1/analytics/school/charts")
      .set("Authorization", `Bearer ${superAdminToken}`);
    expect(platform.status).toBe(403);
    expect(platform.body.code).toBe("FORBIDDEN_PLATFORM_ROLE");
  });

  it("returns academic-session enrolments and confirmed payment/refund activity for School A only", async () => {
    const response = await request(app)
      .get("/api/v1/analytics/school/charts")
      .set("Authorization", `Bearer ${schoolAdminAToken}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.currency).toBe("INR");
    expect(response.body.data.timeZone).toBe("Asia/Kolkata");

    const sessions = response.body.data.studentEnrollmentsBySession as SessionEnrollmentChartRow[];
    expect(sessions).toHaveLength(2);
    expect(sessions.find((item) => item.session === sessionAOldName)?.studentCount).toBe(2);
    expect(sessions.find((item) => item.session === sessionACurrentName)?.studentCount).toBe(1);

    const currentMonth = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(new Date());
    const monthKey = `${currentMonth.find((part) => part.type === "year")?.value}-${currentMonth.find((part) => part.type === "month")?.value}`;
    const activity = (response.body.data.paymentActivityByMonth as PaymentActivityChartRow[]).find((item) => item.month === monthKey);

    expect(response.body.data.paymentActivityByMonth).toHaveLength(12);
    expect(activity).toBeDefined();
    expect(activity!.received).toBe(1500);
    expect(activity!.refunded).toBe(200);
    expect(activity!.net).toBe(1300);
    expect(activity!.receivedTransactions).toBe(1);
    expect(activity!.refundedTransactions).toBe(1);
  });

  it("does not expose School A sessions or payments to School B", async () => {
    const response = await request(app)
      .get("/api/v1/analytics/school/charts")
      .set("Authorization", `Bearer ${schoolAdminBToken}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.studentEnrollmentsBySession).toHaveLength(1);
    expect(response.body.data.studentEnrollmentsBySession[0].studentCount).toBe(1);

    const currentMonth = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(new Date());
    const monthKey = `${currentMonth.find((part) => part.type === "year")?.value}-${currentMonth.find((part) => part.type === "month")?.value}`;
    const activity = (response.body.data.paymentActivityByMonth as PaymentActivityChartRow[]).find((item) => item.month === monthKey);

    expect(activity).toBeDefined();
    expect(activity!.received).toBe(3000);
    expect(activity!.refunded).toBe(0);
    expect(activity!.net).toBe(3000);
  });
});
