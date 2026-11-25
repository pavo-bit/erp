import { describe, expect, it } from "vitest";
import {
  normalizeStaffPermissions,
  permissionForRequest,
  hasStaffRequestPermission,
  canUseAssignedRole,
  STAFF_PERMISSION_MODULES,
  STAFF_ROLE_TEMPLATES,
} from "../../lib/role-permissions";

describe("Staff role permission contract", () => {
  it("accepts only known module/action pairs", () => {
    expect(normalizeStaffPermissions(["admissions.read", "library.read", "library.update", "library.update"])).toEqual([
      "admissions.read",
      "library.read",
      "library.update",
    ]);
    expect(normalizeStaffPermissions(["hr.read"])).toBeNull();
    expect(normalizeStaffPermissions(["finance.super_admin"])).toBeNull();
    expect(normalizeStaffPermissions("admissions.read")).toBeNull();
  });

  it("provides both requested staff templates without adding an HR module", () => {
    const admissionStaff = STAFF_ROLE_TEMPLATES.find((role) => role.roleKey === "CUSTOM_ADMISSION_STAFF");
    expect(admissionStaff?.name).toBe("Admission Staff");
    expect(admissionStaff?.permissions).toContain("admissions.create");
    expect(admissionStaff?.permissions).toContain("documents.create");
    expect(admissionStaff?.permissions).not.toContain("admissions.approve");
    expect(normalizeStaffPermissions(admissionStaff?.permissions)).not.toBeNull();

    expect(STAFF_ROLE_TEMPLATES.map((role) => role.name)).toEqual([
      "Admission Manager",
      "Admission Staff",
      "Librarian",
      "Asset Manager",
      "Asset Manager Staff",
    ]);
    expect(Object.keys(STAFF_PERMISSION_MODULES)).not.toContain("hr");
    expect(STAFF_ROLE_TEMPLATES.map((role) => String(role.roleKey))).not.toContain("HR");
    const assetStaff = STAFF_ROLE_TEMPLATES.find((role) => role.roleKey === "CUSTOM_ASSET_MANAGER_STAFF");
    expect(assetStaff?.name).toBe("Asset Manager Staff");
    expect(assetStaff?.permissions).toContain("inventory.create");
    expect(assetStaff?.permissions).toContain("documents.create");
    expect(assetStaff?.permissions).not.toContain("inventory.approve");
    expect(normalizeStaffPermissions(assetStaff?.permissions)).not.toBeNull();
  });

  it("requires ERP Admin assisted recovery for dashboard staff roles", async () => {
    const { requiresAdminAssistedPasswordReset } = await import("../../lib/role-permissions");
    expect(requiresAdminAssistedPasswordReset("ADMISSION_MANAGER")).toBe(true);
    expect(requiresAdminAssistedPasswordReset("HR")).toBe(true);
    expect(requiresAdminAssistedPasswordReset("CUSTOM_STAFF", "group-1")).toBe(true);
    expect(requiresAdminAssistedPasswordReset("PARENT")).toBe(false);
    expect(requiresAdminAssistedPasswordReset("STUDENT")).toBe(false);
  });

  it("maps dashboard API routes to module and action permissions", () => {
    expect(permissionForRequest("/api/v1/admissions", "GET")).toBe("admissions.read");
    expect(permissionForRequest("/api/v1/admissions", "POST")).toBe("admissions.create");
    expect(permissionForRequest("/api/v1/admissions/42", "PUT")).toBe("admissions.update");
    expect(permissionForRequest("/api/v1/library/books/42", "DELETE")).toBe("library.delete");
    expect(permissionForRequest("/api/v1/crm/enquiries", "GET")).toBe("admissions.read");
    expect(permissionForRequest("/api/v1/fees/structures", "POST")).toBe("finance.create");
    expect(permissionForRequest("/api/v1/admin/ledger/accounts", "GET")).toBe("finance.read");
    expect(permissionForRequest("/api/v1/admin/vendors", "GET")).toBe("inventory.read");
    expect(permissionForRequest("/api/v1/certificates", "GET")).toBe("documents.read");
    expect(permissionForRequest("/api/v1/reception/visitors", "POST")).toBe("reception.create");
    expect(permissionForRequest("/api/v1/admin/discipline", "GET")).toBe("discipline.read");
    expect(permissionForRequest("/api/v1/finance/reconcile/approve", "POST")).toBe("finance.approve");
    expect(permissionForRequest("/api/v1/hr/leaves", "GET")).toBe("hr_payroll.read");
  });

  it("denies permissions not explicitly present", () => {
    expect(hasStaffRequestPermission(["admissions.read"], "/api/v1/admissions", "GET")).toBe(true);
    expect(hasStaffRequestPermission(["admissions.read"], "/api/v1/admissions", "POST")).toBe(false);
    expect(hasStaffRequestPermission([], "/api/v1/library/books", "GET")).toBe(false);
    expect(hasStaffRequestPermission(["finance.*"], "/api/v1/finance/invoices", "GET")).toBe(true);
  });

  it("does not let a permission group unlock ERP Admin or platform-only routes", () => {
    const permissions = ["admissions.read", "admissions.create"];
    expect(canUseAssignedRole(permissions, ["ERP_ADMIN"], "CUSTOM_STAFF", "/api/v1/users", "GET")).toBe(false);
    expect(canUseAssignedRole(permissions, ["SUPER_ADMIN", "ERP_ADMIN"], "CUSTOM_STAFF", "/api/v1/platform", "GET")).toBe(false);
    expect(canUseAssignedRole(permissions, ["ERP_ADMIN", "ADMISSION_MANAGER"], "CUSTOM_STAFF", "/api/v1/admissions", "GET")).toBe(true);
    expect(canUseAssignedRole(permissions, ["ERP_ADMIN"], "CUSTOM_STAFF", "/api/v1/admissions", "GET")).toBe(true);
    expect(canUseAssignedRole(permissions, ["SUPER_ADMIN"], "CUSTOM_STAFF", "/api/v1/admissions", "GET")).toBe(false);
  });

  it("ignores query strings and fragments when determining request actions", () => {
    expect(permissionForRequest("/api/v1/admissions/123?redirect=/export", "DELETE")).toBe("admissions.delete");
    expect(permissionForRequest("/api/v1/admissions/123?next=/approve", "POST")).toBe("admissions.create");
    expect(permissionForRequest("/api/v1/admissions/123#/export", "DELETE")).toBe("admissions.delete");
    expect(hasStaffRequestPermission(["admissions.read", "admissions.export"], "/api/v1/admissions/123?x=/export", "DELETE")).toBe(false);
  });

  it("maps sensitive student sub-resources to their owning modules instead of students.read", () => {
    expect(permissionForRequest("/api/v1/students/stu-1/fees", "GET")).toBe("finance.read");
    expect(permissionForRequest("/api/v1/students/stu-1/attendance", "GET")).toBe("attendance.read");
    expect(permissionForRequest("/api/v1/students/stu-1/documents", "GET")).toBe("documents.read");
    expect(permissionForRequest("/api/v1/students/stu-1/admission", "GET")).toBe("admissions.read");
    expect(permissionForRequest("/api/v1/students/stu-1/personal", "GET")).toBe("students.read");
    expect(hasStaffRequestPermission(["students.read"], "/api/v1/students/stu-1/fees", "GET")).toBe(false);
    expect(hasStaffRequestPermission(["students.read"], "/api/v1/students/stu-1/attendance", "GET")).toBe(false);
    expect(hasStaffRequestPermission(["students.read"], "/api/v1/students/stu-1/personal", "GET")).toBe(true);
  });
});
