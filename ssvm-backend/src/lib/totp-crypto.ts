import crypto from "crypto";
import { getEnv } from "../config/env";

const VERSION = "v1";

/**
 * Resolve the 32-byte AES key used to encrypt TOTP secrets and hash recovery codes.
 * Production requires TWO_FACTOR_ENCRYPTION_KEY. In non-production environments we
 * derive a deterministic key from FIELD_ENCRYPTION_KEY so tests/dev still work.
 */
function getKey(): Buffer {
  const env = getEnv();
  let hex = env.TWO_FACTOR_ENCRYPTION_KEY;
  if (!hex) {
    if (env.NODE_ENV === "production") {
      throw new Error("TWO_FACTOR_ENCRYPTION_KEY is required in production");
    }
    hex = crypto.createHash("sha256").update(`totp-crypto-fallback:${env.FIELD_ENCRYPTION_KEY || ""}`).digest("hex");
  }
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("TWO_FACTOR_ENCRYPTION_KEY must be exactly 64 hex characters");
  }
  return Buffer.from(hex, "hex");
}

export function encryptTotpSecret(secret: string): string {
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

export function decryptTotpSecret(value: string | null | undefined): string {
  if (!value) throw new Error("Missing TOTP secret");
  if (!value.startsWith(`${VERSION}:`)) {
    // Legacy plaintext secret. Only allowed outside production for migration.
    if (getEnv().NODE_ENV === "production") {
      throw new Error("Unencrypted TOTP secret is not allowed in production");
    }
    return value;
  }
  const parts = value.split(":");
  if (parts.length !== 4) throw new Error("Invalid TOTP secret envelope");
  const iv = Buffer.from(parts[1], "base64");
  const tag = Buffer.from(parts[2], "base64");
  const ciphertext = Buffer.from(parts[3], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString("utf8");
}

export function isEncryptedTotpSecret(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(`${VERSION}:`);
}

export function hashRecoveryCode(code: string): string {
  const key = getKey();
  return crypto.createHmac("sha256", key).update(code).digest("hex");
}

export function verifyRecoveryCodeHash(code: string, storedHash: string): boolean {
  try {
    const expected = Buffer.from(hashRecoveryCode(code), "hex");
    const supplied = Buffer.from(storedHash, "hex");
    return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
  } catch {
    return false;
  }
}