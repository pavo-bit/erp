import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateEnvironment } from "../../config/validate-env";

const VALID_HEX_64 = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";

const TRACKED_KEYS = [
  "NODE_ENV",
  "DATABASE_URL",
  "DATABASE_URL_AUTH",
  "DATABASE_URL_TRUSTED",
  "ACCESS_TOKEN_PRIVATE_KEY",
  "ACCESS_TOKEN_PUBLIC_KEY",
  "REFRESH_TOKEN_PRIVATE_KEY",
  "REFRESH_TOKEN_PUBLIC_KEY",
  "FIELD_ENCRYPTION_KEY",
  "BANK_ENCRYPTION_KEY",
  "BANK_ENCRYPTION_KEY_VERSION",
  "HR_PAYROLL_DISABLED",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "REDIS_URL",
  "SENTRY_DSN",
  "AWS_S3_BUCKET",
] as const;

describe("validateEnvironment BANK_ENCRYPTION_KEY boot guard", () => {
  const savedValues = new Map<string, string | undefined>();
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    savedValues.clear();
    for (const key of TRACKED_KEYS) {
      savedValues.set(key, process.env[key]);
    }
    process.env.NODE_ENV = "development";
    process.env.DATABASE_URL = "postgresql://ssvm_app:pass@localhost:5432/ssvm_test";
    process.env.DATABASE_URL_AUTH = "postgresql://ssvm_auth:pass@localhost:5432/ssvm_test";
    process.env.ACCESS_TOKEN_PRIVATE_KEY = "dev-priv";
    process.env.ACCESS_TOKEN_PUBLIC_KEY = "dev-pub";
    process.env.REFRESH_TOKEN_PRIVATE_KEY = "dev-ref-priv";
    process.env.REFRESH_TOKEN_PUBLIC_KEY = "dev-ref-pub";
    process.env.FIELD_ENCRYPTION_KEY = VALID_HEX_64;
    process.env.BANK_ENCRYPTION_KEY = VALID_HEX_64;
    process.env.BANK_ENCRYPTION_KEY_VERSION = "v1";
    delete process.env.HR_PAYROLL_DISABLED;

    exitSpy = vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      throw new Error(`PROCESS_EXIT_${code ?? 0}`);
    }) as never);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    for (const [key, val] of savedValues.entries()) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
    exitSpy.mockRestore();
    errorSpy.mockRestore();
    logSpy.mockRestore();
  });

  it("passes when BANK_ENCRYPTION_KEY is 64 hex chars and version is valid", async () => {
    await expect(validateEnvironment()).resolves.toBeUndefined();
    expect(exitSpy).not.toHaveBeenCalled();
  });

  it("exits with code 1 when BANK_ENCRYPTION_KEY is missing", async () => {
    delete process.env.BANK_ENCRYPTION_KEY;
    await expect(validateEnvironment()).rejects.toThrow("PROCESS_EXIT_1");
    expect(exitSpy).toHaveBeenCalledWith(1);
    const logged = errorSpy.mock.calls.flat().join("\n");
    expect(logged).toContain("BANK_ENCRYPTION_KEY");
  });

  it("exits with code 1 when BANK_ENCRYPTION_KEY is too short", async () => {
    process.env.BANK_ENCRYPTION_KEY = "abcd1234";
    await expect(validateEnvironment()).rejects.toThrow("PROCESS_EXIT_1");
    expect(exitSpy).toHaveBeenCalledWith(1);
    const logged = errorSpy.mock.calls.flat().join("\n");
    expect(logged).toContain("64 hex");
  });

  it("exits with code 1 when BANK_ENCRYPTION_KEY contains non-hex characters", async () => {
    process.env.BANK_ENCRYPTION_KEY = "z".repeat(64);
    await expect(validateEnvironment()).rejects.toThrow("PROCESS_EXIT_1");
    expect(exitSpy).toHaveBeenCalledWith(1);
    const logged = errorSpy.mock.calls.flat().join("\n");
    expect(logged).toContain("valid hex");
  });

  it("exits with code 1 when BANK_ENCRYPTION_KEY_VERSION is invalid", async () => {
    process.env.BANK_ENCRYPTION_KEY_VERSION = "bad version!";
    await expect(validateEnvironment()).rejects.toThrow("PROCESS_EXIT_1");
    expect(exitSpy).toHaveBeenCalledWith(1);
    const logged = errorSpy.mock.calls.flat().join("\n");
    expect(logged).toContain("BANK_ENCRYPTION_KEY_VERSION");
  });

  it("requires BANK_ENCRYPTION_KEY in production even if HR_PAYROLL_DISABLED=true", async () => {
    process.env.NODE_ENV = "production";
    process.env.HR_PAYROLL_DISABLED = "true";
    process.env.DATABASE_URL_TRUSTED = "postgresql://ssvm_trusted:pass@localhost:5432/ssvm_test";
    process.env.ACCESS_TOKEN_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----";
    process.env.ACCESS_TOKEN_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\nx\n-----END PUBLIC KEY-----";
    process.env.REFRESH_TOKEN_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----";
    process.env.REFRESH_TOKEN_PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\nx\n-----END PUBLIC KEY-----";
    process.env.RAZORPAY_KEY_ID = "rzp_live_123456";
    process.env.RAZORPAY_KEY_SECRET = "live_secret_123456";
    process.env.RAZORPAY_WEBHOOK_SECRET = "live_webhook_123456";
    process.env.REDIS_URL = "redis://localhost:6379";
    process.env.SENTRY_DSN = "https://example@sentry.io/1";
    process.env.AWS_S3_BUCKET = "ssvm-prod-bucket";
    delete process.env.BANK_ENCRYPTION_KEY;

    await expect(validateEnvironment()).rejects.toThrow("PROCESS_EXIT_1");
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
