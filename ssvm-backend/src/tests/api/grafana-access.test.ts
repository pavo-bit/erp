/**
 * ssvm-backend/src/tests/api/grafana-access.test.ts
 *
 * Block M4: Verification Suite for Grafana Hardening & Platform Access Control
 *
 * Requirements:
 *  - Anonymous request to platform Grafana gateway -> 401 Unauthorized.
 *  - School token (ERP_ADMIN, TEACHER, etc.) -> 403 Forbidden.
 *  - Platform token (SUPER_ADMIN, aud: PLATFORM) -> 200 OK.
 *  - Database role ssvm_grafana_ro can query platform_metrics views but is denied from public tables.
 */

import "../db/env-setup";
import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestUser } from "../helpers/testApp";
import { PrismaClient } from "@prisma/client";

describe("Block M4 — Grafana Hardening & Platform Access Suite", { timeout: 30000 }, () => {
  const app = createTestApp();
  let superAdminUserId: string;
  let platformSuperAdminToken: string;
  let schoolAdminToken: string;
  let teacherToken: string;
  let grafanaReachable = false;

  beforeAll(async () => {
    const grafanaUrl = process.env.GRAFANA_URL || "http://127.0.0.1:3004";
    try {
      const probe = await fetch(`${grafanaUrl}/api/health`, { signal: AbortSignal.timeout(1500) });
      grafanaReachable = probe.ok;
    } catch {
      grafanaReachable = false;
    }
    // 1. Create Super Admin (Platform session)
    const superAdminRes = await createTestUser(Role.SUPER_ADMIN, undefined, { mfaVerified: true });
    superAdminUserId = superAdminRes.user.id;
    platformSuperAdminToken = superAdminRes.token;

    // 2. Create School Admin (School session)
    const schoolAdminRes = await createTestUser(Role.ERP_ADMIN, "test-school-m4-id");
    schoolAdminToken = schoolAdminRes.token;

    // 3. Create Teacher (School session)
    const teacherRes = await createTestUser(Role.TEACHER, "test-school-m4-id");
    teacherToken = teacherRes.token;
  });

  it("denies anonymous access with 401 Unauthorized", async () => {
    const res = await request(app).get("/api/v1/platform/grafana/dashboard");
    expect(res.status).toBe(401);
  });

  it("denies school ERP Admin with 403 Forbidden", async () => {
    const res = await request(app)
      .get("/api/v1/platform/grafana/dashboard")
      .set("Authorization", `Bearer ${schoolAdminToken}`);

    expect(res.status).toBe(403);
  });

  it("denies school Teacher with 403 Forbidden", async () => {
    const res = await request(app)
      .get("/api/v1/platform/grafana/dashboard")
      .set("Authorization", `Bearer ${teacherToken}`);

    expect(res.status).toBe(403);
  });

  it("denies Platform Super Admin when MFA verification is unverified", async () => {
    const { generateAccessToken } = await import("../../lib/tokens");
    // Generate token for the real Super Admin user with mfaVerified explicitly false
    const { token } = generateAccessToken({
      userId: superAdminUserId,
      email: "superadmin@ssvm.test",
      role: "SUPER_ADMIN",
      name: "Super Admin",
      sid: "test-sid",
      mfaVerified: false,
    });

    const res = await request(app)
      .get("/api/v1/platform/grafana/api/health")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("MFA_REQUIRED");
  });

  // Quarantine/local-only skip: live proxy assertions require a running Grafana container
  // on GRAFANA_URL (127.0.0.1:3004). CI runs the grafana service and enforces both checks.
  // Owner: Agent A (ops/monitoring)
  it("allows Platform Super Admin with 200 OK and proxies to Grafana API health", async (ctx) => {
    if (!grafanaReachable && process.env.CI !== "true") {
      ctx.skip();
    }
    const res = await request(app)
      .get("/api/v1/platform/grafana/api/health")
      .set("Authorization", `Bearer ${platformSuperAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.database).toBe("ok");
    expect(res.body.version).toBe("11.3.1");
  });

  it("allows Platform Super Admin with 200 OK and proxies to Grafana HTML page", async (ctx) => {
    if (!grafanaReachable && process.env.CI !== "true") {
      ctx.skip();
    }
    const res = await request(app)
      .get("/api/v1/platform/grafana/")
      .set("Authorization", `Bearer ${platformSuperAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.text).toContain("<!DOCTYPE html>");
  });

  it("verifies ssvm_grafana_ro database role permissions in PostgreSQL", async () => {
    // Use the isolated test database provisioned by the current test runner.
    // The migration creates ssvm_grafana_ro and grants it SELECT only on platform_metrics.
    // Never connect this test to the local/production ssvm_platform database implicitly.
    const dbUrl =
      process.env.DATABASE_URL_GRAFANA ||
      (() => {
        const testDatabaseUrl = process.env.DATABASE_URL_TEST;
        if (!testDatabaseUrl) {
          throw new Error("DATABASE_URL_TEST is required for the Grafana read-only role test");
        }
        const grafanaPassword = process.env.GRAFANA_DB_PASSWORD;
        if (!grafanaPassword) {
          throw new Error("GRAFANA_DB_PASSWORD is required for the Grafana read-only role test");
        }
        const url = new URL(testDatabaseUrl);
        url.username = "ssvm_grafana_ro";
        url.password = grafanaPassword;
        return url.toString();
      })();
    const grafanaDb = new PrismaClient({
      datasources: { db: { url: dbUrl } },
    });

    try {
      // 1. Can select from platform_metrics view
      const viewResult = await grafanaDb.$queryRawUnsafe<unknown[]>(
        "SELECT * FROM platform_metrics.platform_overview_v;"
      );
      expect(Array.isArray(viewResult)).toBe(true);
      expect(viewResult.length).toBeGreaterThanOrEqual(1);

      // 2. Denied from public tables (must throw error)
      await expect(
        grafanaDb.$queryRawUnsafe("SELECT * FROM public.students;")
      ).rejects.toThrow();

      await expect(
        grafanaDb.$queryRawUnsafe("SELECT * FROM public.users;")
      ).rejects.toThrow();
    } finally {
      await grafanaDb.$disconnect();
    }
  });
});
