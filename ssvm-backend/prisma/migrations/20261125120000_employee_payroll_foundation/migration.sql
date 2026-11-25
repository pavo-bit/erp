-- Employee-wide payroll foundations with school-scoped row-level security.
CREATE TABLE "salary_assignments" (
  "id" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "userId" TEXT NOT NULL,
  "effectiveFrom" DATE NOT NULL, "effectiveTo" DATE,
  "basicPay" DECIMAL(14,2) NOT NULL, "payFrequency" TEXT NOT NULL DEFAULT 'MONTHLY',
  "currencyCode" TEXT NOT NULL DEFAULT 'INR', "calendarCode" TEXT NOT NULL DEFAULT 'SCHOOL',
  "statutoryProfile" JSONB NOT NULL DEFAULT '{}'::jsonb, "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "salary_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "salary_assignments_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "salary_assignments_schoolId_userId_effectiveFrom_idx" ON "salary_assignments"("schoolId","userId","effectiveFrom");
CREATE INDEX "salary_assignments_schoolId_status_idx" ON "salary_assignments"("schoolId","status");

CREATE TABLE "salary_components" (
  "id" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "assignmentId" TEXT NOT NULL,
  "code" TEXT NOT NULL, "name" TEXT NOT NULL, "kind" TEXT NOT NULL, "calculation" TEXT NOT NULL,
  "amount" DECIMAL(14,2), "percentage" DECIMAL(7,4), "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "sortOrder" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "salary_components_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "salary_components_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "salary_components_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "salary_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "salary_components_assignmentId_code_key" ON "salary_components"("assignmentId","code");
CREATE INDEX "salary_components_schoolId_code_idx" ON "salary_components"("schoolId","code");

CREATE TABLE "payroll_runs" (
  "id" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "month" INTEGER NOT NULL, "year" INTEGER NOT NULL,
  "periodStart" DATE NOT NULL, "periodEnd" DATE NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "totalGross" DECIMAL(14,2) NOT NULL DEFAULT 0, "totalDeductions" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "totalNet" DECIMAL(14,2) NOT NULL DEFAULT 0, "createdById" TEXT NOT NULL, "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3), "lockedById" TEXT, "lockedAt" TIMESTAMP(3),
  "paidById" TEXT, "paidAt" TIMESTAMP(3), "paymentMode" TEXT, "paymentReference" TEXT,
  "ledgerTransactionId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_runs_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "payroll_runs_schoolId_year_month_key" ON "payroll_runs"("schoolId","year","month");
CREATE INDEX "payroll_runs_schoolId_status_idx" ON "payroll_runs"("schoolId","status");

CREATE TABLE "payroll_items" (
  "id" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "runId" TEXT NOT NULL, "userId" TEXT NOT NULL,
  "employeeNameSnapshot" TEXT NOT NULL, "employeeIdSnapshot" TEXT, "employeeRoleSnapshot" TEXT NOT NULL,
  "basicPay" DECIMAL(14,2) NOT NULL, "grossEarnings" DECIMAL(14,2) NOT NULL,
  "statutoryDeductions" DECIMAL(14,2) NOT NULL, "otherDeductions" DECIMAL(14,2) NOT NULL,
  "netPay" DECIMAL(14,2) NOT NULL, "scheduledUnits" DECIMAL(10,2) NOT NULL,
  "unpaidUnits" DECIMAL(10,2) NOT NULL, "componentSnapshot" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "employerContributions" JSONB NOT NULL DEFAULT '{}'::jsonb, "salaryAssignmentIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payroll_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_items_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "payroll_items_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "payroll_items_runId_userId_key" ON "payroll_items"("runId","userId");
CREATE INDEX "payroll_items_schoolId_userId_idx" ON "payroll_items"("schoolId","userId");

CREATE TABLE "payroll_calendar_days" (
  "id" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "calendarCode" TEXT NOT NULL,
  "date" DATE NOT NULL, "dayType" TEXT NOT NULL, "scheduledUnits" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "isPaid" BOOLEAN NOT NULL DEFAULT FALSE, "note" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payroll_calendar_days_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_calendar_days_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "payroll_calendar_days_schoolId_calendarCode_date_key" ON "payroll_calendar_days"("schoolId","calendarCode","date");
CREATE INDEX "payroll_calendar_days_schoolId_date_idx" ON "payroll_calendar_days"("schoolId","date");

CREATE TABLE "payroll_absences" (
  "id" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "userId" TEXT NOT NULL, "date" DATE NOT NULL,
  "units" DECIMAL(10,2) NOT NULL, "isPaid" BOOLEAN NOT NULL DEFAULT FALSE, "notes" TEXT,
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payroll_absences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_absences_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "payroll_absences_schoolId_userId_date_key" ON "payroll_absences"("schoolId","userId","date");
CREATE INDEX "payroll_absences_schoolId_date_idx" ON "payroll_absences"("schoolId","date");

CREATE TABLE "payroll_statutory_settings" (
  "id" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "code" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT FALSE, "config" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "updatedById" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payroll_statutory_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_statutory_settings_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "payroll_statutory_settings_schoolId_code_key" ON "payroll_statutory_settings"("schoolId","code");

ALTER TABLE "salary_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_assignments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_isolation" ON "salary_assignments" FOR ALL USING ("schoolId" = current_tenant_id()) WITH CHECK ("schoolId" = current_tenant_id());
ALTER TABLE "salary_components" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_components" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_isolation" ON "salary_components" FOR ALL USING ("schoolId" = current_tenant_id()) WITH CHECK ("schoolId" = current_tenant_id());
ALTER TABLE "payroll_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_isolation" ON "payroll_runs" FOR ALL USING ("schoolId" = current_tenant_id()) WITH CHECK ("schoolId" = current_tenant_id());
ALTER TABLE "payroll_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_isolation" ON "payroll_items" FOR ALL USING ("schoolId" = current_tenant_id()) WITH CHECK ("schoolId" = current_tenant_id());
ALTER TABLE "payroll_calendar_days" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_calendar_days" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_isolation" ON "payroll_calendar_days" FOR ALL USING ("schoolId" = current_tenant_id()) WITH CHECK ("schoolId" = current_tenant_id());
ALTER TABLE "payroll_absences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_absences" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_isolation" ON "payroll_absences" FOR ALL USING ("schoolId" = current_tenant_id()) WITH CHECK ("schoolId" = current_tenant_id());
ALTER TABLE "payroll_statutory_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_statutory_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_isolation" ON "payroll_statutory_settings" FOR ALL USING ("schoolId" = current_tenant_id()) WITH CHECK ("schoolId" = current_tenant_id());
