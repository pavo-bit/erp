-- Record the origin of each LOP adjustment and link approved leave imports for auditability.
ALTER TABLE "payroll_absences"
  ADD COLUMN "source" TEXT NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "leaveRequestId" TEXT;
CREATE INDEX "payroll_absences_schoolId_source_idx" ON "payroll_absences"("schoolId","source");
