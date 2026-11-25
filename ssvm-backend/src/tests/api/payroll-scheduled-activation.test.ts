import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";
import { activateDueSalaryAssignments } from "../../services/salary-activation.service";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Scheduled Future Salary Assignment Activation (B9.8)", () => {
  let schoolId: string;
  let admin1Token: string;
  let admin2Token: string;
  let teacherId: string;

  beforeEach(async () => {
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;
    const admin1 = await createTestUser(Role.ERP_ADMIN, schoolId);
    const admin2 = await createTestUser(Role.ERP_ADMIN, schoolId);
    const teacher = await createTestUser(Role.TEACHER, schoolId);
    admin1Token = admin1.token;
    admin2Token = admin2.token;
    teacherId = teacher.user.id;
  });

  it("keeps future-dated approved revision as APPROVED until effectiveFrom, then activates idempotently and supersedes prior ACTIVE", async () => {
    const a1Res = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({
        userId: teacherId,
        effectiveFrom: "2026-01-01",
        basicPay: 30000,
        calendarCode: "SCHOOL",
      });
    expect(a1Res.status).toBe(201);
    const a1Id = a1Res.body.data.id;

    const app1 = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${a1Id}/approve`)
      .set("Authorization", `Bearer ${admin2Token}`)
      .send({});
    expect(app1.status).toBe(200);
    expect(app1.body.data.status).toBe("ACTIVE");

    // Future-dated revision far in the future
    const a2Res = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({
        userId: teacherId,
        effectiveFrom: "2099-04-01",
        basicPay: 40000,
        calendarCode: "SCHOOL",
        changeReason: "Annual increment",
      });
    expect(a2Res.status).toBe(201);
    const a2Id = a2Res.body.data.id;

    const app2 = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${a2Id}/approve`)
      .set("Authorization", `Bearer ${admin2Token}`)
      .send({});
    expect(app2.status).toBe(200);
    expect(app2.body.data.status).toBe("APPROVED");

    // Before effective date: remains APPROVED, a1 remains ACTIVE
    await activateDueSalaryAssignments("2099-03-31");
    const beforeRows = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.salaryAssignment.findMany({
        where: { schoolId, userId: teacherId },
        orderBy: { version: "asc" },
      }),
    );
    expect(beforeRows[0].status).toBe("ACTIVE");
    expect(beforeRows[1].status).toBe("APPROVED");

    // On effective date: a2 becomes ACTIVE, a1 becomes SUPERSEDED
    const run1 = await activateDueSalaryAssignments("2099-04-01");
    expect(run1.activatedCount).toBeGreaterThanOrEqual(1);

    const afterRows = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.salaryAssignment.findMany({
        where: { schoolId, userId: teacherId },
        orderBy: { version: "asc" },
      }),
    );
    expect(afterRows[0].status).toBe("SUPERSEDED");
    expect(afterRows[1].status).toBe("ACTIVE");

    // Idempotent second run does not re-activate
    const run2 = await activateDueSalaryAssignments("2099-04-01");
    expect(run2.activatedCount).toBe(0);
  });
});
