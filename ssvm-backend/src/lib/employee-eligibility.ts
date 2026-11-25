import { Prisma, Role } from "@prisma/client";

/**
 * Centralized employee eligibility policy for HR, Payroll, and Staff Attendance.
 * Reconciled against Prisma `enum Role`:
 * - Eligible: school-employed operational, academic, and administrative staff.
 * - Excluded: platform operators (SUPER_ADMIN), external CMS (WEBSITE_ADMIN),
 *   and non-employee community roles (PARENT, STUDENT, ALUMNI).
 *
 * Note: Employee eligibility for payroll/salary is distinct from who has permission
 * to manage payroll (ERP_ADMIN, HR, ACCOUNTANT).
 */
export const ELIGIBLE_EMPLOYEE_ROLES: readonly Role[] = [
  Role.ERP_ADMIN,
  Role.TEACHER,
  Role.ACCOUNTANT,
  Role.HR,
  Role.RECEPTIONIST,
  Role.ADMISSION_MANAGER,
  Role.LIBRARIAN,
  Role.ASSET_MANAGER,
  Role.CUSTOM_STAFF,
] as const;

export const EXCLUDED_EMPLOYEE_ROLES: readonly Role[] = [
  Role.SUPER_ADMIN,
  Role.WEBSITE_ADMIN,
  Role.PARENT,
  Role.STUDENT,
  Role.ALUMNI,
] as const;

const ELIGIBLE_ROLE_SET = new Set<string>(ELIGIBLE_EMPLOYEE_ROLES);

export function isEligibleEmployeeRole(role: string | null | undefined): boolean {
  if (!role) return false;
  return ELIGIBLE_ROLE_SET.has(role);
}

export class EmployeeEligibilityError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = "EmployeeEligibilityError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface ValidatedEmployeeRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  employeeId: string | null;
  department: string | null;
  schoolId: string | null;
  isActive: boolean;
}

/**
 * Validates inside the active school-scoped transaction that the target user:
 * 1. Exists and belongs to `schoolId`
 * 2. Is not soft-deleted (`deletedAt IS NULL`)
 * 3. Is active (`isActive = TRUE`)
 * 4. Holds an eligible employee role
 */
export async function assertEligibleEmployeeInTx(
  tx: Prisma.TransactionClient,
  schoolId: string,
  userId: string,
): Promise<ValidatedEmployeeRecord> {
  if (!userId || !userId.trim()) {
    throw new EmployeeEligibilityError("EMPLOYEE_NOT_FOUND", "Employee identifier is required.", 400);
  }

  const rows = await tx.$queryRawUnsafe<Array<ValidatedEmployeeRecord & { deletedAt: Date | null }>>(
    'SELECT "id", "name", "email", role::text AS "role", "employeeId", "department", "schoolId", "isActive", "deletedAt" FROM "users" WHERE "id" = $1 AND "schoolId" = $2 LIMIT 1',
    userId,
    schoolId,
  );

  const user = rows[0];
  if (!user || user.deletedAt !== null) {
    throw new EmployeeEligibilityError(
      "EMPLOYEE_NOT_FOUND",
      "Employee does not exist in this school.",
      404,
    );
  }

  if (!user.isActive) {
    throw new EmployeeEligibilityError(
      "EMPLOYEE_INACTIVE",
      "Inactive employees cannot receive salary assignments or payroll entries.",
      422,
    );
  }

  if (!isEligibleEmployeeRole(user.role)) {
    throw new EmployeeEligibilityError(
      "EMPLOYEE_ROLE_INELIGIBLE",
      `Role ${user.role} is not eligible for employee payroll.`,
      422,
    );
  }

  return user;
}
