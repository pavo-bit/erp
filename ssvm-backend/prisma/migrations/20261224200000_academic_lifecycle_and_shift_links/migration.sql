-- Phase 2: Academic session lifecycle, class/section active flags, section shift link,
-- and database-level invariant ensuring at most one current AcademicSession per school.

ALTER TABLE "academic_sessions"
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closedById" TEXT;

ALTER TABLE "classes"
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "sections"
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "shiftId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sections_shiftId_fkey'
  ) THEN
    ALTER TABLE "sections"
      ADD CONSTRAINT "sections_shiftId_fkey"
      FOREIGN KEY ("shiftId") REFERENCES "school_shifts"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "sections_shiftId_idx" ON "sections"("shiftId");

CREATE UNIQUE INDEX IF NOT EXISTS "academic_sessions_one_current_per_school_idx"
  ON "academic_sessions"("schoolId")
  WHERE "isCurrent" = true;
