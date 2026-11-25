import { describe, it, expect, afterEach } from "vitest";
import {
  BankCryptoError,
  decryptBankAccountNumber,
  encryptBankAccountNumber,
  maskAccountLast4,
} from "../../lib/bank-crypto";

describe("Bank Account AES-256-GCM Encryption (B9.2)", () => {
  const origEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("uses unique IV per encryption and round-trips plaintext", () => {
    process.env.BANK_ENCRYPTION_KEY = "a".repeat(64);
    process.env.BANK_ENCRYPTION_KEY_VERSION = "v1";

    const first = encryptBankAccountNumber("123456789012");
    const second = encryptBankAccountNumber("123456789012");

    expect(first.encrypted).not.toBe(second.encrypted);
    expect(first.keyVersion).toBe("v1");
    expect(first.last4).toBe("9012");
    expect(maskAccountLast4(first.last4)).toBe("******9012");
    expect(decryptBankAccountNumber(first.encrypted)).toBe("123456789012");
    expect(decryptBankAccountNumber(second.encrypted)).toBe("123456789012");
  });

  it("fails closed on tampered ciphertext, malformed payload, or wrong key", () => {
    process.env.BANK_ENCRYPTION_KEY = "b".repeat(64);
    const enc = encryptBankAccountNumber("987654321098");

    const parts = enc.encrypted.split(":");
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${Buffer.from("tampered").toString("base64")}`;
    expect(() => decryptBankAccountNumber(tampered)).toThrow(BankCryptoError);
    expect(() => decryptBankAccountNumber("invalid-format")).toThrow(BankCryptoError);

    process.env.BANK_ENCRYPTION_KEY = "c".repeat(64);
    expect(() => decryptBankAccountNumber(enc.encrypted)).toThrow(BankCryptoError);
  });

  it("fails closed in production when BANK_ENCRYPTION_KEY is missing", () => {
    delete process.env.BANK_ENCRYPTION_KEY;
    process.env.NODE_ENV = "production";
    expect(() => encryptBankAccountNumber("123456789012")).toThrow(BankCryptoError);
  });

  it("supports key rotation while decrypting prior key versions", () => {
    const oldKey = "1".repeat(64);
    const newKey = "2".repeat(64);

    process.env.BANK_ENCRYPTION_KEY = oldKey;
    process.env.BANK_ENCRYPTION_KEY_VERSION = "v1";
    const legacy = encryptBankAccountNumber("444455556666");

    process.env.BANK_ENCRYPTION_KEY = newKey;
    process.env.BANK_ENCRYPTION_KEY_VERSION = "v2";
    process.env.BANK_ENCRYPTION_PREVIOUS_KEYS = `v1:${oldKey}`;

    const rotated = encryptBankAccountNumber("777788889999");
    expect(rotated.keyVersion).toBe("v2");
    expect(decryptBankAccountNumber(legacy.encrypted)).toBe("444455556666");
    expect(decryptBankAccountNumber(rotated.encrypted)).toBe("777788889999");
  });
});
