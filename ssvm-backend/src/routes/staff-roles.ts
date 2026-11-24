import { Router, Response } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { authenticate, requireDirectRole, AuthRequest } from "../middleware/auth";
import { normalizeStaffPermissions } from "../lib/role-permissions";
import { createAuditLog } from "../lib/audit";

const router = Router();
router.use(authenticate, requireDirectRole("ERP_ADMIN"));

const SYSTEM_ROLES = [
  {
    roleKey: "ADMISSION_MANAGER",
    name: "Admission Manager",
    description: "Admissions, applicant processing, and approved student onboarding.",
    permissions: [
      "admissions.read", "admissions.create", "admissions.update", "admissions.approve",
      "students.read", "students.create", "students.update",
      "reception.read", "reception.create", "reception.update",
      "documents.read", "documents.create",
    ],
  },
  {
    roleKey: "LIBRARIAN",
    name: "Librarian",
    description: "Library catalogue, circulation, and library records.",
    permissions: ["library.read", "library.create", "library.update", "library.delete", "library.approve", "reports.read"],
  },
  {
    roleKey: "ASSET_MANAGER",
    name: "Asset Manager",
    description: "School assets, inventory, and assigned procurement operations.",
    permissions: [
      "inventory.read", "inventory.create", "inventory.update", "inventory.approve",
      "documents.read", "documents.create", "reports.read",
    ],
  },
] as const;

const roleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).optional().default(""),
  permissions: z.array(z.string()).max(150),
});

function roleKeyFor(name: string): string {
  const slug = name.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  return "CUSTOM_" + slug.slice(0, 48);
}

async function audit(schoolId: string, actorId: string, action: string, roleId: string, details: unknown, req: AuthRequest) {
  await createAuditLog({
    data: {
      schoolId,
      userId: actorId,
      action,
      entity: "PERMISSION_GROUP",
      entityId: roleId,
      details: details as any,
      ipAddress: req.ip || "Unknown",
    },
  });
}

async function ensureSystemRoles(schoolId: string) {
  for (const role of SYSTEM_ROLES) {
    await prisma.permissionGroup.upsert({
      where: { schoolId_roleKey: { schoolId, roleKey: role.roleKey } },
      create: {
        schoolId,
        roleKey: role.roleKey,
        name: role.name,
        description: role.description,
        permissions: [...role.permissions],
        isSystemRole: true,
        isActive: true,
      },
      update: {},
    });
  }
}

router.get("/", async (req: AuthRequest, res: Response) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });
  await ensureSystemRoles(schoolId);
  const roles = await prisma.permissionGroup.findMany({
    where: { schoolId, isActive: true },
    orderBy: [{ isSystemRole: "desc" }, { name: "asc" }],
    select: { id: true, name: true, roleKey: true, description: true, permissions: true, isSystemRole: true, isActive: true, _count: { select: { assignedUsers: true } } },
  });
  return res.json({ success: true, data: roles });
});

router.post("/", async (req: AuthRequest, res: Response) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.flatten() });
  const permissions = normalizeStaffPermissions(parsed.data.permissions);
  if (!permissions) return res.status(400).json({ success: false, error: "One or more permissions are not supported" });
  const roleKey = roleKeyFor(parsed.data.name);
  if (["CUSTOM_ERP_ADMIN", "CUSTOM_SUPER_ADMIN", "CUSTOM_ADMIN"].includes(roleKey)) {
    return res.status(400).json({ success: false, error: "That role name is reserved" });
  }
  const existing = await prisma.permissionGroup.findFirst({ where: { schoolId, OR: [{ name: parsed.data.name }, { roleKey }] } });
  if (existing) return res.status(409).json({ success: false, error: "A role with this name already exists" });
  const role = await prisma.permissionGroup.create({
    data: { schoolId, name: parsed.data.name, roleKey, description: parsed.data.description, permissions, isSystemRole: false, isActive: true },
    select: { id: true, name: true, roleKey: true, description: true, permissions: true, isSystemRole: true },
  });
  await audit(schoolId, req.user!.id, "ROLE_CREATED", role.id, { name: role.name, permissions }, req);
  return res.status(201).json({ success: true, data: role });
});

router.put("/:id", async (req: AuthRequest, res: Response) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.flatten() });
  const permissions = normalizeStaffPermissions(parsed.data.permissions);
  if (!permissions) return res.status(400).json({ success: false, error: "One or more permissions are not supported" });
  const existing = await prisma.permissionGroup.findFirst({ where: { id: String(req.params.id), schoolId } });
  if (!existing || !existing.isActive) return res.status(404).json({ success: false, error: "Role not found" });
  const duplicate = await prisma.permissionGroup.findFirst({ where: { schoolId, name: parsed.data.name, NOT: { id: existing.id } } });
  if (duplicate) return res.status(409).json({ success: false, error: "A role with this name already exists" });
  const role = await prisma.permissionGroup.update({
    where: { id: existing.id },
    data: { name: parsed.data.name, description: parsed.data.description, permissions },
    select: { id: true, name: true, roleKey: true, description: true, permissions: true, isSystemRole: true },
  });
  await audit(schoolId, req.user!.id, "ROLE_UPDATED", role.id, { before: existing.permissions, after: permissions }, req);
  return res.json({ success: true, data: role });
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId) return res.status(400).json({ success: false, error: "School context required" });
  const role = await prisma.permissionGroup.findFirst({ where: { id: String(req.params.id), schoolId } });
  if (!role) return res.status(404).json({ success: false, error: "Role not found" });
  if (role.isSystemRole) return res.status(409).json({ success: false, error: "Built-in roles cannot be deleted. You can edit their permissions." });
  const assignedCount = await prisma.user.count({ where: { schoolId, permissionGroupId: role.id } });
  if (assignedCount > 0) return res.status(409).json({ success: false, error: "Reassign or deactivate staff assigned to this role before deleting it." });
  await prisma.permissionGroup.update({ where: { id: role.id }, data: { isActive: false } });
  await audit(schoolId, req.user!.id, "ROLE_DELETED", role.id, { name: role.name }, req);
  return res.json({ success: true, message: "Role deleted" });
});

export default router;
