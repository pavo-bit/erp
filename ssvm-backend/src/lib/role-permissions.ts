import { PAYROLL_PERMISSION_SET } from "./payroll-permissions";

/**
 * Server-side permission contract for school staff roles.
 * Each permission is stored as "<module>.<action>" in PermissionGroup.permissions.
 * ERP Admin-only capabilities are deliberately absent from this catalogue.
 */
export const STAFF_PERMISSION_MODULES = {
  admissions: "Admissions",
  students: "Students & Guardians",
  academics: "Academics",
  examinations: "Examinations",
  finance: "Finance",
  attendance: "Attendance",
  transport: "Transport",
  hostel: "Hostel",
  library: "Library",
  inventory: "Inventory & Assets",
  communications: "Communications",
  reports: "Reports",
  reception: "Reception",
  discipline: "Discipline",
  documents: "Documents",
  hr_payroll: "HR & Payroll",
} as const;

/**
 * Default staff permission groups shown to ERP Admins on first role-catalogue load.
 * These are permission-group keys, not new Prisma Role enum values. Staff accounts
 * continue to use CUSTOM_STAFF with a school-scoped permissionGroupId.
 */
export const STAFF_ROLE_TEMPLATES = [
  {
    roleKey: "ADMISSION_MANAGER",
    name: "Admission Manager",
    description: "Admissions, applicant processing, approvals, and student onboarding.",
    permissions: [
      "admissions.read", "admissions.create", "admissions.update", "admissions.approve",
      "students.read", "students.create", "students.update",
      "reception.read", "reception.create", "reception.update",
      "documents.read", "documents.create",
    ],
  },
  {
    roleKey: "CUSTOM_ADMISSION_STAFF",
    name: "Admission Staff",
    description: "Admissions data entry, reception follow-up, and document preparation.",
    permissions: [
      "admissions.read", "admissions.create", "admissions.update",
      "students.read",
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
  {
    roleKey: "CUSTOM_ASSET_MANAGER_STAFF",
    name: "Asset Manager Staff",
    description: "Asset and inventory entry, updates, and supporting documentation.",
    permissions: [
      "inventory.read", "inventory.create", "inventory.update",
      "documents.read", "documents.create",
    ],
  },
] as const;

export const ADMIN_ASSISTED_PASSWORD_RESET_ROLES = [
  "ADMISSION_MANAGER",
  "LIBRARIAN",
  "ASSET_MANAGER",
  "CUSTOM_STAFF",
  "WEBSITE_ADMIN",
  "TEACHER",
  "ACCOUNTANT",
  "HR",
  "RECEPTIONIST",
] as const;

export function requiresAdminAssistedPasswordReset(role: string, permissionGroupId?: string | null): boolean {
  return Boolean(permissionGroupId) ||
    (ADMIN_ASSISTED_PASSWORD_RESET_ROLES as readonly string[]).includes(role);
}

export const STAFF_PERMISSION_ACTIONS = [
  "read",
  "create",
  "update",
  "delete",
  "approve",
  "export",
] as const;

const MODULE_KEYS = new Set<string>(Object.keys(STAFF_PERMISSION_MODULES));
const ACTION_KEYS = new Set<string>(STAFF_PERMISSION_ACTIONS);

export function normalizeStaffPermissions(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) return null;
  const permissions = [...new Set(value as string[])];
  if (permissions.length > 150) return null;
  for (const permission of permissions) {
    if (PAYROLL_PERMISSION_SET.has(permission)) continue;
    const [module, action, ...extra] = permission.split(".");
    if (extra.length || !MODULE_KEYS.has(module) || !ACTION_KEYS.has(action)) return null;
  }
  for (const permission of permissions) {
    if (PAYROLL_PERMISSION_SET.has(permission)) continue;
    const module = permission.split(".")[0];
    if (!permissions.includes(module + ".read")) return null;
  }
  return permissions.sort();
}

function getModuleForPath(path: string): string | null {
  const value = path.split("?")[0].split("#")[0].toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/\/(admin\/)?admissions(\/|$)|\/crm(\/|$)|\/students\/[^/]+\/admission(\/|$)/, "admissions"],
    [/\/students\/[^/]+\/fees(\/|$)/, "finance"],
    [/\/students\/[^/]+\/attendance(\/|$)/, "attendance"],
    [/\/students\/[^/]+\/documents(\/|$)/, "documents"],
    [/\/(students|guardians)(\/|$)/, "students"],
    [/\/(teachers|academic|timetable)(\/|$)/, "academics"],
    [/\/(exams|results|assignments)(\/|$)/, "examinations"],
    [/\/(finance|fees|invoices|payments|ledger)(\/|$)/, "finance"],
    [/\/attendance(\/|$)/, "attendance"],
    [/\/transport(\/|$)/, "transport"],
    [/\/ancillary\/hostel(\/|$)/, "hostel"],
    [/\/library(\/|$)/, "library"],
    [/\/(assets|inventory|procurement-ops|vendors|purchase-orders)(\/|$)|\/admin\/(inventory|procurement|vendors|purchase-orders)(\/|$)/, "inventory"],
    [/\/(notices|notifications|communications|events|gallery|messages|site-content|cms)(\/|$)/, "communications"],
    [/\/(reports|analytics|stats|kpi|search)(\/|$)/, "reports"],
    [/\/reception(\/|$)/, "reception"],
    [/\/discipline(\/|$)/, "discipline"],
    [/\/(documents|storage|certificates)(\/|$)/, "documents"],
    [/\/hr(\/|$)|\/admin\/payroll(\/|$)/, "hr_payroll"],
  ];
  for (const [pattern, module] of rules) {
    if (pattern.test(value)) return module;
  }
  return null;
}

export function permissionForRequest(path: string, method: string): string | null {
  const module = getModuleForPath(path);
  if (!module) return null;

  const normalizedPath = path.split("?")[0].split("#")[0].toLowerCase();
  let action: string;
  if (/\/(export|exports|download)(\/|$)/.test(normalizedPath)) action = "export";
  else if (/\/(approve|publish|finalize|reconcile|reverse|waive|release)(\/|$)/.test(normalizedPath)) action = "approve";
  else {
    switch (method.toUpperCase()) {
      case "GET":
      case "HEAD":
      case "OPTIONS":
        action = "read";
        break;
      case "POST":
        action = "create";
        break;
      case "PUT":
      case "PATCH":
        action = "update";
        break;
      case "DELETE":
        action = "delete";
        break;
      default:
        return null;
    }
  }
  return module + "." + action;
}

export function hasStaffRequestPermission(
  permissions: unknown,
  path: string,
  method: string,
): boolean {
  if (!Array.isArray(permissions)) return false;
  // Granular payroll/HR capability tokens (e.g. PAYROLL_APPROVE) are enforced by requirePayrollPermission;
  // allow the request past the coarse path gate if any payroll capability or hr_payroll permission is present.
  const lowerPath = path.toLowerCase();
  if (/\/hr(\/|$)|\/admin\/payroll(\/|$)/.test(lowerPath)) {
    if (permissions.some((p) => typeof p === "string" && PAYROLL_PERMISSION_SET.has(p))) {
      return true;
    }
  }
  const required = permissionForRequest(path, method);
  if (!required) return false;
  const module = required.split(".")[0];
  return permissions.includes(required) ||
    permissions.includes(module + ".manage") ||
    permissions.includes(module + ".*");
}

export function canUseAssignedRole(
  permissions: unknown,
  allowedRoles: readonly string[],
  currentRole: string,
  path: string,
  method: string,
): boolean {
  // Only school-audience module routes may be unlocked by a staff permission group.
  // Even a requireRole("ERP_ADMIN") module guard can be satisfied when the group
  // explicitly grants that module/action. Platform-only routes have no ERP_ADMIN
  // alternative and remain inaccessible; highly sensitive operations use
  // requireDirectRole and do not call this function.
  const hasSchoolAudienceRole = allowedRoles.some(
    (role) => role !== "SUPER_ADMIN" && role !== "SUPPORT_READONLY",
  );
  if (!hasSchoolAudienceRole || currentRole === "ERP_ADMIN" || currentRole === "SUPER_ADMIN") {
    return false;
  }
  return hasStaffRequestPermission(permissions, path, method);
}
