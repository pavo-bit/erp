-- Block B5: Salary Component Catalogue & Bulk Assignment Import History
CREATE TABLE IF NOT EXISTS "salary_component_catalogue" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "calculation" TEXT NOT NULL,
  "defaultAmount" DECIMAL(14,2),
  "defaultPercentage" DECIMAL(7,4),
  "statutoryClassification" TEXT NOT NULL DEFAULT 'ALLOWANCE',
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "version" INTEGER NOT NULL DEFAULT 1,
  "effectiveFrom" DATE NOT NULL,
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "salary_component_catalogue_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "salary_component_catalogue_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "salary_component_catalogue_schoolId_code_version_key"
  ON "salary_component_catalogue"("schoolId", "code", "version");
CREATE INDEX IF NOT EXISTS "salary_component_catalogue_schoolId_isActive_idx"
  ON "salary_component_catalogue"("schoolId", "isActive");

CREATE TABLE IF NOT EXISTS "salary_bulk_imports" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "fileFormat" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PREVIEW',
  "totalRows" INTEGER NOT NULL DEFAULT 0,
  "validRows" INTEGER NOT NULL DEFAULT 0,
  "errorRows" INTEGER NOT NULL DEFAULT 0,
  "rowResults" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "createdAssignmentIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "createdById" TEXT NOT NULL,
  "committedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "salary_bulk_imports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "salary_bulk_imports_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "salary_bulk_imports_schoolId_createdAt_idx"
  ON "salary_bulk_imports"("schoolId", "createdAt");

ALTER TABLE "salary_component_catalogue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_component_catalogue" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "salary_component_catalogue";
CREATE POLICY "school_isolation" ON "salary_component_catalogue"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());

ALTER TABLE "salary_bulk_imports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_bulk_imports" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "salary_bulk_imports";
CREATE POLICY "school_isolation" ON "salary_bulk_imports"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());
