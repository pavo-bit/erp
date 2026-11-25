-- Block B2: Salary Assignment Maker-Checker Workflow & Revision Traceability
ALTER TABLE "salary_assignments"
  ALTER COLUMN "status" SET DEFAULT 'PENDING_APPROVAL',
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "previousAssignmentId" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedById" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectedById" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "supersededAt" TIMESTAMP(3);

-- Prevent concurrent duplicate pending/approved/active revisions on the same effective date
CREATE UNIQUE INDEX IF NOT EXISTS "salary_assignments_active_effective_key"
  ON "salary_assignments"("schoolId", "userId", "effectiveFrom")
  WHERE "status" IN ('PENDING_APPROVAL', 'APPROVED', 'ACTIVE');
