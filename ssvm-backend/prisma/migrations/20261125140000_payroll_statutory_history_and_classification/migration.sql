-- Block B3: Statutory Component Classification, Rule Version History & Run Snapshot
ALTER TABLE "salary_components"
  ADD COLUMN IF NOT EXISTS "statutoryClassification" TEXT NOT NULL DEFAULT 'ALLOWANCE';

ALTER TABLE "payroll_runs"
  ADD COLUMN IF NOT EXISTS "statutorySnapshot" JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "payroll_statutory_settings"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "effectiveFrom" DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS "approvedById" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "payroll_statutory_setting_history" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL,
  "config" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "effectiveFrom" DATE NOT NULL,
  "version" INTEGER NOT NULL,
  "editedById" TEXT NOT NULL,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payroll_statutory_setting_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_statutory_setting_history_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "payroll_statutory_setting_history_schoolId_code_version_key"
  ON "payroll_statutory_setting_history"("schoolId", "code", "version");
CREATE INDEX IF NOT EXISTS "payroll_statutory_setting_history_schoolId_code_effectiveFrom_idx"
  ON "payroll_statutory_setting_history"("schoolId", "code", "effectiveFrom");

ALTER TABLE "payroll_statutory_setting_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_statutory_setting_history" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "payroll_statutory_setting_history";
CREATE POLICY "school_isolation" ON "payroll_statutory_setting_history"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());
