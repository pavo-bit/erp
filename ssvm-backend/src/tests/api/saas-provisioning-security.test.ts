import { describe, expect, it, beforeAll } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser } from "../helpers/testApp";

const app = createTestApp();

function containsPasswordKey(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (key !== "mustChangePassword" && /password/i.test(key)) return true;
    if (containsPasswordKey(nested)) return true;
  }
  return false;
}

describe("SaaS provisioning password security (P1.6)", () => {
  let superAdminToken: string;
  let erpAdminToken: string;

  beforeAll(async () => {
    const superAdmin = await createTestUser(Role.SUPER_ADMIN);
    superAdminToken = superAdmin.token;
    const erpAdmin = await createTestUser(Role.ERP_ADMIN);
    erpAdminToken = erpAdmin.token;
  });

  it("never returns temporaryPassword or any password field in POST /api/v1/saas/provision", async () => {
    const suffix = Date.now().toString(36);
    const res = await request(app)
      .post("/api/v1/saas/provision")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        schoolName: `P16 Test School ${suffix}`,
        schoolCode: `P16${suffix.slice(-5).toUpperCase()}`,
        principalName: "Test Principal",
        email: `principal.${suffix}@test.edu`,
        phone: "9876500000",
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.temporaryPassword).toBeUndefined();
    expect(containsPasswordKey(res.body)).toBe(false);

    const schoolId = res.body.data.school.id as string;

    // Non-super-admin cannot trigger one-time temporary password reveal
    const forbiddenReveal = await request(app)
      .post(`/api/v1/saas/schools/${schoolId}/admin/temporary-password`)
      .set("Authorization", `Bearer ${erpAdminToken}`);
    expect(forbiddenReveal.status).toBe(403);

    // Super admin can issue a one-time temporary password via the dedicated reveal endpoint
    const revealRes = await request(app)
      .post(`/api/v1/saas/schools/${schoolId}/admin/temporary-password`)
      .set("Authorization", `Bearer ${superAdminToken}`);
    expect(revealRes.status).toBe(200);
    expect(typeof revealRes.body.data.temporaryPassword).toBe("string");
    expect(revealRes.body.data.mustChangePassword).toBe(true);
    expect(revealRes.body.message).toContain("will not be shown again");
  });
});
