import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Payroll Component Catalogue & Bulk Import (Block B5)", () => {
  let schoolId: string;
  let hrToken: string;
  let teacherEmail: string;
  let teacherId: string;

  beforeEach(async () => {
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;
    const hr = await createTestUser(Role.HR, schoolId);
    const teacher = await createTestUser(Role.TEACHER, schoolId);
    hrToken = hr.token;
    teacherEmail = teacher.user.email;
    teacherId = teacher.user.id;
  });

  it("manages versioned school-scoped salary component catalogue entries", async () => {
    const v1 = await request(app)
      .post("/api/v1/hr/payroll/component-catalogue")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        code: "HRA",
        name: "House Rent Allowance",
        kind: "EARNING",
        calculation: "PERCENT_OF_BASIC",
        defaultPercentage: 40,
        statutoryClassification: "ALLOWANCE",
        effectiveFrom: "2026-04-01",
      });
    expect(v1.status).toBe(201);
    expect(v1.body.data.version).toBe(1);

    const v2 = await request(app)
      .post("/api/v1/hr/payroll/component-catalogue")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({
        code: "HRA",
        name: "House Rent Allowance (Revised)",
        kind: "EARNING",
        calculation: "PERCENT_OF_BASIC",
        defaultPercentage: 50,
        statutoryClassification: "ALLOWANCE",
        effectiveFrom: "2026-11-01",
      });
    expect(v2.status).toBe(201);
    expect(v2.body.data.version).toBe(2);

    const listRes = await request(app)
      .get("/api/v1/hr/payroll/component-catalogue")
      .set("Authorization", `Bearer ${hrToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
  });

  it("downloads CSV/XLSX templates, previews row-level errors, and commits only PENDING_APPROVAL assignments", async () => {
    const csvTemplate = await request(app)
      .get("/api/v1/hr/payroll/assignments/bulk/template?format=csv")
      .set("Authorization", `Bearer ${hrToken}`);
    expect(csvTemplate.status).toBe(200);
    expect(csvTemplate.text).toContain("employeeEmail");

    const xlsxTemplate = await request(app)
      .get("/api/v1/hr/payroll/assignments/bulk/template?format=xlsx")
      .set("Authorization", `Bearer ${hrToken}`);
    expect(xlsxTemplate.status).toBe(200);

    // Preview CSV with 1 valid row, 1 duplicate row, 1 unknown employee
    const csv = [
      "employeeEmail,employeeId,effectiveFrom,basicPay,calendarCode,pfCovered,esiCovered,ptCovered,tdsMonthlyAmount,componentCode,componentAmount",
      `${teacherEmail},,2026-11-01,32000,SCHOOL,true,false,false,0,HRA,6400`,
      `${teacherEmail},,2026-11-01,32000,SCHOOL,true,false,false,0,HRA,6400`,
      "missing@school.edu,,2026-11-01,25000,SCHOOL,false,false,false,0,,",
    ].join("\n");

    const previewRes = await request(app)
      .post("/api/v1/hr/payroll/assignments/bulk/preview")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ csv, fileName: "november-salaries.csv" });

    expect(previewRes.status).toBe(201);
    expect(previewRes.body.data.totalRows).toBe(3);
    expect(previewRes.body.data.validRows).toBe(1);
    expect(previewRes.body.data.errorRows).toBe(2);
    const importId = previewRes.body.data.importId;

    // Commit valid rows -> must create PENDING_APPROVAL assignment, never ACTIVE
    const commitRes = await request(app)
      .post(`/api/v1/hr/payroll/assignments/bulk/${importId}/commit`)
      .set("Authorization", `Bearer ${hrToken}`)
      .send({});
    expect(commitRes.status).toBe(200);
    expect(commitRes.body.data.createdCount).toBe(1);

    const assignments = await runWithTenantDatabaseTransaction(schoolId, (tx) =>
      tx.salaryAssignment.findMany({ where: { schoolId, userId: teacherId } }),
    );
    expect(assignments).toHaveLength(1);
    expect(assignments[0].status).toBe("PENDING_APPROVAL");

    const historyRes = await request(app)
      .get("/api/v1/hr/payroll/assignments/bulk/history")
      .set("Authorization", `Bearer ${hrToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data[0].status).toBe("COMMITTED");
  });
});
