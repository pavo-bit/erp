-- Align payroll updatedAt/effectiveFrom defaults and truncated index name with schema.prisma
ALTER TABLE "employee_attendance" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "employee_bank_accounts" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "employee_leave_balances" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "employee_leave_requests" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "payroll_statutory_settings" ALTER COLUMN "effectiveFrom" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "salary_component_catalogue" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER INDEX "payroll_statutory_setting_history_schoolId_code_effectiveFrom_i" RENAME TO "payroll_statutory_setting_history_schoolId_code_effectiveFr_idx";
