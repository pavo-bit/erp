-- B9.2: Drop legacy plaintext accountNumber column after AES-256-GCM encryption migration.
ALTER TABLE "employee_bank_accounts"
  DROP COLUMN IF EXISTS "accountNumber";
