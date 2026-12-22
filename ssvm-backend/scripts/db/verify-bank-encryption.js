#!/usr/bin/env node
"use strict";

/**
 * Pre-migration safety check for migration 20261125190000_drop_plaintext_bank_account_number.
 * Fails if `employee_bank_accounts` still has the legacy plaintext `accountNumber` column
 * with any non-null rows, preventing accidental data loss before `prisma migrate deploy`.
 */
const { PrismaClient } = require("@prisma/client");

async function checkBankEncryption(databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL or DIRECT_URL is required for verify-bank-encryption.");
  }
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const [tableRow] = await prisma.$queryRawUnsafe(
      `SELECT to_regclass('"employee_bank_accounts"')::text AS reg`,
    );
    if (!tableRow || !tableRow.reg) {
      console.log("Pre-check passed: employee_bank_accounts table does not exist yet.");
      return { ok: true, pendingPlaintextRows: 0 };
    }

    const [colRow] = await prisma.$queryRawUnsafe(
      `SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'employee_bank_accounts'
          AND column_name = 'accountNumber'
      ) AS "exists"`,
    );
    if (!colRow || !colRow.exists) {
      console.log("Pre-check passed: legacy plaintext accountNumber column is already dropped.");
      return { ok: true, pendingPlaintextRows: 0 };
    }

    const [countRow] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS cnt FROM "employee_bank_accounts" WHERE "accountNumber" IS NOT NULL`,
    );
    const cnt = Number(countRow?.cnt ?? 0);
    if (cnt > 0) {
      throw new Error(
        `Pre-check failed: employee_bank_accounts still has ${cnt} row(s) with non-null plaintext "accountNumber". ` +
          `Run "npx tsx scripts/backfill-bank-encryption.ts" before "prisma migrate deploy".`,
      );
    }

    console.log("Pre-check passed: employee_bank_accounts has no non-null plaintext accountNumber rows.");
    return { ok: true, pendingPlaintextRows: 0 };
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  checkBankEncryption()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}

module.exports = { checkBankEncryption };
