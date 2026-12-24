import prisma from "../lib/prisma";
import logger from "../lib/logger";
import { cache, invalidateCache, isRedisAvailable } from "../lib/redis";
import { createAuditLog } from "../lib/audit";

export type PlatformSettingCategory = "BRANDING" | "FEATURES" | "SECURITY";
export type PlatformSettingValueType = "STRING" | "BOOLEAN" | "NUMBER";
export type PlatformSettingSensitivity = "PUBLIC" | "INTERNAL" | "SECURITY_INVARIANT";

export interface PlatformSettingValidationError {
  key: string;
  message: string;
}

export interface PlatformSettingDefinition<T extends string | boolean | number = string | boolean | number> {
  key: string;
  label: string;
  description: string;
  category: PlatformSettingCategory;
  type: PlatformSettingValueType;
  defaultValue: T;
  editable: boolean;
  sensitivity: PlatformSettingSensitivity;
  requiresCacheInvalidation: boolean;
  requiresMfa: boolean;
  validate: (value: unknown) => { ok: true; parsed: T } | { ok: false; message: string };
}

export interface PlatformSettingView {
  key: string;
  label: string;
  description: string;
  category: PlatformSettingCategory;
  type: PlatformSettingValueType;
  value: string | boolean | number;
  defaultValue: string | boolean | number;
  isOverridden: boolean;
  editable: boolean;
  sensitivity: PlatformSettingSensitivity;
  requiresCacheInvalidation: boolean;
  requiresMfa: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  rowVersion: number;
}

export interface PlatformSettingsSnapshot {
  version: number;
  settings: PlatformSettingView[];
  lastUpdatedAt: string | null;
  lastUpdatedBy: string | null;
}

export class PlatformSettingsError extends Error {
  statusCode: number;
  code: string;
  details?: PlatformSettingValidationError[];

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: PlatformSettingValidationError[]
  ) {
    super(message);
    this.name = "PlatformSettingsError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const PLATFORM_SETTINGS_VERSION_KEY = "platform.settings.version";
export const PLATFORM_SETTINGS_CACHE_KEY = "platform:settings:effective";
const PLATFORM_SETTINGS_CACHE_TTL_SECONDS = 300;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function validateStringRange(min: number, max: number) {
  return (value: unknown): { ok: true; parsed: string } | { ok: false; message: string } => {
    if (typeof value !== "string") {
      return { ok: false, message: "Value must be a string" };
    }
    const trimmed = value.trim();
    if (trimmed.length < min || trimmed.length > max) {
      return { ok: false, message: `Length must be between ${min} and ${max} characters` };
    }
    return { ok: true, parsed: trimmed };
  };
}

function validateHexColor() {
  return (value: unknown): { ok: true; parsed: string } | { ok: false; message: string } => {
    if (typeof value !== "string" || !HEX_COLOR_RE.test(value.trim())) {
      return { ok: false, message: "Must be a valid 6-digit hex color (#RRGGBB)" };
    }
    return { ok: true, parsed: value.trim().toUpperCase() };
  };
}

function validatePublicUrlOrEmpty() {
  return (value: unknown): { ok: true; parsed: string } | { ok: false; message: string } => {
    if (typeof value !== "string") {
      return { ok: false, message: "URL must be a string" };
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return { ok: true, parsed: "" };
    }
    if (trimmed.length > 512) {
      return { ok: false, message: "URL must not exceed 512 characters" };
    }
    if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
      return { ok: true, parsed: trimmed };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") {
        return { ok: false, message: "External logo URL must use https://" };
      }
      return { ok: true, parsed: parsed.toString() };
    } catch {
      return { ok: false, message: "Must be an https:// URL or a root-relative /path" };
    }
  };
}

function validateBoolean() {
  return (value: unknown): { ok: true; parsed: boolean } | { ok: false; message: string } => {
    if (typeof value !== "boolean") {
      return { ok: false, message: "Value must be a boolean" };
    }
    return { ok: true, parsed: value };
  };
}

function validateIntegerRange(min: number, max: number) {
  return (value: unknown): { ok: true; parsed: number } | { ok: false; message: string } => {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      return { ok: false, message: "Value must be an integer" };
    }
    if (value < min || value > max) {
      return { ok: false, message: `Value must be between ${min} and ${max}` };
    }
    return { ok: true, parsed: value };
  };
}

export const PLATFORM_SETTINGS_REGISTRY: readonly PlatformSettingDefinition[] = [
  // ─── A. Platform Branding ───
  {
    key: "platform.branding.displayName",
    label: "Platform Display Name",
    description: "Global platform brand name displayed in Super Admin and shared platform screens.",
    category: "BRANDING",
    type: "STRING",
    defaultValue: "SSVM ERP",
    editable: true,
    sensitivity: "PUBLIC",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateStringRange(2, 80),
  },
  {
    key: "platform.branding.primaryColor",
    label: "Primary Brand Color",
    description: "Primary hex color (#RRGGBB) for Super Admin platform presentation.",
    category: "BRANDING",
    type: "STRING",
    defaultValue: "#154C3A",
    editable: true,
    sensitivity: "PUBLIC",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateHexColor(),
  },
  {
    key: "platform.branding.secondaryColor",
    label: "Secondary Accent Color",
    description: "Secondary hex color (#RRGGBB) for Super Admin platform presentation.",
    category: "BRANDING",
    type: "STRING",
    defaultValue: "#806144",
    editable: true,
    sensitivity: "PUBLIC",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateHexColor(),
  },
  {
    key: "platform.branding.logoUrl",
    label: "Platform Logo URL",
    description: "Public HTTPS URL or root-relative path for the global platform logo.",
    category: "BRANDING",
    type: "STRING",
    defaultValue: "",
    editable: true,
    sensitivity: "PUBLIC",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validatePublicUrlOrEmpty(),
  },
  {
    key: "platform.branding.loginSubtitle",
    label: "Sign-In Presentation Subtitle",
    description: "Shared subtitle shown on the Super Admin sign-in surface.",
    category: "BRANDING",
    type: "STRING",
    defaultValue: "Unified Institutional Governance & Operations",
    editable: true,
    sensitivity: "PUBLIC",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateStringRange(0, 160),
  },

  // ─── B. Global Feature Controls ───
  {
    key: "platform.features.maintenanceBannerEnabled",
    label: "Platform Maintenance Banner",
    description: "Displays an informational maintenance banner across platform operations surfaces.",
    category: "FEATURES",
    type: "BOOLEAN",
    defaultValue: false,
    editable: true,
    sensitivity: "INTERNAL",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateBoolean(),
  },
  {
    key: "platform.features.maintenanceBannerMessage",
    label: "Maintenance Banner Message",
    description: "Message shown when the platform maintenance banner is enabled.",
    category: "FEATURES",
    type: "STRING",
    defaultValue: "",
    editable: true,
    sensitivity: "INTERNAL",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateStringRange(0, 240),
  },
  {
    key: "platform.features.selfServiceOnboardingEnabled",
    label: "Public School Onboarding Applications",
    description: "Global switch controlling whether new institutional onboarding requests are accepted.",
    category: "FEATURES",
    type: "BOOLEAN",
    defaultValue: true,
    editable: true,
    sensitivity: "INTERNAL",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateBoolean(),
  },
  {
    key: "platform.features.defaultAuditRetentionDays",
    label: "Default Audit Retention Window (Days)",
    description: "Platform-wide default retention period (30–3650 days) for newly configured audit policies.",
    category: "FEATURES",
    type: "NUMBER",
    defaultValue: 365,
    editable: true,
    sensitivity: "INTERNAL",
    requiresCacheInvalidation: true,
    requiresMfa: true,
    validate: validateIntegerRange(30, 3650),
  },

  // ─── C. Platform Security Configuration (Read-Only Invariants) ───
  {
    key: "platform.security.rlsEnforced",
    label: "PostgreSQL Row-Level Security (RLS)",
    description: "Transaction-scoped PostgreSQL RLS with ENABLE + FORCE ROW LEVEL SECURITY is enforced.",
    category: "SECURITY",
    type: "BOOLEAN",
    defaultValue: true,
    editable: false,
    sensitivity: "SECURITY_INVARIANT",
    requiresCacheInvalidation: false,
    requiresMfa: true,
    validate: validateBoolean(),
  },
  {
    key: "platform.security.mfaRequiredForSuperAdmin",
    label: "Super Admin TOTP MFA Enforcement",
    description: "Hardware/app TOTP MFA is mandatory for privileged Super Admin sessions and mutations.",
    category: "SECURITY",
    type: "BOOLEAN",
    defaultValue: true,
    editable: false,
    sensitivity: "SECURITY_INVARIANT",
    requiresCacheInvalidation: false,
    requiresMfa: true,
    validate: validateBoolean(),
  },
  {
    key: "platform.security.audienceSeparationEnforced",
    label: "Platform / School Token Audience Isolation",
    description: "Platform tokens cannot assume school tenant authority and school sessions cannot access /platform.",
    category: "SECURITY",
    type: "BOOLEAN",
    defaultValue: true,
    editable: false,
    sensitivity: "SECURITY_INVARIANT",
    requiresCacheInvalidation: false,
    requiresMfa: true,
    validate: validateBoolean(),
  },
  {
    key: "platform.security.bankEncryptionFailClosed",
    label: "Versioned AES-256-GCM Bank Encryption",
    description: "Fail-closed key validation and AES-256-GCM bank account encryption enforced at boot.",
    category: "SECURITY",
    type: "BOOLEAN",
    defaultValue: true,
    editable: false,
    sensitivity: "SECURITY_INVARIANT",
    requiresCacheInvalidation: false,
    requiresMfa: true,
    validate: validateBoolean(),
  },
];

const REGISTRY_BY_KEY = new Map<string, PlatformSettingDefinition>(
  PLATFORM_SETTINGS_REGISTRY.map((def) => [def.key, def])
);

function parseStoredValue(def: PlatformSettingDefinition, raw: string): string | boolean | number {
  if (def.type === "BOOLEAN") {
    return raw === "true";
  }
  if (def.type === "NUMBER") {
    const num = Number(raw);
    return Number.isFinite(num) ? num : def.defaultValue;
  }
  return raw;
}

function serializeValue(value: string | boolean | number): string {
  return String(value);
}

export class PlatformSettingsService {
  static getRegistry(): readonly PlatformSettingDefinition[] {
    return PLATFORM_SETTINGS_REGISTRY;
  }

  static getDefinition(key: string): PlatformSettingDefinition | undefined {
    return REGISTRY_BY_KEY.get(key);
  }

  private static async loadEffectiveFromDatabase(): Promise<PlatformSettingsSnapshot> {
    const keys = [
      PLATFORM_SETTINGS_VERSION_KEY,
      ...PLATFORM_SETTINGS_REGISTRY.filter((d) => d.editable).map((d) => d.key),
    ];

    const rows = await prisma.appConfiguration.findMany({
      where: {
        key: { in: keys },
        isSecret: false,
      },
    });

    const rowMap = new Map(rows.map((r) => [r.key, r]));
    const versionRow = rowMap.get(PLATFORM_SETTINGS_VERSION_KEY);
    const version = versionRow ? versionRow.version : 1;

    let lastUpdatedAt: string | null = null;
    let lastUpdatedBy: string | null = null;
    let latestMs = 0;

    const settings: PlatformSettingView[] = PLATFORM_SETTINGS_REGISTRY.map((def) => {
      const row = def.editable ? rowMap.get(def.key) : undefined;
      const effectiveValue = row ? parseStoredValue(def, row.value) : def.defaultValue;
      const isOverridden = row !== undefined && effectiveValue !== def.defaultValue;

      if (row) {
        const ms = row.updatedAt.getTime();
        if (ms > latestMs) {
          latestMs = ms;
          lastUpdatedAt = row.updatedAt.toISOString();
          lastUpdatedBy = row.updatedBy ?? null;
        }
      }

      return {
        key: def.key,
        label: def.label,
        description: def.description,
        category: def.category,
        type: def.type,
        value: effectiveValue,
        defaultValue: def.defaultValue,
        isOverridden,
        editable: def.editable,
        sensitivity: def.sensitivity,
        requiresCacheInvalidation: def.requiresCacheInvalidation,
        requiresMfa: def.requiresMfa,
        updatedAt: row ? row.updatedAt.toISOString() : null,
        updatedBy: row ? (row.updatedBy ?? null) : null,
        rowVersion: row ? row.version : 1,
      };
    });

    return {
      version,
      settings,
      lastUpdatedAt,
      lastUpdatedBy,
    };
  }

  static async getEffectiveSettings(): Promise<PlatformSettingsSnapshot> {
    if (isRedisAvailable()) {
      return cache(PLATFORM_SETTINGS_CACHE_KEY, PLATFORM_SETTINGS_CACHE_TTL_SECONDS, () =>
        this.loadEffectiveFromDatabase()
      );
    }
    return this.loadEffectiveFromDatabase();
  }

  static async getPublicPresentation() {
    const snapshot = await this.getEffectiveSettings();
    const map = new Map(snapshot.settings.map((s) => [s.key, s.value]));
    return {
      version: snapshot.version,
      displayName: String(map.get("platform.branding.displayName") ?? "SSVM ERP"),
      primaryColor: String(map.get("platform.branding.primaryColor") ?? "#154C3A"),
      secondaryColor: String(map.get("platform.branding.secondaryColor") ?? "#806144"),
      logoUrl: String(map.get("platform.branding.logoUrl") ?? ""),
      loginSubtitle: String(
        map.get("platform.branding.loginSubtitle") ?? "Unified Institutional Governance & Operations"
      ),
      maintenanceBannerEnabled: Boolean(map.get("platform.features.maintenanceBannerEnabled") ?? false),
      maintenanceBannerMessage: String(map.get("platform.features.maintenanceBannerMessage") ?? ""),
      selfServiceOnboardingEnabled: Boolean(
        map.get("platform.features.selfServiceOnboardingEnabled") ?? true
      ),
    };
  }

  static async updateSettings(params: {
    updates: Record<string, unknown>;
    expectedVersion: number;
    actorId: string;
    reason?: string;
    ipAddress?: string | null;
  }): Promise<{ snapshot: PlatformSettingsSnapshot; changedKeys: string[] }> {
    const entries = Object.entries(params.updates);
    if (entries.length === 0) {
      throw new PlatformSettingsError(
        "At least one setting update must be provided",
        400,
        "EMPTY_SETTINGS_UPDATE"
      );
    }

    const validationErrors: PlatformSettingValidationError[] = [];
    const validated = new Map<string, { def: PlatformSettingDefinition; parsed: string | boolean | number }>();

    for (const [key, rawValue] of entries) {
      const def = REGISTRY_BY_KEY.get(key);
      if (!def) {
        validationErrors.push({ key, message: "Unknown platform setting key" });
        continue;
      }
      if (!def.editable) {
        validationErrors.push({
          key,
          message: "Security-critical invariant setting is read-only and cannot be modified",
        });
        continue;
      }
      const result = def.validate(rawValue);
      if (!result.ok) {
        validationErrors.push({ key, message: result.message });
        continue;
      }
      validated.set(key, { def, parsed: result.parsed });
    }

    if (validationErrors.length > 0) {
      const hasReadOnlyAttempt = validationErrors.some((e) => {
        const def = REGISTRY_BY_KEY.get(e.key);
        return def && !def.editable;
      });
      throw new PlatformSettingsError(
        hasReadOnlyAttempt
          ? "Attempted to modify read-only platform security settings"
          : "One or more platform setting values failed validation",
        hasReadOnlyAttempt ? 403 : 400,
        hasReadOnlyAttempt ? "READ_ONLY_SETTING" : "VALIDATION_ERROR",
        validationErrors
      );
    }

    const reasonText = params.reason?.trim() || "Super Admin platform settings update";
    const changedPairs: Array<{ key: string; oldValue: string | null; newValue: string }> = [];

    try {
      await prisma.$transaction(async (tx) => {
        // Ensure version sentinel exists when version === 1, otherwise enforce atomic optimistic concurrency.
        const existingVersion = await tx.appConfiguration.findUnique({
          where: { key: PLATFORM_SETTINGS_VERSION_KEY },
        });

        if (!existingVersion) {
          if (params.expectedVersion !== 1) {
            throw new PlatformSettingsError(
              "Configuration version conflict — reload settings and retry",
              409,
              "VERSION_CONFLICT"
            );
          }
          await tx.appConfiguration.create({
            data: {
              key: PLATFORM_SETTINGS_VERSION_KEY,
              value: "2",
              type: "NUMBER",
              description: "Monotonic global platform settings version",
              isSecret: false,
              version: 2,
              updatedBy: params.actorId,
            },
          });
        } else {
          const bump = await tx.appConfiguration.updateMany({
            where: {
              key: PLATFORM_SETTINGS_VERSION_KEY,
              version: params.expectedVersion,
            },
            data: {
              value: String(params.expectedVersion + 1),
              version: { increment: 1 },
              updatedBy: params.actorId,
            },
          });
          if (bump.count === 0) {
            throw new PlatformSettingsError(
              "Configuration version conflict — reload settings and retry",
              409,
              "VERSION_CONFLICT"
            );
          }
        }

        for (const [key, { def, parsed }] of validated.entries()) {
          const serialized = serializeValue(parsed);
          const current = await tx.appConfiguration.findUnique({ where: { key } });
          const previousSerialized = current ? current.value : serializeValue(def.defaultValue);

          if (current && current.value === serialized) {
            continue;
          }

          const upserted = await tx.appConfiguration.upsert({
            where: { key },
            update: {
              value: serialized,
              type: def.type,
              description: def.description,
              isSecret: false,
              version: { increment: 1 },
              updatedBy: params.actorId,
            },
            create: {
              key,
              value: serialized,
              type: def.type,
              description: def.description,
              isSecret: false,
              version: 1,
              updatedBy: params.actorId,
            },
          });

          await tx.configHistory.create({
            data: {
              configurationId: upserted.id,
              oldValue: current ? current.value : previousSerialized,
              newValue: serialized,
              changedBy: params.actorId,
              reason: reasonText,
            },
          });

          changedPairs.push({
            key,
            oldValue: previousSerialized,
            newValue: serialized,
          });
        }
      });
    } catch (err: unknown) {
      const prismaErr = err as { code?: string };
      if (prismaErr?.code === "P2002") {
        throw new PlatformSettingsError(
          "Configuration version conflict — reload settings and retry",
          409,
          "VERSION_CONFLICT"
        );
      }
      throw err;
    }

    // Post-commit cache invalidation (never executed if DB transaction failed)
    await invalidateCache(PLATFORM_SETTINGS_CACHE_KEY);
    for (const pair of changedPairs) {
      await invalidateCache(`config:${pair.key}`);
    }

    if (changedPairs.length > 0) {
      await createAuditLog({
        data: {
          schoolId: null,
          userId: params.actorId,
          action: "PLATFORM_SETTINGS_UPDATED",
          entity: "AppConfiguration",
          entityId: PLATFORM_SETTINGS_VERSION_KEY,
          details: JSON.stringify({
            changedKeys: changedPairs.map((c) => c.key),
            changes: changedPairs,
            newVersion: params.expectedVersion + 1,
          }),
          reason: reasonText,
          ipAddress: params.ipAddress ?? null,
        },
      });
    }

    logger.info(
      {
        actorId: params.actorId,
        changedKeys: changedPairs.map((c) => c.key),
        newVersion: params.expectedVersion + 1,
      },
      "Platform settings updated"
    );

    const snapshot = await this.loadEffectiveFromDatabase();
    return {
      snapshot,
      changedKeys: changedPairs.map((c) => c.key),
    };
  }

  static async resetSettings(params: {
    keys?: string[];
    expectedVersion: number;
    actorId: string;
    reason?: string;
    ipAddress?: string | null;
  }): Promise<{ snapshot: PlatformSettingsSnapshot; changedKeys: string[] }> {
    const targetKeys =
      params.keys && params.keys.length > 0
        ? params.keys
        : PLATFORM_SETTINGS_REGISTRY.filter((d) => d.editable).map((d) => d.key);

    const updates: Record<string, unknown> = {};
    for (const key of targetKeys) {
      const def = REGISTRY_BY_KEY.get(key);
      if (!def) {
        throw new PlatformSettingsError(
          `Unknown platform setting key: ${key}`,
          400,
          "VALIDATION_ERROR",
          [{ key, message: "Unknown platform setting key" }]
        );
      }
      if (!def.editable) {
        throw new PlatformSettingsError(
          `Security-critical setting ${key} cannot be modified`,
          403,
          "READ_ONLY_SETTING",
          [{ key, message: "Security-critical invariant setting is read-only" }]
        );
      }
      updates[key] = def.defaultValue;
    }

    return this.updateSettings({
      updates,
      expectedVersion: params.expectedVersion,
      actorId: params.actorId,
      reason: params.reason?.trim() || "Reset platform settings to defaults",
      ipAddress: params.ipAddress ?? null,
    });
  }

  static async getHistory(limit = 30): Promise<
    Array<{
      id: string;
      key: string;
      oldValue: string | null;
      newValue: string;
      changedAt: string;
      changedBy: string | null;
      reason: string | null;
    }>
  > {
    const allowedKeys = PLATFORM_SETTINGS_REGISTRY.map((d) => d.key);
    const rows = await prisma.configHistory.findMany({
      where: {
        configuration: {
          key: { in: allowedKeys },
          isSecret: false,
        },
      },
      include: {
        configuration: {
          select: { key: true },
        },
      },
      orderBy: { changedAt: "desc" },
      take: Math.min(Math.max(limit, 1), 100),
    });

    return rows.map((r) => ({
      id: r.id,
      key: r.configuration.key,
      oldValue: r.oldValue,
      newValue: r.newValue,
      changedAt: r.changedAt.toISOString(),
      changedBy: r.changedBy ?? null,
      reason: r.reason ?? null,
    }));
  }
}
