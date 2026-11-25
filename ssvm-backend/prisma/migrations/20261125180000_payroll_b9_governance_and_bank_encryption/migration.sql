-- B9.1 & B9.2: Payroll Governance (designated second approver), SalaryAssignment change/decision reasons,
-- and EmployeeBankAccount AES-256-GCM encryption + approval workflow columns.

ALTER TABLE "schools"
  ADD COLUMN IF NOT EXISTS "designatedPayrollApproverId" TEXT,
  ADD COLUMN IF NOT EXISTS "designatedPayrollApproverSetAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "designatedPayrollApproverSetById" TEXT;

ALTER TABLE "salary_assignments"
  ADD COLUMN IF NOT EXISTS "changeReason" TEXT,
  ADD COLUMN IF NOT EXISTS "decisionReason" TEXT;

ALTER TABLE "employee_bank_accounts"
  ALTER COLUMN "accountNumber" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "accountNumberEncrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "accountLast4" TEXT,
  ADD COLUMN IF NOT EXISTS "encryptionKeyVersion" TEXT,
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  ADD COLUMN IF NOT EXISTS "changeReason" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedById" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectedById" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;

CREATE INDEX IF NOT EXISTS "employee_bank_accounts_schoolId_status_idx"
  ON "employee_bank_accounts"("schoolId", "status");
