import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser, getTestPrisma } from "../helpers/testApp";
import { SchoolFactory, UserFactory } from "../helpers/factories";
import { runWithTenantDatabaseTransaction } from "../../lib/prisma";
import {
  PAYROLL_PERMISSIONS,
  resolvePayrollPermissions,
} from "../../lib/payroll-permissions";
import { generateAccessToken } from "../../lib/tokens";

const app = createTestApp();
const prisma = getTestPrisma();

describe("Payroll Governance & Permission Architecture (B9.1)", () => {
  let schoolId: string;

  beforeEach(async () => {
    const school = await prisma.school.create({ data: SchoolFactory.build() });
    schoolId = school.id;
  });

  it("exposes all 13 canonical payroll permissions and denies SUPER_ADMIN", () => {
    expect(PAYROLL_PERMISSIONS).toHaveLength(13);
    expect(resolvePayrollPermissions({ role: "SUPER_ADMIN" })).toEqual([]);
    expect(resolvePayrollPermissions({ role: "ERP_ADMIN" })).toEqual([...PAYROLL_PERMISSIONS]);
    expect(resolvePayrollPermissions({ role: "HR" })).not.toContain("SALARY_APPROVE");
    expect(resolvePayrollPermissions({ role: "HR" })).not.toContain("PAYROLL_APPROVE");
    expect(resolvePayrollPermissions({ role: "HR" })).not.toContain("PAYROLL_DISBURSE");
  });

  it("blocks SUPER_ADMIN from school payroll endpoints", async () => {
    const superAdmin = await createTestUser(Role.SUPER_ADMIN);
    const res = await request(app)
      .get(`/api/v1/hr/payroll/governance?schoolId=${schoolId}`)
      .set("Authorization", `Bearer ${superAdmin.token}`);
    expect(res.status).toBe(403);
    expect(["WRONG_PORTAL", "PAYROLL_PLATFORM_FORBIDDEN"]).toContain(res.body.code);
  });

  it("enforces custom PermissionGroup capabilities on backend routes", async () => {
    const admin = await createTestUser(Role.ERP_ADMIN, schoolId);
    const group = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.permissionGroup.create({
        data: {
          schoolId,
          name: "Payroll Viewer Only",
          permissions: ["PAYROLL_VIEW"],
          isActive: true,
        },
      }),
    );
    const viewerUser = await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.user.create({
        data: UserFactory.build({
          schoolId,
          role: Role.HR,
          permissionGroupId: group.id,
        }),
      }),
    );
    const viewerSid = `sid-viewer-${Date.now()}`;
    await runWithTenantDatabaseTransaction(schoolId, async (tx) =>
      tx.userSession.create({
        data: {
          userId: viewerUser.id,
          sessionId: viewerSid,
          refreshFamily: `fam-${Date.now()}`,
          deviceFingerprint: "test-fp",
          ipAddress: "127.0.0.1",
          isActive: true,
          expiresAt: new Date(Date.now() + 3600_000),
        },
      }),
    );
    const viewerToken = generateAccessToken({
      userId: viewerUser.id,
      email: viewerUser.email,
      name: viewerUser.name,
      role: viewerUser.role,
      schoolId,
      branchId: null,
      sid: viewerSid,
      impersonated: false,
    }).token;

    const viewRes = await request(app)
      .get("/api/v1/hr/payroll/governance")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.body.data.myPermissions).toEqual(["PAYROLL_VIEW"]);

    const createRes = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${viewerToken}`)
      .send({
        userId: admin.user.id,
        effectiveFrom: "2026-11-01",
        basicPay: 30000,
        calendarCode: "SCHOOL",
      });
    expect(createRes.status).toBe(403);
    expect(createRes.body.code).toBe("PAYROLL_PERMISSION_DENIED");
  });

  it("detects single-ERP-Admin schools, forbids self-designation, and enables designated second approver", async () => {
    const admin1 = await createTestUser(Role.ERP_ADMIN, schoolId);
    const accountant = await createTestUser(Role.ACCOUNTANT, schoolId);
    const teacher = await createTestUser(Role.TEACHER, schoolId);

    const govBefore = await request(app)
      .get("/api/v1/hr/payroll/governance")
      .set("Authorization", `Bearer ${admin1.token}`);
    expect(govBefore.status).toBe(200);
    expect(govBefore.body.data.erpAdminCount).toBe(1);
    expect(govBefore.body.data.singleAdminGovernanceWarning).toBe(true);

    // Accountant creates assignment
    const assignRes = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${accountant.token}`)
      .send({
        userId: teacher.user.id,
        effectiveFrom: "2026-11-01",
        basicPay: 35000,
        calendarCode: "SCHOOL",
        changeReason: "Initial appointment",
      });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.data.id;

    // Single-admin school cannot approve until second approver is designated
    const blockedApprove = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${admin1.token}`)
      .send({ decisionReason: "Reviewed" });
    expect(blockedApprove.status).toBe(409);
    expect(blockedApprove.body.code).toBe("SINGLE_ADMIN_APPROVER_REQUIRED");

    // Self-designation is rejected
    const selfDesignate = await request(app)
      .post("/api/v1/hr/payroll/governance/designate-approver")
      .set("Authorization", `Bearer ${admin1.token}`)
      .send({ userId: admin1.user.id });
    expect(selfDesignate.status).toBe(403);
    expect(selfDesignate.body.code).toBe("SELF_DESIGNATION_FORBIDDEN");

    // Designate accountant as second approver
    const designateRes = await request(app)
      .post("/api/v1/hr/payroll/governance/designate-approver")
      .set("Authorization", `Bearer ${admin1.token}`)
      .send({ userId: accountant.user.id });
    expect(designateRes.status).toBe(200);
    expect(designateRes.body.data.designatedApproverId).toBe(accountant.user.id);

    const govAfter = await request(app)
      .get("/api/v1/hr/payroll/governance")
      .set("Authorization", `Bearer ${admin1.token}`);
    expect(govAfter.body.data.singleAdminGovernanceWarning).toBe(false);

    // Admin1 can now approve the accountant-created assignment
    const approveRes = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${admin1.token}`)
      .send({ decisionReason: "Approved after designating second approver" });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("ACTIVE");
  });

  it("enforces MFA verification on sensitive approval actions when 2FA is enabled", async () => {
    const admin1 = await createTestUser(Role.ERP_ADMIN, schoolId);
    const admin2 = await createTestUser(Role.ERP_ADMIN, schoolId);
    const teacher = await createTestUser(Role.TEACHER, schoolId);

    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await tx.user.update({
        where: { id: admin2.user.id },
        data: { twoFactorEnabled: true },
      });
    });

    const assignRes = await request(app)
      .post("/api/v1/hr/payroll/assignments")
      .set("Authorization", `Bearer ${admin1.token}`)
      .send({
        userId: teacher.user.id,
        effectiveFrom: "2026-11-01",
        basicPay: 32000,
        calendarCode: "SCHOOL",
      });
    const assignmentId = assignRes.body.data.id;

    // Token without mfaVerified fails
    const noMfaToken = generateAccessToken({
      userId: admin2.user.id,
      email: admin2.user.email,
      name: admin2.user.name,
      role: admin2.user.role,
      schoolId,
      branchId: null,
      sid: `sid-nomfa-${Date.now()}`,
      impersonated: false,
      mfaVerified: false,
    }).token;
    const denied = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${noMfaToken}`)
      .send({});
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe("MFA_VERIFICATION_REQUIRED");

    // Token with mfaVerified succeeds
    const mfaToken = generateAccessToken({
      userId: admin2.user.id,
      email: admin2.user.email,
      name: admin2.user.name,
      role: admin2.user.role,
      schoolId,
      branchId: null,
      sid: `sid-mfa-${Date.now()}`,
      impersonated: false,
      mfaVerified: true,
    }).token;
    const ok = await request(app)
      .post(`/api/v1/hr/payroll/assignments/${assignmentId}/approve`)
      .set("Authorization", `Bearer ${mfaToken}`)
      .send({});
    expect(ok.status).toBe(200);
  });
});
