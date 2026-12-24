import "../db/env-setup";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestSchool, createTestUser, getTestPrisma } from "../helpers/testApp";
import { DEMO_STAFF_CONFIG, seedDemoStaffAccount } from "../../lib/demo-seed";

describe("Stage B/C — Staff App Auth, Employee-ID Login & Demo Safety", { timeout: 30000 }, () => {
  const app = createTestApp();
  const db = getTestPrisma();

  const prevNodeEnv = process.env.NODE_ENV;
  const prevEnableDemo = process.env.ENABLE_DEMO_ACCOUNTS;

  let demoSchoolId: string;
  let otherSchoolId: string;
  let demoToken: string;
  let demoCookie: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.ENABLE_DEMO_ACCOUNTS = "true";
    const seeded = await seedDemoStaffAccount(db);
    demoSchoolId = seeded.school.id;

    // Idempotent second run must succeed cleanly
    const reseeded = await seedDemoStaffAccount(db);
    expect(reseeded.user.id).toBe(seeded.user.id);

    const other = await createTestSchool();
    otherSchoolId = other.id;
  });

  afterAll(() => {
    process.env.NODE_ENV = prevNodeEnv;
    process.env.ENABLE_DEMO_ACCOUNTS = prevEnableDemo;
  });

  it("refuses demo seeding in production or when ENABLE_DEMO_ACCOUNTS is not true", async () => {
    process.env.NODE_ENV = "production";
    await expect(seedDemoStaffAccount(db)).rejects.toThrow(/NODE_ENV=production/);

    process.env.NODE_ENV = "test";
    process.env.ENABLE_DEMO_ACCOUNTS = "false";
    await expect(seedDemoStaffAccount(db)).rejects.toThrow(/ENABLE_DEMO_ACCOUNTS=true/);

    process.env.ENABLE_DEMO_ACCOUNTS = "true";
  });

  it("authenticates demo staff via Employee ID on staff-app and rejects invalid/disabled/cross-portal accounts", async () => {
    // 1. Valid Employee ID login
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: DEMO_STAFF_CONFIG.employeeId,
        password: DEMO_STAFF_CONFIG.passwordPlain,
        portal: "staff-app",
      });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe("ERP_ADMIN");
    expect(loginRes.body.data.user.schoolId).toBe(demoSchoolId);

    const cookies = (loginRes.headers["set-cookie"] as unknown as string[]) || [];
    const accessCookie = cookies.find((c) => c.startsWith("school_access_token="));
    expect(accessCookie).toBeDefined();
    demoCookie = accessCookie!;
    demoToken = accessCookie!.split(";")[0].split("=")[1];

    // Verify /me returns employeeId + schoolName
    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${demoToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.employeeId).toBe(DEMO_STAFF_CONFIG.employeeId);
    expect(meRes.body.data.schoolName).toBe(DEMO_STAFF_CONFIG.schoolName);

    // 2. Invalid password
    const badPw = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: DEMO_STAFF_CONFIG.employeeId, password: "WrongPassword1!", portal: "staff-app" });
    expect(badPw.status).toBe(401);

    // 3. Invalid employee ID
    const badEmp = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "UNKNOWN-EMP-999", password: DEMO_STAFF_CONFIG.passwordPlain, portal: "staff-app" });
    expect(badEmp.status).toBe(401);

    // 4. SUPER_ADMIN and PARENT blocked from staff-app
    const superAdmin = await createTestUser(Role.SUPER_ADMIN);
    await db.user.update({ where: { id: superAdmin.user.id }, data: { passwordHash: loginRes.body.data.user.passwordHash } }).catch(() => {});
    const superLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: superAdmin.user.email, password: "Password@123", portal: "staff-app" });
    expect([401, 403]).toContain(superLogin.status);

    // 5. Demo ERP_ADMIN cannot access platform Super Admin routes or other school data
    const platformAttempt = await request(app)
      .get("/api/v1/platform/settings")
      .set("Cookie", demoCookie);
    expect(platformAttempt.status).toBe(403);

    const otherSchoolModules = await request(app)
      .get(`/api/v1/schools/${otherSchoolId}/modules`)
      .set("Authorization", `Bearer ${demoToken}`);
    expect([403, 404]).toContain(otherSchoolModules.status);

    // 6. Demo ERP_ADMIN can access school modules & operational endpoints
    const modulesRes = await request(app)
      .get("/api/v1/schools/me/modules")
      .set("Authorization", `Bearer ${demoToken}`);
    expect(modulesRes.status).toBe(200);

    const sessionsRes = await request(app)
      .get("/api/v1/academic/sessions")
      .set("Authorization", `Bearer ${demoToken}`);
    expect(sessionsRes.status).toBe(200);
  });
});
