import { Response, NextFunction } from "express";
import { AuthRequest } from "../middleware/auth";
import prisma from "./prisma";
import { wrongPortalDenialsTotal } from "../middleware/metrics";

export const PAYROLL_PERMISSIONS = [
  "PAYROLL_VIEW",
  "PAYROLL_COMPONENT_MANAGE",
  "PAYROLL_ASSIGNMENT_CREATE",
  "SALARY_APPROVE",
  "PAYROLL_RUN_CREATE",
  "PAYROLL_APPROVE",
  "PAYROLL_DISBURSE",
  "PAYROLL_BANK_DETAILS_VIEW",
  "PAYROLL_BANK_DETAILS_EDIT",
  "PAYROLL_EXPORT",
  "STAFF_ATTENDANCE_MANAGE",
  "STAFF_LEAVE_MANAGE",
  "STAFF_LEAVE_APPROVE",
] as const;

export type PayrollPermission = (typeof PAYROLL_PERMISSIONS)[number];

export const PAYROLL_PERMISSION_SET = new Set<string>(PAYROLL_PERMISSIONS);

const DEFAULT_ROLE_PERMISSIONS: Record<string, readonly PayrollPermission[]> = {
  ERP_ADMIN: PAYROLL_PERMISSIONS,
  HR: [
    "PAYROLL_VIEW",
    "PAYROLL_COMPONENT_MANAGE",
    "PAYROLL_ASSIGNMENT_CREATE",
    "PAYROLL_RUN_CREATE",
    "PAYROLL_BANK_DETAILS_VIEW",
    "PAYROLL_BANK_DETAILS_EDIT",
    "STAFF_ATTENDANCE_MANAGE",
    "STAFF_LEAVE_MANAGE",
    "STAFF_LEAVE_APPROVE",
  ],
  ACCOUNTANT: [
    "PAYROLL_VIEW",
    "PAYROLL_COMPONENT_MANAGE",
    "PAYROLL_ASSIGNMENT_CREATE",
    "PAYROLL_RUN_CREATE",
    "PAYROLL_BANK_DETAILS_VIEW",
    "PAYROLL_BANK_DETAILS_EDIT",
    "PAYROLL_EXPORT",
  ],
};

const SENSITIVE_APPROVAL_PERMISSIONS = new Set<PayrollPermission>([
  "SALARY_APPROVE",
  "PAYROLL_APPROVE",
  "PAYROLL_DISBURSE",
]);

/**
 * Resolves the effective payroll permission set for a user.
 * - SUPER_ADMIN never receives school-level maker-checker approval/disbursement bypass.
 * - If `permissionGroupId` is assigned, only explicit group permissions apply (fail-closed).
 * - Otherwise default school role mapping applies.
 */
export function resolvePayrollPermissions(user: {
  role: string;
  permissionGroupId?: string | null;
  permissionGroup?: { permissions: string[]; isActive: boolean; schoolId: string | null } | null;
  schoolId?: string | null;
}): PayrollPermission[] {
  if (user.role === "SUPER_ADMIN") return [];

  if (user.permissionGroupId) {
    const group = user.permissionGroup;
    if (!group || !group.isActive || (group.schoolId && group.schoolId !== user.schoolId)) {
      return [];
    }
    const granted = new Set<PayrollPermission>();
    for (const perm of group.permissions) {
      if (PAYROLL_PERMISSION_SET.has(perm)) {
        granted.add(perm as PayrollPermission);
      } else if (perm === "hr_payroll.*" || perm === "hr_payroll.manage") {
        for (const p of PAYROLL_PERMISSIONS) granted.add(p);
      } else if (perm === "hr_payroll.read") {
        granted.add("PAYROLL_VIEW");
      } else if (perm === "hr_payroll.create") {
        granted.add("PAYROLL_ASSIGNMENT_CREATE");
        granted.add("PAYROLL_RUN_CREATE");
        granted.add("STAFF_ATTENDANCE_MANAGE");
        granted.add("STAFF_LEAVE_MANAGE");
      } else if (perm === "hr_payroll.update") {
        granted.add("PAYROLL_COMPONENT_MANAGE");
        granted.add("PAYROLL_BANK_DETAILS_EDIT");
      } else if (perm === "hr_payroll.approve") {
        granted.add("SALARY_APPROVE");
        granted.add("PAYROLL_APPROVE");
        granted.add("STAFF_LEAVE_APPROVE");
      } else if (perm === "hr_payroll.export") {
        granted.add("PAYROLL_EXPORT");
      }
    }
    return Array.from(granted);
  }

  return [...(DEFAULT_ROLE_PERMISSIONS[user.role] ?? [])];
}

export function hasPayrollPermission(
  user: AuthRequest["user"],
  required: PayrollPermission,
): boolean {
  if (!user) return false;
  return resolvePayrollPermissions(user).includes(required);
}

/**
 * Express middleware enforcing granular payroll/HR capabilities on the backend.
 * Enforces MFA verification on approval/disbursement when the user has 2FA enabled.
 */
export function requirePayrollPermission(...requiredAny: PayrollPermission[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ success: false, error: "Not authenticated" });
      return;
    }

    if (req.user.role === "SUPER_ADMIN") {
      wrongPortalDenialsTotal.inc();
      res.status(403).json({
        success: false,
        error: "Super Admin cannot perform or bypass school payroll operations.",
        code: "PAYROLL_PLATFORM_FORBIDDEN",
      });
      return;
    }

    const granted = resolvePayrollPermissions(req.user);
    let matched = requiredAny.find((perm) => granted.includes(perm));
    if (
      !matched &&
      req.user.schoolId &&
      requiredAny.some((p) => p === "SALARY_APPROVE" || p === "PAYROLL_APPROVE")
    ) {
      const school = await prisma.school.findUnique({
        where: { id: req.user.schoolId },
        select: { designatedPayrollApproverId: true },
      });
      if (school?.designatedPayrollApproverId === req.user.id) {
        matched = requiredAny.find((p) => p === "SALARY_APPROVE" || p === "PAYROLL_APPROVE");
      }
    }
    if (!matched) {
      wrongPortalDenialsTotal.inc();
      res.status(403).json({
        success: false,
        error: `Forbidden — requires permission: ${requiredAny.join(" or ")}`,
        code: "PAYROLL_PERMISSION_DENIED",
      });
      return;
    }

    if (SENSITIVE_APPROVAL_PERMISSIONS.has(matched)) {
      const dbUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { twoFactorEnabled: true, isActive: true, deletedAt: true },
      });
      if (!dbUser || !dbUser.isActive || dbUser.deletedAt !== null) {
        res.status(403).json({ success: false, error: "Approver account is inactive." });
        return;
      }
      if (dbUser.twoFactorEnabled && req.user.mfaVerified !== true) {
        res.status(403).json({
          success: false,
          error: "MFA verification is required to approve or disburse payroll.",
          code: "MFA_VERIFICATION_REQUIRED",
        });
        return;
      }
    }

    next();
  };
}
