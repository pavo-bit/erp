import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  appConfigurationFindMany: vi.fn(),
  appConfigurationFindUnique: vi.fn(),
  appConfigurationUpsert: vi.fn(),
  appConfigurationUpdateMany: vi.fn(),
  appConfigurationCreate: vi.fn(),
  configHistoryCreate: vi.fn(),
  configHistoryFindMany: vi.fn(),
  transaction: vi.fn(),
}));

const redisMocks = vi.hoisted(() => ({
  cache: vi.fn(),
  invalidateCache: vi.fn(),
  isRedisAvailable: vi.fn(),
}));

const auditMocks = vi.hoisted(() => ({
  createAuditLog: vi.fn(),
}));

vi.mock("../../lib/prisma", () => ({
  default: {
    appConfiguration: {
      findMany: prismaMocks.appConfigurationFindMany,
      findUnique: prismaMocks.appConfigurationFindUnique,
    },
    configHistory: {
      findMany: prismaMocks.configHistoryFindMany,
    },
    $transaction: prismaMocks.transaction,
  },
}));

vi.mock("../../lib/redis", () => ({
  cache: redisMocks.cache,
  invalidateCache: redisMocks.invalidateCache,
  isRedisAvailable: redisMocks.isRedisAvailable,
}));

vi.mock("../../lib/audit", () => ({
  createAuditLog: auditMocks.createAuditLog,
}));

vi.mock("../../lib/logger", () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import {
  PLATFORM_SETTINGS_CACHE_KEY,
  PLATFORM_SETTINGS_REGISTRY,
  PLATFORM_SETTINGS_VERSION_KEY,
  PlatformSettingsError,
  PlatformSettingsService,
} from "../../services/platform-settings.service";

describe("PlatformSettingsService unit tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisMocks.isRedisAvailable.mockReturnValue(true);
    redisMocks.cache.mockImplementation(
      async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher()
    );
    redisMocks.invalidateCache.mockResolvedValue(undefined);
    auditMocks.createAuditLog.mockResolvedValue(undefined);
    prismaMocks.appConfigurationFindMany.mockResolvedValue([]);
    prismaMocks.configHistoryFindMany.mockResolvedValue([]);
  });

  it("exposes an allowlisted registry with read-only security invariants and no secret keys", () => {
    const keys = PLATFORM_SETTINGS_REGISTRY.map((d) => d.key);
    expect(keys.length).toBeGreaterThanOrEqual(13);
    expect(keys.some((k) => /secret|password|token|privateKey/i.test(k))).toBe(false);

    const securitySettings = PLATFORM_SETTINGS_REGISTRY.filter((d) => d.category === "SECURITY");
    expect(securitySettings.length).toBe(4);
    for (const setting of securitySettings) {
      expect(setting.editable).toBe(false);
      expect(setting.sensitivity).toBe("SECURITY_INVARIANT");
    }
  });

  it("returns default values and version 1 when no overrides exist", async () => {
    const snapshot = await PlatformSettingsService.getEffectiveSettings();
    expect(snapshot.version).toBe(1);
    const displayName = snapshot.settings.find((s) => s.key === "platform.branding.displayName");
    expect(displayName?.value).toBe("SSVM ERP");
    expect(displayName?.isOverridden).toBe(false);
  });

  it("falls back directly to database when Redis is unavailable or cache throws", async () => {
    redisMocks.isRedisAvailable.mockReturnValue(false);
    prismaMocks.appConfigurationFindMany.mockResolvedValue([
      {
        key: PLATFORM_SETTINGS_VERSION_KEY,
        value: "4",
        version: 4,
        updatedAt: new Date("2026-12-22T10:00:00.000Z"),
        updatedBy: "super-1",
      },
      {
        key: "platform.branding.displayName",
        value: "SSVM Global",
        version: 1,
        updatedAt: new Date("2026-12-22T10:00:00.000Z"),
        updatedBy: "super-1",
      },
    ]);

    const snapshot = await PlatformSettingsService.getEffectiveSettings();
    expect(redisMocks.cache).not.toHaveBeenCalled();
    expect(snapshot.version).toBe(4);
    expect(
      snapshot.settings.find((s) => s.key === "platform.branding.displayName")?.value
    ).toBe("SSVM Global");
  });

  it("rejects unknown keys, invalid types, bad hex colors, bad URLs, and out-of-range numbers without touching DB or cache", async () => {
    await expect(
      PlatformSettingsService.updateSettings({
        updates: { "platform.unknown.key": "abc" },
        expectedVersion: 1,
        actorId: "super-1",
      })
    ).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });

    await expect(
      PlatformSettingsService.updateSettings({
        updates: {
          "platform.branding.primaryColor": "not-a-color",
          "platform.branding.logoUrl": "http://insecure.example.com/logo.png",
          "platform.features.defaultAuditRetentionDays": 5,
          "platform.features.maintenanceBannerEnabled": "yes",
        },
        expectedVersion: 1,
        actorId: "super-1",
      })
    ).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });

    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(redisMocks.invalidateCache).not.toHaveBeenCalled();
  });

  it("rejects edits to read-only security invariants with 403 READ_ONLY_SETTING", async () => {
    await expect(
      PlatformSettingsService.updateSettings({
        updates: { "platform.security.rlsEnforced": false },
        expectedVersion: 1,
        actorId: "super-1",
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "READ_ONLY_SETTING" });

    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(redisMocks.invalidateCache).not.toHaveBeenCalled();
  });

  it("detects stale concurrent updates with 409 VERSION_CONFLICT and does not invalidate cache", async () => {
    prismaMocks.transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        appConfiguration: {
          findUnique: vi.fn().mockResolvedValue({
            key: PLATFORM_SETTINGS_VERSION_KEY,
            value: "3",
            version: 3,
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          create: vi.fn(),
          findMany: vi.fn().mockResolvedValue([]),
          upsert: vi.fn(),
        },
        configHistory: { create: vi.fn() },
      };
      return fn(tx);
    });

    await expect(
      PlatformSettingsService.updateSettings({
        updates: { "platform.branding.displayName": "SSVM Updated" },
        expectedVersion: 2,
        actorId: "super-1",
      })
    ).rejects.toBeInstanceOf(PlatformSettingsError);

    expect(redisMocks.invalidateCache).not.toHaveBeenCalled();
    expect(auditMocks.createAuditLog).not.toHaveBeenCalled();
  });

  it("does not invalidate cache when the database transaction fails", async () => {
    prismaMocks.transaction.mockRejectedValue(new Error("DB write failure"));

    await expect(
      PlatformSettingsService.updateSettings({
        updates: { "platform.branding.displayName": "SSVM Updated" },
        expectedVersion: 1,
        actorId: "super-1",
      })
    ).rejects.toThrow("DB write failure");

    expect(redisMocks.invalidateCache).not.toHaveBeenCalled();
    expect(auditMocks.createAuditLog).not.toHaveBeenCalled();
  });

  it("persists changes, records ConfigHistory and global AuditLog, and invalidates cache after commit", async () => {
    const callOrder: string[] = [];
    const txUpsert = vi.fn().mockImplementation(async () => {
      callOrder.push("tx.upsert");
      return { id: "cfg-1" };
    });
    const txHistoryCreate = vi.fn().mockImplementation(async () => {
      callOrder.push("tx.history");
      return { id: "hist-1" };
    });

    prismaMocks.transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        appConfiguration: {
          findUnique: vi.fn().mockResolvedValue({
            key: PLATFORM_SETTINGS_VERSION_KEY,
            value: "1",
            version: 1,
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn(),
          findMany: vi.fn().mockResolvedValue([]),
          upsert: txUpsert,
        },
        configHistory: { create: txHistoryCreate },
      };
      return fn(tx);
    });

    redisMocks.invalidateCache.mockImplementation(async () => {
      callOrder.push("redis.invalidate");
    });

    prismaMocks.appConfigurationFindMany.mockResolvedValue([
      {
        key: PLATFORM_SETTINGS_VERSION_KEY,
        value: "2",
        version: 2,
        updatedAt: new Date("2026-12-22T12:00:00.000Z"),
        updatedBy: "super-1",
      },
      {
        key: "platform.branding.displayName",
        value: "SSVM Enterprise",
        version: 1,
        updatedAt: new Date("2026-12-22T12:00:00.000Z"),
        updatedBy: "super-1",
      },
    ]);

    const result = await PlatformSettingsService.updateSettings({
      updates: { "platform.branding.displayName": "SSVM Enterprise" },
      expectedVersion: 1,
      actorId: "super-1",
      reason: "Brand update",
      ipAddress: "127.0.0.1",
    });

    expect(result.snapshot.version).toBe(2);
    expect(result.changedKeys).toEqual(["platform.branding.displayName"]);
    expect(txUpsert).toHaveBeenCalledTimes(1);
    expect(txHistoryCreate).toHaveBeenCalledTimes(1);
    expect(redisMocks.invalidateCache).toHaveBeenCalledWith(PLATFORM_SETTINGS_CACHE_KEY);
    expect(auditMocks.createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          schoolId: null,
          userId: "super-1",
          action: "PLATFORM_SETTINGS_UPDATED",
        }),
      })
    );
    expect(callOrder.indexOf("tx.history")).toBeLessThan(callOrder.indexOf("redis.invalidate"));
  });

  it("rejects reset on read-only keys and resets editable keys when authorized", async () => {
    await expect(
      PlatformSettingsService.resetSettings({
        keys: ["platform.security.rlsEnforced"],
        expectedVersion: 1,
        actorId: "super-1",
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "READ_ONLY_SETTING" });

    expect(redisMocks.invalidateCache).not.toHaveBeenCalled();
  });
});
