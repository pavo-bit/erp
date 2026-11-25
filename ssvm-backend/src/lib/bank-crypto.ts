import crypto from "node:crypto";
import { getEnv } from "../config/env";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const KEY_BYTES = 32;

export class BankCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BankCryptoError";
  }
}

function parseHexKey(raw: string, label: string): Buffer {
  const trimmed = raw.trim();
  if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    throw new BankCryptoError(`${label} must be a 64-character hex string (32 bytes).`);
  }
  return Buffer.from(trimmed, "hex");
}

function resolveKeyring(): { activeVersion: string; keys: Map<string, Buffer> } {
  const keys = new Map<string, Buffer>();
  const activeVersion = (process.env.BANK_ENCRYPTION_KEY_VERSION || "v1").trim();
  if (!/^[a-zA-Z0-9_-]{1,16}$/.test(activeVersion)) {
    throw new BankCryptoError("BANK_ENCRYPTION_KEY_VERSION must be 1–16 alphanumeric characters.");
  }

  const primaryHex = process.env.BANK_ENCRYPTION_KEY;
  if (primaryHex) {
    keys.set(activeVersion, parseHexKey(primaryHex, "BANK_ENCRYPTION_KEY"));
  } else if (process.env.NODE_ENV !== "production" && getEnv().FIELD_ENCRYPTION_KEY) {
    keys.set(activeVersion, parseHexKey(getEnv().FIELD_ENCRYPTION_KEY, "FIELD_ENCRYPTION_KEY"));
  } else {
    throw new BankCryptoError("BANK_ENCRYPTION_KEY is required and not configured.");
  }

  // Optional rotated previous keys: "v0:<64-hex>,v1:<64-hex>"
  const previousRaw = process.env.BANK_ENCRYPTION_PREVIOUS_KEYS;
  if (previousRaw) {
    for (const entry of previousRaw.split(",")) {
      const idx = entry.indexOf(":");
      if (idx <= 0) continue;
      const ver = entry.slice(0, idx).trim();
      const hex = entry.slice(idx + 1).trim();
      if (ver && hex && !keys.has(ver)) {
        keys.set(ver, parseHexKey(hex, `BANK_ENCRYPTION_PREVIOUS_KEYS[${ver}]`));
      }
    }
  }

  return { activeVersion, keys };
}

export interface EncryptedBankAccountPayload {
  encrypted: string;
  keyVersion: string;
  last4: string;
}

export function encryptBankAccountNumber(accountNumber: string): EncryptedBankAccountPayload {
  const clean = String(accountNumber ?? "").trim();
  if (!/^[A-Za-z0-9]{6,34}$/.test(clean)) {
    throw new BankCryptoError("Bank account number must be 6–34 alphanumeric characters.");
  }

  const { activeVersion, keys } = resolveKeyring();
  const key = keys.get(activeVersion);
  if (!key || key.length !== KEY_BYTES) {
    throw new BankCryptoError("Active bank encryption key is missing or invalid.");
  }

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    encrypted: `${activeVersion}:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`,
    keyVersion: activeVersion,
    last4: clean.slice(-4),
  };
}

export function decryptBankAccountNumber(payload: string): string {
  const parts = String(payload ?? "").split(":");
  if (parts.length !== 4) {
    throw new BankCryptoError("Invalid encrypted bank account payload format.");
  }
  const [version, ivB64, tagB64, ctB64] = parts;
  const { keys } = resolveKeyring();
  const key = keys.get(version);
  if (!key) {
    throw new BankCryptoError(`Unknown bank encryption key version: ${version}`);
  }

  try {
    const iv = Buffer.from(ivB64, "base64");
    const tag = Buffer.from(tagB64, "base64");
    const ciphertext = Buffer.from(ctB64, "base64");
    if (iv.length !== IV_BYTES || tag.length !== 16 || ciphertext.length === 0) {
      throw new BankCryptoError("Malformed encrypted bank account payload.");
    }
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof BankCryptoError) throw error;
    throw new BankCryptoError("Failed to decrypt or authenticate bank account payload.");
  }
}

export function maskAccountLast4(last4: string | null | undefined): string {
  const clean = String(last4 ?? "").trim();
  if (!clean || clean.length < 4) return "****";
  return `******${clean.slice(-4)}`;
}
