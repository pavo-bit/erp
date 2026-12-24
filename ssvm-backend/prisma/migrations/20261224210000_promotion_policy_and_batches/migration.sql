-- Phase 3: Versioned PromotionPolicy, PromotionBatch, and PromotionDecision with strict PostgreSQL RLS.

CREATE TABLE IF NOT EXISTS "promotion_policies" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "curriculum" TEXT NOT NULL DEFAULT 'DEFAULT',
  "minimumPassingPercentage" DOUBLE PRECISION NOT NULL DEFAULT 33.0,
  "requireAllSubjectsPassed" BOOLEAN NOT NULL DEFAULT true,
  "requirePublishedResults" BOOLEAN NOT NULL DEFAULT true,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "promotion_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promotion_policies_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "promotion_policies_schoolId_curriculum_version_key"
  ON "promotion_policies"("schoolId", "curriculum", "version");
CREATE INDEX IF NOT EXISTS "promotion_policies_schoolId_isActive_idx"
  ON "promotion_policies"("schoolId", "isActive");

CREATE TABLE IF NOT EXISTS "promotion_batches" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "idempotencyKey" TEXT,
  "sourceSessionId" TEXT NOT NULL,
  "sourceClassId" TEXT NOT NULL,
  "sourceSectionId" TEXT,
  "sourceShiftId" TEXT,
  "targetSessionId" TEXT,
  "targetClassId" TEXT,
  "targetSectionId" TEXT,
  "targetShiftId" TEXT,
  "policyVersion" INTEGER NOT NULL DEFAULT 1,
  "policySnapshot" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "approverId" TEXT,
  "forceOverride" BOOLEAN NOT NULL DEFAULT false,
  "overrideReason" TEXT,
  "remarks" TEXT,
  "status" TEXT NOT NULL DEFAULT 'COMPLETED',
  "totalRequested" INTEGER NOT NULL DEFAULT 0,
  "promotedCount" INTEGER NOT NULL DEFAULT 0,
  "retainedCount" INTEGER NOT NULL DEFAULT 0,
  "graduatedCount" INTEGER NOT NULL DEFAULT 0,
  "transferredCount" INTEGER NOT NULL DEFAULT 0,
  "withdrawnCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "promotion_batches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promotion_batches_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "promotion_batches_schoolId_idempotencyKey_key"
  ON "promotion_batches"("schoolId", "idempotencyKey");
CREATE INDEX IF NOT EXISTS "promotion_batches_schoolId_createdAt_idx"
  ON "promotion_batches"("schoolId", "createdAt");

CREATE TABLE IF NOT EXISTS "promotion_decisions" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "sourceEnrollmentId" TEXT,
  "targetEnrollmentId" TEXT,
  "outcome" TEXT NOT NULL,
  "previousRollNo" TEXT,
  "newRollNo" TEXT,
  "overallPercentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "overallGpa" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "attendancePercentage" DOUBLE PRECISION,
  "attendanceStatus" TEXT NOT NULL DEFAULT 'No attendance data',
  "eligible" BOOLEAN NOT NULL DEFAULT true,
  "overridden" BOOLEAN NOT NULL DEFAULT false,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promotion_decisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promotion_decisions_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "promotion_decisions_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "promotion_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "promotion_decisions_schoolId_batchId_idx"
  ON "promotion_decisions"("schoolId", "batchId");
CREATE INDEX IF NOT EXISTS "promotion_decisions_studentId_idx"
  ON "promotion_decisions"("studentId");

ALTER TABLE "promotion_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "promotion_policies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "promotion_policies";
CREATE POLICY "school_isolation" ON "promotion_policies"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());

ALTER TABLE "promotion_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "promotion_batches" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "promotion_batches";
CREATE POLICY "school_isolation" ON "promotion_batches"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());

ALTER TABLE "promotion_decisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "promotion_decisions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "promotion_decisions";
CREATE POLICY "school_isolation" ON "promotion_decisions"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());
