import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Payroll Payslip Ownership & Cross-School Isolation (Block B4)", () => {
  let schoolAId: string;
  let schoolBId: string;
  let empAToken: string;
  let empBToken: string;
  let schoolBAdminToken: string;
  let empAPayslipId: string;
  let empBPayslipId: string;

  beforeEach(async () => {
    const schoolA = await prisma.school.create({ data: SchoolFactory.build() });
    const schoolB = await prisma.school.create({ data: SchoolFactory.build() });
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const hrA = await createTestUser(Role.HR, schoolAId);
    const adminA = await createTestUser(Role.ERP_ADMIN, schoolAId);
    const empA = await createTestUser(Role.TEACHER, schoolAId);
    const empB = await createTestUser(Role.LIBRARIAN, schoolAId);
    const adminB = await createTestUser(Role.ERP_ADMIN, schoolBId);

    empAToken = empA.token;
    empBToken = empB.token;
    schoolBAdminToken = adminB.token;

    await request(app)
      .post("/api/v1/hr/payroll/governance/designate-approver")
      .set("Authorization", `Bearer ${adminA.token}`)
      .send({ userId: hrA.user.id });

    const days = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, "0")}`,
      dayType: "WORKING",
      scheduledUnits: 1,
      isPaid: true,
    }));
    await request(app).put("/api/v1/hr/payroll/calendar").set("Authorization", `Bearer ${hrA.token}`).send({ calendarCode: "SCHOOL", days });

    const a1 = await request(app).post("/api/v1/hr/payroll/assignments").set("Authorization", `Bearer ${hrA.token}`).send({
      userId: empA.user.id, effectiveFrom: "2026-11-01", basicPay: 30000, calendarCode: "SCHOOL",
    });
    const a2 = await request(app).post("/api/v1/hr/payroll/assignments").set("Authorization", `Bearer ${hrA.token}`).send({
      userId: empB.user.id, effectiveFrom: "2026-11-01", basicPay: 22000, calendarCode: "SCHOOL",
    });
    await request(app).post(`/api/v1/hr/payroll/assignments/${a1.body.data.id}/approve`).set("Authorization", `Bearer ${adminA.token}`).send({});
    await request(app).post(`/api/v1/hr/payroll/assignments/${a2.body.data.id}/approve`).set("Authorization", `Bearer ${adminA.token}`).send({});

    const draft = await request(app).post("/api/v1/hr/payroll/runs").set("Authorization", `Bearer ${hrA.token}`).send({ month: 11, year: 2026 });
    const runId = draft.body.data.id;
    await request(app).post(`/api/v1/hr/payroll/runs/${runId}/approve`).set("Authorization", `Bearer ${adminA.token}`).send({});
    await request(app).post(`/api/v1/hr/payroll/runs/${runId}/lock`).set("Authorization", `Bearer ${adminA.token}`).send({});

    const items = await runWithTenantDatabaseTransaction(schoolAId, (tx) =>
      tx.payrollItem.findMany({ where: { schoolId: schoolAId, runId } }),
    );
    empAPayslipId = items.find((i) => i.userId === empA.user.id)!.id;
    empBPayslipId = items.find((i) => i.userId === empB.user.id)!.id;
  });

  it("isolates payslip listing and individual payslip access between employees and across schools", async () => {
    const listA = await request(app).get("/api/v1/hr/payroll/payslips/me").set("Authorization", `Bearer ${empAToken}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data).toHaveLength(1);
    expect(listA.body.data[0].id).toBe(empAPayslipId);

    const listB = await request(app).get("/api/v1/hr/payroll/payslips/me").set("Authorization", `Bearer ${empBToken}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toHaveLength(1);
    expect(listB.body.data[0].id).toBe(empBPayslipId);

    // Employee A can view own payslip
    const ownA = await request(app).get(`/api/v1/hr/payroll/payslips/${empAPayslipId}`).set("Authorization", `Bearer ${empAToken}`);
    expect(ownA.status).toBe(200);

    // Employee A CANNOT view Employee B's payslip
    const crossEmployee = await request(app).get(`/api/v1/hr/payroll/payslips/${empBPayslipId}`).set("Authorization", `Bearer ${empAToken}`);
    expect(crossEmployee.status).toBe(404);

    // Employee A CANNOT view payroll runs or assignments
    const runsDenied = await request(app).get("/api/v1/hr/payroll/runs").set("Authorization", `Bearer ${empAToken}`);
    expect(runsDenied.status).toBe(403);
    const assignDenied = await request(app).get("/api/v1/hr/payroll/assignments").set("Authorization", `Bearer ${empAToken}`);
    expect(assignDenied.status).toBe(403);

    // School B ERP Admin CANNOT view School A payslip or School A runs
    const crossSchoolSlip = await request(app).get(`/api/v1/hr/payroll/payslips/${empAPayslipId}`).set("Authorization", `Bearer ${schoolBAdminToken}`);
    expect(crossSchoolSlip.status).toBe(404);
    const crossSchoolRuns = await request(app).get("/api/v1/hr/payroll/runs").set("Authorization", `Bearer ${schoolBAdminToken}`);
    expect(crossSchoolRuns.status).toBe(200);
    expect(crossSchoolRuns.body.data).toHaveLength(0);
  });
});
