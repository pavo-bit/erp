import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Non-Teaching Staff Attendance, Leave & Payroll Integration (Block B7)", () => {
  let schoolId: string;
  let hrToken: string;
  let adminToken: string;
  let librarianId: string;
  let librarianToken: string;

  beforeEach(async () => {
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;
    const hr = await createTestUser(Role.HR, schoolId);
    const admin = await createTestUser(Role.ERP_ADMIN, schoolId);
    const librarian = await createTestUser(Role.LIBRARIAN, schoolId);
    hrToken = hr.token;
    adminToken = admin.token;
    librarianId = librarian.user.id;
    librarianToken = librarian.token;

    await request(app)
      .post("/api/v1/hr/payroll/governance/designate-approver")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ userId: hr.user.id });

    // 30 working days of 1 unit each for Nov 2026
    const days = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, "0")}`,
      dayType: "WORKING",
      scheduledUnits: 1,
      isPaid: true,
    }));
    await request(app).put("/api/v1/hr/payroll/calendar").set("Authorization", `Bearer ${hrToken}`).send({ calendarCode: "SCHOOL", days });

    const assign = await request(app).post("/api/v1/hr/payroll/assignments").set("Authorization", `Bearer ${hrToken}`).send({
      userId: librarianId,
      effectiveFrom: "2026-11-01",
      basicPay: 30000,
      calendarCode: "SCHOOL",
    });
    await request(app).post(`/api/v1/hr/payroll/assignments/${assign.body.data.id}/approve`).set("Authorization", `Bearer ${adminToken}`).send({});
  });

  it("handles leave balances, paid vs unpaid leave, half-day, manual override protection, and locked-run immutability", async () => {
    // 1. Allocate 5 CASUAL paid leaves to Librarian
    const balRes = await request(app)
      .put("/api/v1/hr/staff-attendance/leave-balances")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ userId: librarianId, year: 2026, leaveType: "CASUAL", allocated: 5 });
    expect(balRes.status).toBe(200);

    // 2. Librarian applies for 2-day paid CASUAL leave (Nov 2-3)
    const paidLeave = await request(app)
      .post("/api/v1/hr/staff-attendance/leaves")
      .set("Authorization", `Bearer ${librarianToken}`)
      .send({ leaveType: "CASUAL", isPaid: true, startDate: "2026-11-02", endDate: "2026-11-03", reason: "Family event" });
    expect(paidLeave.status).toBe(201);

    // Self-approval forbidden; HR approves
    const selfApprove = await request(app)
      .post(`/api/v1/hr/staff-attendance/leaves/${paidLeave.body.data.id}/approve`)
      .set("Authorization", `Bearer ${librarianToken}`)
      .send({});
    expect(selfApprove.status).toBe(403);

    const hrApprove = await request(app)
      .post(`/api/v1/hr/staff-attendance/leaves/${paidLeave.body.data.id}/approve`)
      .set("Authorization", `Bearer ${hrToken}`)
      .send({});
    expect(hrApprove.status).toBe(200);

    // Verify leave balance deducted (5 - 2 = 3 remaining)
    const balCheck = await request(app)
      .get(`/api/v1/hr/staff-attendance/leave-balances?userId=${librarianId}&year=2026`)
      .set("Authorization", `Bearer ${hrToken}`);
    expect(Number(balCheck.body.data[0].remaining)).toBe(3);

    // 3. Record 1 ABSENT (Nov 5 = 1 unpaid unit) and 1 HALF_DAY (Nov 6 = 0.5 unpaid unit)
    await request(app).post("/api/v1/hr/staff-attendance/attendance").set("Authorization", `Bearer ${hrToken}`).send({
      userId: librarianId, date: "2026-11-05", status: "ABSENT",
    });
    await request(app).post("/api/v1/hr/staff-attendance/attendance").set("Authorization", `Bearer ${hrToken}`).send({
      userId: librarianId, date: "2026-11-06", status: "HALF_DAY",
    });

    // 4. Manual payroll absence override on Nov 5 (paid correction) must NOT be overwritten by sync
    await request(app).post("/api/v1/hr/payroll/absences").set("Authorization", `Bearer ${hrToken}`).send({
      userId: librarianId, date: "2026-11-05", units: 1, isPaid: true, notes: "Manual HR waiver",
    });

    // 5. Sync staff attendance twice -> idempotent, Nov 5 manual override preserved, Nov 6 = 0.5 unpaid, Nov 2-3 = 2 paid
    const sync1 = await request(app).post("/api/v1/hr/payroll/absences/sync-staff-attendance").set("Authorization", `Bearer ${hrToken}`).send({ month: 11, year: 2026 });
    expect(sync1.status).toBe(200);
    expect(sync1.body.data.skippedManualOverride).toBe(1);
    expect(sync1.body.data.paid).toBe(2);
    expect(sync1.body.data.unpaid).toBe(1);

    await request(app).post("/api/v1/hr/payroll/absences/sync-staff-attendance").set("Authorization", `Bearer ${hrToken}`).send({ month: 11, year: 2026 });

    // 6. Generate payroll -> 0.5 unpaid unit out of 30 => 29.5 / 30 * 30,000 = 29,500
    const runRes = await request(app).post("/api/v1/hr/payroll/runs").set("Authorization", `Bearer ${hrToken}`).send({ month: 11, year: 2026 });
    expect(runRes.status).toBe(201);
    expect(Number(runRes.body.data.totalGross)).toBe(29500);

    // 7. Approve and lock run -> retroactive sync must be rejected (409)
    await request(app).post(`/api/v1/hr/payroll/runs/${runRes.body.data.id}/approve`).set("Authorization", `Bearer ${adminToken}`).send({});
    await request(app).post(`/api/v1/hr/payroll/runs/${runRes.body.data.id}/lock`).set("Authorization", `Bearer ${adminToken}`).send({});

    const lockedSync = await request(app).post("/api/v1/hr/payroll/absences/sync-staff-attendance").set("Authorization", `Bearer ${hrToken}`).send({ month: 11, year: 2026 });
    expect(lockedSync.status).toBe(409);
  });
});
