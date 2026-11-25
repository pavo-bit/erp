-- Block B6: Dedicated School-Scoped Employee Bank Accounts with RLS
CREATE TABLE IF NOT EXISTS "employee_bank_accounts" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "beneficiaryName" TEXT NOT NULL,
  "bankName" TEXT,
  "accountNumber" TEXT NOT NULL,
  "ifscCode" TEXT NOT NULL,
  "accountType" TEXT NOT NULL DEFAULT 'SAVINGS',
  "isVerified" BOOLEAN NOT NULL DEFAULT FALSE,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "employee_bank_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_bank_accounts_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "employee_bank_accounts_schoolId_userId_key"
  ON "employee_bank_accounts"("schoolId", "userId");
CREATE INDEX IF NOT EXISTS "employee_bank_accounts_schoolId_idx"
  ON "employee_bank_accounts"("schoolId");

ALTER TABLE "employee_bank_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_bank_accounts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "employee_bank_accounts";
CREATE POLICY "school_isolation" ON "employee_bank_accounts"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());
