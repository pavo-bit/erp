import prisma, { runWithTenantDatabaseTransaction } from "../src/lib/prisma";
import { encryptBankAccountNumber } from "../src/lib/bank-crypto";

/**
 * PRE-DROP ONLY: Idempotent backfill script that must be executed BEFORE migration
 * `20261125190000_drop_plaintext_bank_account_number` drops `employee_bank_accounts.accountNumber`.
 * Encrypts any legacy plaintext `accountNumber` rows into `accountNumberEncrypted`,
 * `accountLast4`, and `encryptionKeyVersion`. Once `20261125190000` is applied, this script is a no-op.
 */
async function main() {
  const schools = await prisma.school.findMany({ select: { id: true } });
  let migrated = 0;

  for (const school of schools) {
    await runWithTenantDatabaseTransaction(school.id, async (tx) => {
      const hasPlainCol = await tx.$queryRawUnsafe<{ exists: boolean }[]>(
        `SELECT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'employee_bank_accounts' AND column_name = 'accountNumber'
        ) AS "exists"`,
      );
      if (!hasPlainCol[0]?.exists) return;

      const rows = await tx.$queryRawUnsafe<Array<{ id: string; accountNumber: string | null }>>(
        'SELECT "id", "accountNumber" FROM "employee_bank_accounts" WHERE "schoolId" = $1 AND "accountNumberEncrypted" IS NULL AND "accountNumber" IS NOT NULL FOR UPDATE',
        school.id,
      );
      for (const row of rows) {
        if (!row.accountNumber) continue;
        const payload = encryptBankAccountNumber(row.accountNumber);
        await tx.$executeRawUnsafe(
          'UPDATE "employee_bank_accounts" SET "accountNumberEncrypted" = $2, "accountLast4" = $3, "encryptionKeyVersion" = $4, "accountNumber" = NULL WHERE "id" = $1',
          row.id,
          payload.encrypted,
          payload.last4,
          payload.keyVersion,
        );
        migrated += 1;
      }
    });
  }

  console.log(`Bank account encryption backfill complete. Migrated rows: ${migrated}`);
}

main()
  .catch((err) => {
    console.error("Backfill failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
