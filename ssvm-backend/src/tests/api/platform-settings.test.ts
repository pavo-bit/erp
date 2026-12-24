import "../db/env-setup";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { createTestApp, createTestSchool, createTestUser, getTestPrisma } from "../helpers/testApp";
import { initRedis, invalidateCache } from "../../lib/redis";
import * as redisLib from "../../lib/redis";
import {
  PLATFORM_SETTINGS_CACHE_KEY,
  PLATFORM_SETTINGS_VERSION_KEY,
  PlatformSettingsService,
} from "../../services/platform-settings.service";

describe("PLT-01..PLT-05 — Platform Settings API, Auth, Cache & Persistence", { timeout: 30000 }, () => {
  const app = createTestApp();
  const db = getTestPrisma();

  let superAdminToken: string;
  let superAdminCookie: string;
  let superAdminNoMfaToken: string;
  let superAdminNoMfaCookie: string;
  let superAdminWrongAudienceCookie: string;
  let superAdminUserId: string;
  let schoolAdminCookie: string;
  let testSchoolId: string;

  beforeAll(async () => {
    await initRedis();
    const school = await createTestSchool();
    testSchoolId = school.id;

    await db.schoolSettings.create({
      data: {
        schoolId: testSchoolId,
        academicYear: "2026-2027",
      },
    });

    const superAdminMfa = await createTestUser(Role.SUPER_ADMIN, undefined, { mfaVerified: true });
    superAdminToken = superAdminMfa.token;
    superAdminCookie = superAdminMfa.platformCookie;
    superAdminWrongAudienceCookie = superAdminMfa.schoolCookie;
    superAdminUserId = superAdminMfa.user.id;

    const superAdminNoMfa = await createTestUser(Role.SUPER_ADMIN, undefined, { mfaVerified: false });
    superAdminNoMfaToken = superAdminNoMfa.token;
    superAdminNoMfaCookie = superAdminNoMfa.platformCookie;

    const schoolAdmin = await createTestUser(Role.ERP_ADMIN, testSchoolId, { mfaVerified: true });
    schoolAdminCookie = schoolAdmin.schoolCookie;
  });

  beforeEach(async () => {
    await db.appConfiguration.deleteMany({
      where: {
        OR: [
          { key: PLATFORM_SETTINGS_VERSION_KEY },
          { key: { startsWith: "platform." } },
        ],
      },
    });
    await invalidateCache(PLATFORM_SETTINGS_CACHE_KEY);
  });

  afterAll(async () => {
    await invalidateCache(PLATFORM_SETTINGS_CACHE_KEY);
  });

  it("enforces authentication, SUPER_ADMIN role, PLATFORM audience, and MFA session", async () => {
    const unauth = await request(app).get("/api/v1/platform/settings");
    expect(unauth.status).toBe(401);

    const schoolRole = await request(app)
      .get("/api/v1/platform/settings")
      .set("Cookie", schoolAdminCookie);
    expect(schoolRole.status).toBe(403);

    const wrongAudience = await request(app)
      .get("/api/v1/platform/settings")
      .set("Cookie", superAdminWrongAudienceCookie);
    expect(wrongAudience.status).toBe(403);

    const noMfaGet = await request(app)
      .get("/api/v1/platform/settings")
      .set("Cookie", superAdminNoMfaCookie);
    expect(noMfaGet.status).toBe(200);

    const noMfaPut = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminNoMfaToken}`)
      .send({
        expectedVersion: 1,
        settings: { "platform.branding.displayName": "No MFA" },
      });
    expect(noMfaPut.status).toBe(403);
    expect(noMfaPut.body.code).toBe("MFA_REQUIRED");

    const schoolUpdateAttempt = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${schoolAdminCookie.split(";")[0].split("=")[1]}`)
      .send({
        expectedVersion: 1,
        settings: { "platform.branding.displayName": "Hijacked" },
      });
    expect(schoolUpdateAttempt.status).toBe(403);
  });

  it("returns default settings with version 1 and never exposes secret keys", async () => {
    const res = await request(app)
      .get("/api/v1/platform/settings")
      .set("Cookie", superAdminCookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.version).toBe(1);
    const keys: string[] = res.body.data.settings.map((s: { key: string }) => s.key);
    expect(keys).toContain("platform.branding.displayName");
    expect(keys).toContain("platform.features.maintenanceBannerEnabled");
    expect(keys).toContain("platform.security.rlsEnforced");
    expect(keys.some((k) => /secret|password|token|key/i.test(k))).toBe(false);
  });

  it("rejects unknown keys, invalid values, and read-only security invariants without mutating state", async () => {
    const unknownRes = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: 1,
        settings: { "platform.unknown.setting": "test" },
      });
    expect(unknownRes.status, JSON.stringify(unknownRes.body)).toBe(400);
    expect(unknownRes.body.code).toBe("VALIDATION_ERROR");

    const invalidRes = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: 1,
        settings: {
          "platform.branding.primaryColor": "red",
          "platform.branding.logoUrl": "http://insecure.local/logo.png",
          "platform.features.defaultAuditRetentionDays": 10,
        },
      });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(invalidRes.body.details)).toBe(true);
    expect(invalidRes.body.details.length).toBe(3);

    const securityRes = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: 1,
        settings: { "platform.security.rlsEnforced": false },
      });
    expect(securityRes.status).toBe(403);
    expect(securityRes.body.code).toBe("READ_ONLY_SETTING");

    const after = await request(app)
      .get("/api/v1/platform/settings")
      .set("Cookie", superAdminCookie);
    expect(after.body.data.version).toBe(1);
  });

  it("persists updates, bumps version, records ConfigHistory and global AuditLog, and detects 409 conflicts", async () => {
    const updateRes = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: 1,
        reason: "Initial branding rollout",
        settings: {
          "platform.branding.displayName": "SSVM Unified ERP",
          "platform.branding.primaryColor": "#1b5e20",
          "platform.features.maintenanceBannerEnabled": true,
          "platform.features.maintenanceBannerMessage": "Scheduled maintenance tonight",
          "platform.features.defaultAuditRetentionDays": 730,
        },
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.version).toBe(2);
    expect(updateRes.body.data.changedKeys).toContain("platform.branding.displayName");

    const primaryColorSetting = updateRes.body.data.settings.find(
      (s: { key: string }) => s.key === "platform.branding.primaryColor"
    );
    expect(primaryColorSetting.value).toBe("#1B5E20");
    expect(primaryColorSetting.isOverridden).toBe(true);

    // Stale version must fail with 409 VERSION_CONFLICT
    const conflictRes = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: 1,
        settings: { "platform.branding.displayName": "Stale Overwrite" },
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe("VERSION_CONFLICT");

    // Verify ConfigHistory & AuditLog
    const historyRes = await request(app)
      .get("/api/v1/platform/settings/history?limit=10")
      .set("Cookie", superAdminCookie);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.length).toBeGreaterThanOrEqual(5);
    expect(historyRes.body.data[0].reason).toBe("Initial branding rollout");

    const auditRecord = await db.auditLog.findFirst({
      where: {
        userId: superAdminUserId,
        action: "PLATFORM_SETTINGS_UPDATED",
      },
      orderBy: { createdAt: "desc" },
    });
    expect(auditRecord).not.toBeNull();
    expect(auditRecord?.schoolId).toBeNull();

    // Verify school-level SchoolSettings remain isolated and untouched
    const schoolSettings = await db.schoolSettings.findUnique({
      where: { schoolId: testSchoolId },
    });
    expect(schoolSettings?.academicYear).toBe("2026-2027");
  });

  it("resets editable settings to defaults and survives cache invalidation and Redis unavailability", async () => {
    const saveRes = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: 1,
        reason: "Persist before restart simulation",
        settings: {
          "platform.branding.displayName": "SSVM Persisted",
        },
      });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data.version).toBe(2);

    // Simulate process restart / cache flush
    await invalidateCache(PLATFORM_SETTINGS_CACHE_KEY);
    const reloaded = await PlatformSettingsService.getEffectiveSettings();
    expect(reloaded.version).toBe(2);
    expect(
      reloaded.settings.find((s) => s.key === "platform.branding.displayName")?.value
    ).toBe("SSVM Persisted");

    // Simulate Redis unavailability
    const redisSpy = vi.spyOn(redisLib, "isRedisAvailable").mockReturnValue(false);
    try {
      const dbFallback = await PlatformSettingsService.getEffectiveSettings();
      expect(dbFallback.version).toBe(2);
      expect(
        dbFallback.settings.find((s) => s.key === "platform.branding.displayName")?.value
      ).toBe("SSVM Persisted");
    } finally {
      redisSpy.mockRestore();
    }

    // Reset back to default
    const resetRes = await request(app)
      .post("/api/v1/platform/settings/reset")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: 2,
        keys: ["platform.branding.displayName"],
        reason: "Restore default name",
      });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.version).toBe(3);
    const resetDisplayName = resetRes.body.data.settings.find(
      (s: { key: string }) => s.key === "platform.branding.displayName"
    );
    expect(resetDisplayName.value).toBe("SSVM ERP");
    expect(resetDisplayName.isOverridden).toBe(false);
  });

  it("handles concurrent first-writes with 409 conflict and exposes runtime presentation + onboarding toggle", async () => {
    const [w1, w2] = await Promise.all([
      request(app)
        .put("/api/v1/platform/settings")
        .set("Authorization", `Bearer ${superAdminToken}`)
        .send({ expectedVersion: 1, settings: { "platform.branding.displayName": "Concurrent One" } }),
      request(app)
        .put("/api/v1/platform/settings")
        .set("Authorization", `Bearer ${superAdminToken}`)
        .send({ expectedVersion: 1, settings: { "platform.branding.displayName": "Concurrent Two" } }),
    ]);
    expect([w1.status, w2.status].sort()).toEqual([200, 409]);

    const currentVersion = w1.status === 200 ? w1.body.data.version : w2.body.data.version;

    // Disable self-service onboarding & enable maintenance banner
    const toggleRes = await request(app)
      .put("/api/v1/platform/settings")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        expectedVersion: currentVersion,
        settings: {
          "platform.features.selfServiceOnboardingEnabled": false,
          "platform.features.maintenanceBannerEnabled": true,
          "platform.features.maintenanceBannerMessage": "Scheduled DB window",
        },
      });
    expect(toggleRes.status).toBe(200);

    const pubRes = await request(app).get("/api/v1/platform/settings/public");
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.selfServiceOnboardingEnabled).toBe(false);
    expect(pubRes.body.data.maintenanceBannerEnabled).toBe(true);
    expect(pubRes.body.data.maintenanceBannerMessage).toBe("Scheduled DB window");

    // Public onboarding endpoint must fail closed with 503 ONBOARDING_DISABLED
    const csrfToken = pubRes.headers["x-csrf-token"] as string | undefined;
    const csrfCookies = pubRes.headers["set-cookie"] as unknown as string[] | undefined;
    let saasReq = request(app).post("/api/v1/saas/request");
    if (csrfToken && csrfCookies?.length) {
      saasReq = saasReq.set("Cookie", csrfCookies.join("; ")).set("x-csrf-token", csrfToken);
    }
    const saasRes = await saasReq.send({
      schoolName: "Blocked School",
      principalName: "Principal",
      email: "blocked@example.com",
      phone: "9999999999",
    });
    expect(saasRes.status, JSON.stringify(saasRes.body)).toBe(503);
    expect(saasRes.body.code).toBe("ONBOARDING_DISABLED");
  });
});
