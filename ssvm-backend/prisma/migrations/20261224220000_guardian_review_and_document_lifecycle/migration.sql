-- Phase 4: GuardianMatchReview (multi-signal ambiguity review) and Document lifecycle metadata.

ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "checksumSha256" TEXT,
  ADD COLUMN IF NOT EXISTS "mimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "fileSizeBytes" INTEGER,
  ADD COLUMN IF NOT EXISTS "storageKey" TEXT,
  ADD COLUMN IF NOT EXISTS "previousDocumentId" TEXT,
  ADD COLUMN IF NOT EXISTS "isLatest" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "documents_previousDocumentId_idx" ON "documents"("previousDocumentId");

CREATE TABLE IF NOT EXISTS "guardian_match_reviews" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "newGuardianId" TEXT NOT NULL,
  "candidateGuardianId" TEXT NOT NULL,
  "matchedPhone" TEXT NOT NULL,
  "signals" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "resolutionNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "guardian_match_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "guardian_match_reviews_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "guardian_match_reviews_schoolId_status_idx"
  ON "guardian_match_reviews"("schoolId", "status");
CREATE INDEX IF NOT EXISTS "guardian_match_reviews_studentId_idx"
  ON "guardian_match_reviews"("studentId");

ALTER TABLE "guardian_match_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "guardian_match_reviews" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "guardian_match_reviews";
CREATE POLICY "school_isolation" ON "guardian_match_reviews"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());
