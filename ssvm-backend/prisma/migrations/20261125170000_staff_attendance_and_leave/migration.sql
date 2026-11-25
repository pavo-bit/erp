-- Block B7: Non-Teaching & Shared Employee Attendance, Leave Requests & Leave Balances with RLS
CREATE TABLE IF NOT EXISTS "employee_attendance" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "status" TEXT NOT NULL,
  "checkInAt" TIMESTAMP(3),
  "checkOutAt" TIMESTAMP(3),
  "units" DECIMAL(10,2) NOT NULL DEFAULT 1,
  "remarks" TEXT,
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "leaveRequestId" TEXT,
  "recordedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "employee_attendance_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_attendance_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "employee_attendance_schoolId_userId_date_key"
  ON "employee_attendance"("schoolId", "userId", "date");
CREATE INDEX IF NOT EXISTS "employee_attendance_schoolId_date_idx"
  ON "employee_attendance"("schoolId", "date");

CREATE TABLE IF NOT EXISTS "employee_leave_requests" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "leaveType" TEXT NOT NULL,
  "isPaid" BOOLEAN NOT NULL DEFAULT TRUE,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "totalDays" DECIMAL(10,2) NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "rejectionReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "employee_leave_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_leave_requests_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "employee_leave_requests_schoolId_userId_status_idx"
  ON "employee_leave_requests"("schoolId", "userId", "status");

CREATE TABLE IF NOT EXISTS "employee_leave_balances" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "leaveType" TEXT NOT NULL,
  "allocated" DECIMAL(10,2) NOT NULL,
  "used" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "employee_leave_balances_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_leave_balances_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "employee_leave_balances_schoolId_userId_year_leaveType_key"
  ON "employee_leave_balances"("schoolId", "userId", "year", "leaveType");
CREATE INDEX IF NOT EXISTS "employee_leave_balances_schoolId_userId_idx"
  ON "employee_leave_balances"("schoolId", "userId");

ALTER TABLE "employee_attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_attendance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "employee_attendance";
CREATE POLICY "school_isolation" ON "employee_attendance"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());

ALTER TABLE "employee_leave_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_leave_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "employee_leave_requests";
CREATE POLICY "school_isolation" ON "employee_leave_requests"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());

ALTER TABLE "employee_leave_balances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_leave_balances" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_isolation" ON "employee_leave_balances";
CREATE POLICY "school_isolation" ON "employee_leave_balances"
  FOR ALL USING ("schoolId" = current_tenant_id())
  WITH CHECK ("schoolId" = current_tenant_id());
