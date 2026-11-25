import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";
import { ELIGIBLE_EMPLOYEE_ROLES, EXCLUDED_EMPLOYEE_ROLES } from "../../lib/employee-eligibility";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Payroll Salary Assignment Security (Block B1)", () => {
  let schoolAId: string;
  let schoolBId: string;
  let hrToken: string;

  beforeEach(async () => {
    const schoolA = await prisma.school.create({ data: SchoolFactory.build() });
    const schoolB = await prisma.school.create({ data: SchoolFactory.build() });
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const hrUser = await createTestUser(Role.HR, schoolAId);
    hrToken = hrUser.token;
  });

  it("lists only active, non-deleted, eligible employees for the school", async () => {
    const teacher = await createTestUser(Role.TEACHER, schoolAId);
    const librarian = await createTestUser(Role.LIBRARIAN, schoolAId);
    const student = await createTestUser(Role.STUDENT, schoolAId);
    const parent = await createTestUser(Role.PARENT, schoolAId);
    const alumni = await createTestUser(Role.ALUMNI, schoolAId);
    const websiteAdmin = await createTestUser(Role.WEBSITE_ADMIN, schoolAId);
    const otherSchoolTeacher = await createTestUser(Role.TEACHER, schoolBId);
    const inactiveTeacher = await createTestUser(Role.TEACHER, schoolAId);
    await prisma.user.update({ where: { id: inactiveTeacher.user.id }, data: { isActive: false } });

    const res = await request(app)
      .get("/api/v1/hr/payroll/employees")
      .set("Authorization", `Bearer ${hrToken}`);

    expect(res.status).toBe(200);
    const ids = (res.body.data as Array<{ id: string }>).map((e) => e.id);
    expect(ids).toContain(teacher.user.id);
    expect(ids).toContain(librarian.user.id);
    expect(ids).not.toContain(student.user.id);
    expect(ids).not.toContain(parent.user.id);
    expect(ids).not.toContain(alumni.user.id);
    expect(ids).not.toContain(websiteAdmin.user.id);
    expect(ids).not.toContain(otherSchoolTeacher.user.id);
    expect(ids).not.toContain(inactiveTeacher.user.id);
  });

  it.each(EXCLUDED_EMPLOYEE_ROLES)(
    "rejects salary assignment for excluded role %s and creates no records",
    async (excludedRole) => {
      const targetSchool = excludedRole === Role.SUPER_ADMIN ? "PLATFORM" : schoolAId;
      const excluded = await createTestUser(excludedRole, targetSchool);

      const res = await request(app)
        .post("/api/v1/hr/payroll/assignments")
        .set("Authorization", `Bearer ${hrToken}`)
        .send({
          userId: excluded.user.id,
          effectiveFrom: "2026-11-01",
          basicPay: 25000,
          calendarCode: "SCHOOL",
        });

      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);

      const created = await runWithTenantDatabaseTransaction(schoolAId, (tx) =>
        tx.salaryAssignment.findMany({ where: { schoolId: schoolAId, userId: excluded.user.id } }),
      );
      expect(created).toHaveLength(0);
    },
  );

  it("rejects cross-school employee assignment and creates no records", async () => {
    const schoolBTeacher = await createTestUser(Role.TEACHER, schoolBId);

    const res = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        userId: schoolBTeacher.user.id,
        effectiveFrom: "2026-11-01",
        basicPay: 30000,
        calendarCode: "SCHOOL",
      });

    expect(res.status).toBe(404);
    const inA = await runWithTenantDatabaseTransaction(schoolAId, (tx) =>
      tx.salaryAssignment.findMany({ where: { schoolId: schoolAId, userId: schoolBTeacher.user.id } }),
    );
    expect(inA).toHaveLength(0);
  });

  it("rejects inactive and soft-deleted employee assignments", async () => {
    const inactive = await createTestUser(Role.ACCOUNTANT, schoolAId);
    await prisma.user.update({ where: { id: inactive.user.id }, data: { isActive: false } });

    const softDeleted = await createTestUser(Role.RECEPTIONIST, schoolAId);
    await prisma.user.update({ where: { id: softDeleted.user.id }, data: { deletedAt: new Date() } });

    const resInactive = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        userId: inactive.user.id,
        effectiveFrom: "2026-11-01",
        basicPay: 22000,
        calendarCode: "SCHOOL",
      });
    expect(resInactive.status).toBe(422);

    const resDeleted = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        userId: softDeleted.user.id,
        effectiveFrom: "2026-11-01",
        basicPay: 22000,
        calendarCode: "SCHOOL",
      });
    expect(resDeleted.status).toBe(404);
  });

  it.each(ELIGIBLE_EMPLOYEE_ROLES)(
    "allows salary assignment creation for eligible role %s",
    async (eligibleRole) => {
      const employee = await createTestUser(eligibleRole, schoolAId);

      const res = await request(app)
        .post("/api/v1/hr/payroll/assignments")
        .set("Authorization", `Bearer ${hrToken}`)
        .send({
          userId: employee.user.id,
          effectiveFrom: "2026-11-01",
          basicPay: 28000,
          calendarCode: "SCHOOL",
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeTruthy();
    },
  );
});
