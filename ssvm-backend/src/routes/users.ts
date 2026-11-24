import { createAuditLog } from "../lib/audit";
import { Prisma, Role } from "@prisma/client";
import type { User as DbUser } from "@prisma/client";
import { Router, Response } from "express";
import { z } from "zod";
import crypto from "crypto";
import prisma from "../lib/prisma";
import { authenticate, requireDirectRole, AuthRequest, hashPassword } from "../middleware/auth";
import { parsePaginationParams, paginatedQuery } from "../lib/paginate";
import { mailService } from "../services/mail.service";
import { runWithTenantDatabaseTransaction } from "../lib/prisma";
import { requiresAdminAssistedPasswordReset } from "../lib/role-permissions";

const router = Router();

// Zod schemas for validation
export const ASSIGNABLE_ROLES: Record<string, readonly string[]> = {
  ERP_ADMIN: ["ADMISSION_MANAGER", "LIBRARIAN", "ASSET_MANAGER", "CUSTOM_STAFF"],
};
export function isLastSchoolAdminDemotion(targetRole: string, nextRole: string | undefined, activeAdminCount: number): boolean {
  return targetRole === "ERP_ADMIN" && nextRole !== undefined && nextRole !== "ERP_ADMIN" && activeAdminCount <= 1;
}

const createUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum(["ADMISSION_MANAGER", "LIBRARIAN", "ASSET_MANAGER", "CUSTOM_STAFF"]).optional(),
  permissionGroupId: z.string().min(1),
  phone: z.string().optional(),
  branchId: z.string().optional(),
  employeeId: z.string().optional(),
  department: z.string().optional(),
});

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  role: z.enum(["ADMISSION_MANAGER", "LIBRARIAN", "ASSET_MANAGER", "CUSTOM_STAFF"]).optional(),
  permissionGroupId: z.string().min(1).optional(),
  phone: z.string().optional(),
  branchId: z.string().optional(),
  employeeId: z.string().optional(),
  department: z.string().optional(),
});

// Helper to log audit trail
async function logAudit(schoolId: string, userId: string, action: string, entity: string, entityId: string, details: Record<string, unknown>, req: AuthRequest) {
  try {
    await createAuditLog({
      data: {
        schoolId,
        userId,
        action,
        entity,
        entityId: String(entityId),
        details: JSON.stringify({ ...details, userAgent: req.headers["user-agent"] }) ?? null,
        ipAddress: (req.ip as string) || "Unknown",
      },
    });
  } catch (error) {
    console.error("Failed to log audit:", error);
  }
}

function erpAdminPasswordSetupLink(token: string): string {
  const baseUrl = (process.env.ERP_ADMIN_URL || process.env.FRONTEND_URL || "http://localhost:3005").replace(/\/+$/, "");
  return `${baseUrl}/set-password?token=${encodeURIComponent(token)}`;
}
function generateTempPassword() { return crypto.randomBytes(32).toString("base64url"); }

function canAssignRole(assignerRole: string, targetRole: string): boolean {
  return (ASSIGNABLE_ROLES[assignerRole] || []).includes(targetRole);
}

function isProtectedAccount(user: Pick<DbUser, "role"> | null | undefined): boolean {
  return user?.role === "SUPER_ADMIN";
}

// GET /api/users - List all users
router.get("/", authenticate, requireDirectRole("ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    const { role, status, search } = req.query;
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });

    const filters: Prisma.UserWhereInput[] = [];
    if (typeof role === "string") filters.push({ role: role as Role });
    if (status === "active" || status === "inactive") filters.push({ isActive: status === "active" });

    const whereClause: Prisma.UserWhereInput = {
      schoolId,
      role: { notIn: [Role.ERP_ADMIN, Role.SUPER_ADMIN] },
      ...(typeof search === "string" && search.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: "insensitive" } },
              { email: { contains: search.trim(), mode: "insensitive" } },
              { employeeId: { contains: search.trim(), mode: "insensitive" } },
            ],
          }
        : {}),
      ...(filters.length ? { AND: filters } : {}),
    };

    const paginationParams = parsePaginationParams(req.query, ["name", "email", "createdAt"]);

    const result = await paginatedQuery<DbUser>(
      prisma.user,
      whereClause,
      undefined,
      paginationParams
    );

    // Filter sensitive info like passwordHash just in case, though select is better. But paginatedQuery doesn't support select yet. We should map it.
    const groups = await prisma.permissionGroup.findMany({
      where: { schoolId, id: { in: result.data.flatMap((user) => user.permissionGroupId ? [user.permissionGroupId] : []) } },
      select: { id: true, name: true, roleKey: true, isSystemRole: true },
    });
    const groupById = new Map(groups.map((group) => [group.id, group]));
    const safeData = result.data.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      permissionGroupId: u.permissionGroupId ?? null,
      permissionGroup: u.permissionGroupId ? groupById.get(u.permissionGroupId) ?? null : null,
      phone: u.phone,
      isActive: u.isActive,
      lastLogin: u.lastLogin,
      department: u.department,
      employeeId: u.employeeId,
      branchId: u.branchId,
      createdAt: u.createdAt,
    }));

    res.json({ success: true, data: safeData, pagination: result.pagination });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: "Failed to fetch users" });
  }
});

// POST /api/users - Create new user
router.post("/", authenticate, requireDirectRole("ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    if (["SUPER_ADMIN", "ERP_ADMIN", "ADMIN"].includes(String(req.body?.role || "").toUpperCase())) {
      return res.status(403).json({ success: false, error: "Protected administrator roles cannot be assigned to staff." });
    }
    const data = createUserSchema.parse(req.body);
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });
    const roleGroup = await prisma.permissionGroup.findFirst({
      where: { id: data.permissionGroupId, schoolId, isActive: true },
      select: { id: true, roleKey: true, name: true },
    });
    if (!roleGroup || !roleGroup.roleKey || !canAssignRole(req.user!.role, roleGroup.roleKey === "ADMISSION_MANAGER" ? "ADMISSION_MANAGER" : roleGroup.roleKey === "LIBRARIAN" ? "LIBRARIAN" : roleGroup.roleKey === "ASSET_MANAGER" ? "ASSET_MANAGER" : "CUSTOM_STAFF")) {
      return res.status(403).json({ success: false, error: "Select a valid staff role assigned to this school." });
    }
    const role: Role = (["ADMISSION_MANAGER", "LIBRARIAN", "ASSET_MANAGER"].includes(roleGroup.roleKey) ? roleGroup.roleKey : "CUSTOM_STAFF") as Role;

    const existingUser = await prisma.user.findUnique({ where: { email: data.email } });
    if (existingUser) {
      return res.status(400).json({ success: false, error: "Email already exists" });
    }

    // Until invitation delivery is configured, create a cryptographically random
    // one-time secret and never expose it through the API.
    const plainPassword = generateTempPassword();
    const hashedPassword = await hashPassword(plainPassword);

    const user = await prisma.user.create({
      data: {
        ...data,
        role,
        permissionGroupId: roleGroup.id,
        passwordHash: hashedPassword,
        schoolId,
        mustChangePassword: true,
      },
      select: { id: true, email: true, name: true, role: true }
    });

    // Issue a single-use setup link; plaintext random credentials are never returned or stored.
    const rawSetupToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawSetupToken).digest("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await tx.passwordSetupToken.create({
        data: { schoolId, userId: user.id, tokenHash, expiresAt, createdBy: req.user!.id },
      });
    });
    const setupLink = erpAdminPasswordSetupLink(rawSetupToken);
    await mailService.sendPasswordSetupEmail(user.email, setupLink);

    await logAudit(schoolId, req.user!.id, "USER_CREATED", "USER", user.id, { role: user.role, permissionGroupId: roleGroup.id, email: user.email }, req);

    res.status(201).json({ 
      success: true, 
      data: { 
        user, 
        message: "Staff account created. A one-time password setup link has been sent by email."
      } 
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: error.issues });
    }
    console.error(error);
    res.status(500).json({ success: false, error: "Failed to create user" });
  }
});

// PUT /api/users/:id - Edit user
router.put("/:id", authenticate, requireDirectRole("ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    if (["SUPER_ADMIN", "ERP_ADMIN", "ADMIN"].includes(String(req.body?.role || "").toUpperCase())) {
      return res.status(403).json({ success: false, error: "Protected administrator roles cannot be assigned to staff." });
    }
    const data = updateUserSchema.parse(req.body);
    const userId = String(req.params.id);
    if (!req.user!.schoolId) return res.status(400).json({ success: false, error: "School context required" });

    const oldUser = await prisma.user.findUnique({ where: { id: userId, schoolId: req.user!.schoolId } });
    if (!oldUser) return res.status(404).json({ success: false, error: "User not found" });
    if (oldUser.role === "ERP_ADMIN" && data.role) {
      const activeAdminCount = await prisma.user.count({ where: { schoolId: req.user!.schoolId, role: "ERP_ADMIN", isActive: true } });
      if (isLastSchoolAdminDemotion(oldUser.role, data.role, activeAdminCount)) return res.status(409).json({ success: false, error: "Cannot demote the last school administrator" });
    }
    if (oldUser.role === "SUPER_ADMIN" || oldUser.role === "ERP_ADMIN") return res.status(403).json({ success: false, error: "Protected administrator account" });
    let assignment: { permissionGroupId?: string; role?: Role } = {};
    if (data.permissionGroupId) {
      const group = await prisma.permissionGroup.findFirst({
        where: { id: data.permissionGroupId, schoolId: req.user!.schoolId, isActive: true },
        select: { id: true, roleKey: true },
      });
      if (!group?.roleKey) return res.status(400).json({ success: false, error: "Select a valid active staff role." });
      const targetRole: Role = (["ADMISSION_MANAGER", "LIBRARIAN", "ASSET_MANAGER"].includes(group.roleKey) ? group.roleKey : "CUSTOM_STAFF") as Role;
      if (!canAssignRole(req.user!.role, targetRole)) return res.status(403).json({ success: false, error: "Role is not assignable" });
      assignment = { permissionGroupId: group.id, role: targetRole };
    } else if (data.role) {
      return res.status(400).json({ success: false, error: "Assign a role from the role catalogue." });
    }
    const { permissionGroupId: _ignored, role: _legacyRole, ...profileData } = data;
    const user = await prisma.user.update({
      where: { id: userId, schoolId: req.user!.schoolId },
      data: { ...profileData, ...assignment },
      select: { id: true, name: true, role: true }
    });

    // Audit Trail
    if (oldUser.role !== user.role) {
      await logAudit(req.user!.schoolId, req.user!.id, "ROLE_CHANGED", "USER", user.id, { before: { role: oldUser.role }, after: { role: user.role } }, req);
    } else {
      await logAudit(req.user!.schoolId, req.user!.id, "USER_EDITED", "USER", user.id, { ...data, ...assignment }, req);
    }

    res.json({ success: true, data: user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: "Failed to update user" });
  }
});


// POST /api/users/:id/temporary-password - Create a random, one-time visible password.
// The value is returned exactly once to the ERP Admin and is never persisted in plaintext.
router.post("/:id/temporary-password", authenticate, requireDirectRole("ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });
    const existing = await prisma.user.findFirst({ where: { id: String(req.params.id), schoolId } });
    if (!existing || ["SUPER_ADMIN", "ERP_ADMIN"].includes(existing.role)) {
      return res.status(404).json({ success: false, error: "Staff account not found" });
    }
    if (!existing.permissionGroupId) return res.status(409).json({ success: false, error: "This user does not have an assigned staff role." });

    const temporaryPassword = crypto.randomBytes(18).toString("base64url");
    const passwordHash = await hashPassword(temporaryPassword);
    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await tx.user.update({
        where: { id: existing.id },
        data: { passwordHash, mustChangePassword: true, passwordChangedAt: new Date() },
      });
      await tx.passwordSetupToken.updateMany({
        where: { userId: existing.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.refreshToken.updateMany({
        where: { userId: existing.id, isRevoked: false },
        data: { revokedAt: new Date(), isRevoked: true },
      });
      await tx.userSession.updateMany({ where: { userId: existing.id, isActive: true }, data: { isActive: false } });
    });

    await logAudit(schoolId, req.user!.id, "TEMPORARY_PASSWORD_ISSUED", "USER", existing.id, { issuedBy: req.user!.email, requiresChange: true }, req);
    return res.json({ success: true, data: { userId: existing.id, temporaryPassword, mustChangePassword: true }, message: "Temporary password generated. It will not be shown again." });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, error: "Failed to generate temporary password" });
  }
});

// PUT /api/users/:id/status - Disable/Enable User
router.put("/:id/status", authenticate, requireDirectRole("ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    const { isActive } = req.body;
    if (typeof isActive !== "boolean") return res.status(400).json({ success: false, error: "isActive must be a boolean" });
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });

    const target = await prisma.user.findFirst({ where: { id: String(req.params.id), schoolId } });
    if (!target) return res.status(404).json({ success: false, error: "User not found" });
    if (target.id === req.user!.id || target.role === "SUPER_ADMIN" || target.role === "ERP_ADMIN") return res.status(403).json({ success: false, error: "Protected administrator account" });
    const user = await prisma.user.update({
      where: { id: String(req.params.id) },
      data: { isActive },
      select: { id: true, email: true, isActive: true }
    });

    await logAudit(schoolId, req.user!.id, isActive ? "ACCOUNT_ENABLED" : "ACCOUNT_DISABLED", "USER", user.id, { isActive }, req);

    res.json({ success: true, data: user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: "Failed to change user status" });
  }
});

// PUT /api/users/:id/reset-password - Issue a secure password setup token
router.put("/:id/reset-password", authenticate, requireDirectRole("ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });

    const existing = await prisma.user.findUnique({ where: { id: String(req.params.id), schoolId } });
    if (!existing) return res.status(404).json({ success: false, error: "User not found" });
    if (isProtectedAccount(existing)) {
      return res.status(403).json({ success: false, error: "Protected account cannot be modified" });
    }
    if (existing.role === "SUPER_ADMIN" || existing.role === "ERP_ADMIN" ||
        !requiresAdminAssistedPasswordReset(existing.role, existing.permissionGroupId)) {
      return res.status(404).json({ success: false, error: "Staff account not found" });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await tx.passwordSetupToken.updateMany({
        where: { userId: existing.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.passwordSetupToken.create({
        data: { schoolId, userId: existing.id, tokenHash, expiresAt, createdBy: req.user!.id },
      });
      await tx.user.update({
        where: { id: existing.id },
        data: { mustChangePassword: true, passwordChangedAt: new Date() },
      });
      await tx.refreshToken.updateMany({
        where: { userId: existing.id, isRevoked: false },
        data: { revokedAt: new Date(), isRevoked: true },
      });
      await tx.userSession.updateMany({
        where: { userId: existing.id, isActive: true },
        data: { isActive: false },
      });
    });

    const link = erpAdminPasswordSetupLink(rawToken);
    await mailService.sendPasswordSetupEmail(existing.email, link);

    await logAudit(schoolId, req.user!.id, "PASSWORD_RESET", "USER", existing.id, { resetBy: req.user!.email }, req);

    res.json({
      success: true,
      data: { userId: existing.id },
      message: "Password reset. Password setup link sent to the user's email."
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: "Failed to reset password" });
  }
});

// POST /api/users/:id/password-setup - Issue a password setup token
router.post("/:id/password-setup", authenticate, requireDirectRole("SUPER_ADMIN", "ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === "SUPER_ADMIN"
      ? (req.body?.schoolId || req.query?.schoolId)
      : req.user!.schoolId;
    if (!schoolId || typeof schoolId !== "string") {
      return res.status(400).json({ success: false, error: "Explicit target schoolId is required" });
    }

    const existing = await prisma.user.findUnique({ where: { id: String(req.params.id), schoolId } });
    if (!existing) return res.status(404).json({ success: false, error: "User not found" });

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
      await tx.passwordSetupToken.updateMany({
        where: { userId: existing.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.passwordSetupToken.create({
        data: { schoolId, userId: existing.id, tokenHash, expiresAt, createdBy: req.user!.id },
      });
      await tx.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });

    const link = erpAdminPasswordSetupLink(rawToken);
    await mailService.sendPasswordSetupEmail(existing.email, link);

    res.status(201).json({ success: true, message: "Password setup link sent" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: "Failed to issue password setup token" });
  }
});

// POST /api/users/:id/password-setup/resend
router.post("/:id/password-setup/resend", authenticate, requireDirectRole("SUPER_ADMIN", "ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  const schoolId = req.user!.role === "SUPER_ADMIN"
    ? (req.body?.schoolId || req.query?.schoolId)
    : req.user!.schoolId;
  if (!schoolId || typeof schoolId !== "string") {
    return res.status(400).json({ success: false, error: "Explicit target schoolId is required" });
  }
  const existing = await prisma.user.findUnique({ where: { id: String(req.params.id), schoolId } });
  if (!existing) return res.status(404).json({ success: false, error: "User not found" });

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  // Revoke all existing and issue a new one — inside tenant transaction for RLS
  await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
    await tx.passwordSetupToken.updateMany({
      where: { userId: existing.id, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await tx.passwordSetupToken.create({
      data: {
        schoolId,
        userId: existing.id,
        tokenHash,
        expiresAt,
        createdBy: req.user!.id,
      },
    });
  });

  const link = erpAdminPasswordSetupLink(rawToken);
  await mailService.sendPasswordSetupEmail(existing.email, link);

  res.status(201).json({ success: true, message: "Password setup link resent" });
});

// POST /api/users/:id/password-setup/revoke
router.post("/:id/password-setup/revoke", authenticate, requireDirectRole("SUPER_ADMIN", "ERP_ADMIN"), async (req: AuthRequest, res: Response) => {
  const schoolId = req.user!.role === "SUPER_ADMIN"
    ? (req.body?.schoolId || req.query?.schoolId)
    : req.user!.schoolId;
  if (!schoolId || typeof schoolId !== "string") {
    return res.status(400).json({ success: false, error: "Explicit target schoolId is required" });
  }
  const existing = await prisma.user.findUnique({ where: { id: String(req.params.id), schoolId } });
  if (!existing) return res.status(404).json({ success: false, error: "User not found" });

  await runWithTenantDatabaseTransaction(schoolId, async (tx) => {
    await tx.passwordSetupToken.updateMany({
      where: { userId: existing.id, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });

  res.json({ success: true, message: "Password setup tokens revoked" });
});

export default router;
