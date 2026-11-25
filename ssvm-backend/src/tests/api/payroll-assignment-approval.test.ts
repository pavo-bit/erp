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
  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const date = `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
    return { date, dayType: "WORKING", scheduledUnits: 1, isPaid: true };
  });
  await request(app)
    .put("/api/v1/hr/payroll/calendar")
    .set("Authorization", `Bearer ${token}`)
    .send({ calendarCode: "SCHOOL", days });
}

describe("Payroll Salary Assignment Maker-Checker (Block B2)", () => {
  let schoolId: string;
  let hrToken: string;
  let admin1Token: string;
  let admin2Token: string;
  let teacherId: string;
  let teacherToken: string;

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
    teacherToken = teacher.token;
  });

  it("creates new assignment as PENDING_APPROVAL and prevents maker from approving their own assignment", async () => {
    const createRes = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({
        userId: teacherId,
        effectiveFrom: "2026-11-01",
        basicPay: 30000,
        calendarCode: "SCHOOL",
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.status).toBe("PENDING_APPROVAL");
    const assignmentId = createRes.body.data.id;

    // Maker cannot approve own assignment
    const selfApprove = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({});
    expect(selfApprove.status).toBe(403);

    // Unauthorized role (HR / TEACHER) cannot approve
    const hrApprove = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${hrToken}`)
      .send({});
    expect(hrApprove.status).toBe(403);

    const teacherApprove = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({});
    expect(teacherApprove.status).toBe(403);

    // Independent ERP Admin can approve
    const independentApprove = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${admin2Token}`)
      .send({});
    expect(independentApprove.status).toBe(200);
    expect(independentApprove.body.data.status).toBe("ACTIVE");
  });

  it("excludes PENDING_APPROVAL and REJECTED assignments from payroll generation", async () => {
    await seedMonthCalendar(hrToken, 2026, 11);

    const pendingRes = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        userId: teacherId,
        effectiveFrom: "2026-11-01",
        basicPay: 30000,
        calendarCode: "SCHOOL",
      });
    expect(pendingRes.status).toBe(201);

    // Payroll run must fail with 422 NO_SALARY_ASSIGNMENTS while pending
    const runWhilePending = await request(app)
      .post("/api/v1/hr/payroll/runs")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ month: 11, year: 2026 });
    expect(runWhilePending.status).toBe(422);

    // Reject with reason
    const rejectRes = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${pendingRes.body.data.id}/reject`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ reason: "Incorrect pay grade selected" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe("REJECTED");

    // Payroll run must still fail after rejection
    const runWhileRejected = await request(app)
      .post("/api/v1/hr/payroll/runs")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ month: 11, year: 2026 });
    expect(runWhileRejected.status).toBe(422);
  });

  it("keeps existing active assignment unchanged while revision is pending and supersedes on approval", async () => {
    await seedMonthCalendar(hrToken, 2026, 11);

    // Create & approve initial assignment (30,000 from 2026-11-01)
    const v1 = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ userId: teacherId, effectiveFrom: "2026-11-01", basicPay: 30000, calendarCode: "SCHOOL" });
    await request(app)
      .post(`/api/v1/hr/payroll/assignments/${v1.body.data.id}/approve`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({});

    // Submit revision (45,000 from 2026-11-16) -> remains PENDING_APPROVAL
    const v2 = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ userId: teacherId, effectiveFrom: "2026-11-16", basicPay: 45000, calendarCode: "SCHOOL" });
    expect(v2.status).toBe(201);

    // Verify v1 is still ACTIVE and open-ended while v2 is pending
    const beforeApprove = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.salaryAssignment.findUnique({ where: { id: v1.body.data.id } }),
    );
    expect(beforeApprove?.status).toBe("ACTIVE");
    expect(beforeApprove?.effectiveTo).toBeNull();

    // Approve v2 -> v1 is closed at 2026-11-15 and marked SUPERSEDED, v2 becomes ACTIVE
    const approveV2 = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${v2.body.data.id}/approve`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({});
    expect(approveV2.status).toBe(200);

    const [v1After, v2After] = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      Promise.all([
        tx.salaryAssignment.findUnique({ where: { id: v1.body.data.id } }),
        tx.salaryAssignment.findUnique({ where: { id: v2.body.data.id } }),
      ]),
    );
    expect(v1After?.status).toBe("SUPERSEDED");
    expect(v1After?.effectiveTo?.toISOString().slice(0, 10)).toBe("2026-11-15");
    expect(v2After?.status).toBe("ACTIVE");
    expect(v2After?.version).toBe(2);
    expect(v2After?.previousAssignmentId).toBe(v1.body.data.id);

    // Generate payroll for Nov 2026 -> 15 days at 30k (15,000) + 15 days at 45k (22,500) = 37,500
    const runRes = await request(app)
      .post("/api/v1/hr/payroll/runs")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ month: 11, year: 2026 });
    expect(runRes.status).toBe(201);
    expect(Number(runRes.body.data.totalGross)).toBe(37500);
  });

  it("prevents concurrent overlapping salary revisions on the same effective date", async () => {
    const [r1, r2] = await Promise.all([
      request(app)
        .post("/api/v1/hr/payroll/assignments")
        .set("Authorization", `Bearer ${hrToken}`)
        .send({ userId: teacherId, effectiveFrom: "2026-11-01", basicPay: 30000, calendarCode: "SCHOOL" }),
      request(app)
        .post("/api/v1/hr/payroll/assignments")
        .set("Authorization", `Bearer ${hrToken}`)
        .send({ userId: teacherId, effectiveFrom: "2026-11-01", basicPay: 32000, calendarCode: "SCHOOL" }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });
});
