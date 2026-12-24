"use client";

import { useMemo } from "react";
import { usePathname } from "next/navigation";
import { DashboardLayout, SidebarItem, SidebarSubItem } from "@/components/DashboardLayout";
import { useAuth } from "@/lib/auth-context";
import { useSchoolModules } from "@/lib/api-hooks";
import { GlobalSearch } from "@/components/GlobalSearch";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { QuickAccessDock } from "@/components/QuickAccessDock";
import { SupportSessionBanner } from "@/components/SupportSessionBanner";

interface NavChildDefinition extends SidebarSubItem {
  moduleCode?: string;
}

interface NavGroupDefinition {
  icon: string;
  label: string;
  href: string;
  moduleCode?: string;
  children: NavChildDefinition[];
}

interface ModuleStatusInfo {
  isEnabled: boolean;
  isCore: boolean;
  operationalState?: string;
  badge?: string;
}

/**
 * Strict fail-closed module entitlement & lifecycle resolver.
 * - Universal items (no moduleCode) always resolve to active.
 * - Core modules (ACADEMICS, FINANCE) always resolve to active.
 * - Optional modules fail closed (false) if data is missing, loading, errored, or unrecognized.
 */
function resolveModuleStatus(moduleData: any, code?: string): ModuleStatusInfo {
  if (!code) {
    return { isEnabled: true, isCore: true };
  }

  const upperCode = code.toUpperCase();

  // Immutable Core Modules are always entitled
  if (upperCode === "ACADEMICS" || upperCode === "FINANCE") {
    return { isEnabled: true, isCore: true };
  }

  // Strict Fail-Closed: While loading or on error, optional modules are hidden
  if (!moduleData) {
    return { isEnabled: false, isCore: false };
  }

  const raw = moduleData.data?.modules ?? moduleData.modules ?? moduleData.data ?? moduleData;
  const list = Array.isArray(raw) ? raw : [];

  const found = list.find(
    (item: any) =>
      item.module?.code?.toUpperCase() === upperCode ||
      item.module?.id?.toUpperCase() === upperCode ||
      item.code?.toUpperCase() === upperCode ||
      item.id?.toUpperCase() === upperCode
  );

  if (!found) {
    return { isEnabled: false, isCore: false };
  }

  const isEnabled = Boolean(found.isEnabled ?? found.enabled);
  const isCore = Boolean(found.module?.isCore ?? false);

  return {
    isEnabled,
    isCore,
    operationalState: found.operationalState,
    badge: found.badge,
  };
}

/**
 * Institutional ERP Admin Navigation Architecture
 * Exact hierarchy in compliance with approved Block B-A plan:
 * 1. Admissions & Students
 * 2. Academics
 * 3. Examinations (EXAMS)
 * 4. Finance (FINANCE)
 * 5. Transport (TRANSPORT)
 * 6. Hostel (HOSTEL)
 * 7. Library (LIBRARY)
 * 8. Inventory & Procurement (INVENTORY)
 * 9. Communications (COMMUNICATIONS)
 * 10. Biometric attendance (BIOMETRIC_ATTENDANCE)
 * 11. Reports
 * 12. Administration
 */
const NAV_GROUPS: NavGroupDefinition[] = [
  // 1. Admissions & Students
  {
    icon: "👥",
    label: "Admissions & Students",
    href: "/admin/admissions",
    moduleCode: "ACADEMICS",
    children: [
      { icon: "📋", label: "Admissions CRM", href: "/admin/admissions", moduleCode: "ACADEMICS" },
      { icon: "📅", label: "Academic Sessions", href: "/admin/institution/sessions", moduleCode: "ACADEMICS" },
      { icon: "👨‍🎓", label: "Student Directory", href: "/admin/students", moduleCode: "ACADEMICS" },
      { icon: "📥", label: "Import Students", href: "/admin/students/import", moduleCode: "ACADEMICS" },
      { icon: "👨‍👩‍👧", label: "Guardians & Family", href: "/admin/students/guardians", moduleCode: "ACADEMICS" },
      { icon: "📑", label: "Document Verification", href: "/admin/documents", moduleCode: "ACADEMICS" },
    ],
  },

  // 2. Academics
  {
    icon: "🎓",
    label: "Academics",
    href: "/admin/teachers",
    moduleCode: "ACADEMICS",
    children: [
      { icon: "👨‍🏫", label: "Teachers & Staff", href: "/admin/teachers", moduleCode: "ACADEMICS" },
      { icon: "📥", label: "Import Staff", href: "/admin/teachers/import", moduleCode: "ACADEMICS" },
      { icon: "🏷️", label: "Classes & Sections", href: "/admin/institution/classes", moduleCode: "ACADEMICS" },
      { icon: "🚀", label: "Academic Promotion", href: "/admin/institution/promotion", moduleCode: "ACADEMICS" },
      { icon: "📖", label: "Subjects & Curriculum", href: "/admin/institution/curriculum", moduleCode: "ACADEMICS" },
      { icon: "⏱️", label: "Timetable Management", href: "/admin/timetable", moduleCode: "ACADEMICS" },
    ],
  },

  // 3. Examinations (EXAMS)
  {
    icon: "📝",
    label: "Examinations",
    href: "/admin/exams",
    moduleCode: "EXAMS",
    children: [
      { icon: "📑", label: "Examinations", href: "/admin/exams", moduleCode: "EXAMS" },
      { icon: "🏆", label: "Marks & Results", href: "/admin/results", moduleCode: "EXAMS" },
      { icon: "📚", label: "Assignments & LMS", href: "/admin/assignments", moduleCode: "EXAMS" },
    ],
  },

  // 4. Finance (FINANCE)
  {
    icon: "💰",
    label: "Finance",
    href: "/admin/fees",
    moduleCode: "FINANCE",
    children: [
      { icon: "💳", label: "Fee Management & Structure", href: "/admin/fees", moduleCode: "FINANCE" },
      { icon: "⚠️", label: "Payments & Dues", href: "/admin/fees/defaulters", moduleCode: "FINANCE" },
      { icon: "📒", label: "Receipts & General Ledger", href: "/admin/fees/ledger", moduleCode: "FINANCE" },
      { icon: "💵", label: "Cashier Fee Collection", href: "/finance/fee-collection", moduleCode: "FINANCE" },
    ],
  },

  {
    icon: "💼",
    label: "HR & Payroll",
    href: "/admin/hr",
    moduleCode: "HR_PAYROLL",
    children: [
      { icon: "📊", label: "Payroll Overview", href: "/admin/hr", moduleCode: "HR_PAYROLL" },
      { icon: "👥", label: "Employee Directory", href: "/admin/hr/employees", moduleCode: "HR_PAYROLL" },
      { icon: "🧱", label: "Salary Structures", href: "/admin/hr/structures", moduleCode: "HR_PAYROLL" },
      { icon: "📥", label: "Bulk Salary Import", href: "/admin/hr/bulk-import", moduleCode: "HR_PAYROLL" },
      { icon: "🕒", label: "Staff Attendance", href: "/admin/hr/attendance", moduleCode: "HR_PAYROLL" },
      { icon: "🗓️", label: "Leave Management", href: "/admin/hr/leaves", moduleCode: "HR_PAYROLL" },
      { icon: "✅", label: "Approval Inbox", href: "/admin/hr/approvals", moduleCode: "HR_PAYROLL" },
      { icon: "💵", label: "Payroll Runs", href: "/admin/hr/runs", moduleCode: "HR_PAYROLL" },
      { icon: "📄", label: "Payslips & Exports", href: "/admin/hr/payslips", moduleCode: "HR_PAYROLL" },
    ],
  },

  // 6. Transport (TRANSPORT)
  {
    icon: "🚌",
    label: "Transport",
    href: "/admin/transport",
    moduleCode: "TRANSPORT",
    children: [
      { icon: "🚌", label: "Transport & Vehicles", href: "/admin/transport", moduleCode: "TRANSPORT" },
    ],
  },

  // 7. Hostel (HOSTEL)
  {
    icon: "🛏️",
    label: "Hostel",
    href: "/admin/hostel",
    moduleCode: "HOSTEL",
    children: [
      { icon: "🛏️", label: "Hostel Management", href: "/admin/hostel", moduleCode: "HOSTEL" },
    ],
  },

  // 8. Library (LIBRARY)
  {
    icon: "📚",
    label: "Library",
    href: "/admin/library",
    moduleCode: "LIBRARY",
    children: [
      { icon: "📖", label: "Books & Circulation", href: "/admin/library", moduleCode: "LIBRARY" },
    ],
  },

  // 9. Inventory & Procurement (INVENTORY)
  {
    icon: "📦",
    label: "Inventory & Procurement",
    href: "/admin/assets",
    moduleCode: "INVENTORY",
    children: [
      { icon: "📦", label: "Assets & Inventory", href: "/admin/assets", moduleCode: "INVENTORY" },
    ],
  },

  // 10. Communications (COMMUNICATIONS)
  {
    icon: "📢",
    label: "Communications",
    href: "/admin/notifications",
    moduleCode: "COMMUNICATIONS",
    children: [
      { icon: "🔔", label: "Announcements & Alerts", href: "/admin/notifications", moduleCode: "COMMUNICATIONS" },
      { icon: "🗓️", label: "School Events Calendar", href: "/admin/events", moduleCode: "COMMUNICATIONS" },
      { icon: "🖼️", label: "Gallery & Media", href: "/admin/gallery", moduleCode: "COMMUNICATIONS" },
    ],
  },

  {
    icon: "🛎️",
    label: "Reception",
    href: "/admin/reception",
    moduleCode: "ACADEMICS",
    children: [
      { icon: "🛎️", label: "Reception & Visitors", href: "/admin/reception", moduleCode: "ACADEMICS" },
    ],
  },
  {
    icon: "⚖️",
    label: "Discipline & Conduct",
    href: "/admin/discipline",
    moduleCode: "ACADEMICS",
    children: [
      { icon: "⚖️", label: "Discipline & Conduct", href: "/admin/discipline", moduleCode: "ACADEMICS" },
    ],
  },

  // 11. Biometric attendance (BIOMETRIC_ATTENDANCE)
  {
    icon: "✅",
    label: "Biometric Attendance",
    href: "/admin/attendance",
    moduleCode: "BIOMETRIC_ATTENDANCE",
    children: [
      { icon: "📅", label: "Attendance Matrix", href: "/admin/attendance", moduleCode: "BIOMETRIC_ATTENDANCE" },
    ],
  },

  // 12. Reports
  {
    icon: "📈",
    label: "Reports",
    href: "/admin/analytics",
    moduleCode: "ACADEMICS",
    children: [
      { icon: "📊", label: "Institutional Reports", href: "/admin/analytics", moduleCode: "ACADEMICS" },
    ],
  },

  // 13. Administration
  {
    icon: "⚙️",
    label: "Administration",
    href: "/admin/settings",
    children: [
      { icon: "👤", label: "Users & Roles", href: "/admin/users" },
      { icon: "⚙️", label: "School Settings", href: "/admin/settings" },
      { icon: "📜", label: "System Audit Logs", href: "/admin/settings/audit-logs" },
      { icon: "📋", label: "System Policies", href: "/admin/settings/policies" },
      { icon: "🌐", label: "Site CMS Settings", href: "/admin/site-settings" },
      { icon: "🩺", label: "SHFI Health", href: "/system/shfi" },
      { icon: "🎓", label: "Alumni Management", href: "/admin/alumni-mgmt" },
    ],
  },
];

function staffModuleForPath(path: string): string | null {
  const value = path.toLowerCase();
  if (value.startsWith("/admin/hr")) return "payroll";
  if (value.startsWith("/admin/admissions")) return "admissions";
  if (value.startsWith("/admin/students")) return "students";
  if (value.startsWith("/admin/documents")) return "documents";
  if (value.startsWith("/admin/teachers") || value.startsWith("/admin/institution") || value.startsWith("/admin/timetable")) return "academics";
  if (value.startsWith("/admin/exams") || value.startsWith("/admin/results") || value.startsWith("/admin/assignments")) return "examinations";
  if (value.startsWith("/admin/fees") || value.startsWith("/finance/fee-collection")) return "finance";
  if (value.startsWith("/admin/attendance")) return "attendance";
  if (value.startsWith("/admin/transport")) return "transport";
  if (value.startsWith("/admin/hostel")) return "hostel";
  if (value.startsWith("/admin/library")) return "library";
  if (value.startsWith("/admin/assets")) return "inventory";
  if (value.startsWith("/admin/notifications") || value.startsWith("/admin/events") || value.startsWith("/admin/gallery")) return "communications";
  if (value.startsWith("/admin/analytics")) return "reports";
  if (value.startsWith("/admin/reception")) return "reception";
  if (value.startsWith("/admin/discipline")) return "discipline";
  return null;
}

function entitlementModuleForPath(path: string): string | null {
  const value = path.toLowerCase();
  if (value.startsWith("/admin/hr")) return "HR_PAYROLL";
  if (value.startsWith("/admin/attendance")) return "BIOMETRIC_ATTENDANCE";
  if (value.startsWith("/admin/admissions") || value.startsWith("/admin/students") ||
      value.startsWith("/admin/documents") || value.startsWith("/admin/teachers") ||
      value.startsWith("/admin/institution") || value.startsWith("/admin/timetable") ||
      value.startsWith("/admin/reception") || value.startsWith("/admin/discipline") ||
      value.startsWith("/admin/analytics")) return "ACADEMICS";
  if (value.startsWith("/admin/exams") || value.startsWith("/admin/results") ||
      value.startsWith("/admin/assignments")) return "EXAMS";
  if (value.startsWith("/admin/fees") || value.startsWith("/finance/fee-collection")) return "FINANCE";
  if (value.startsWith("/admin/transport")) return "TRANSPORT";
  if (value.startsWith("/admin/hostel")) return "HOSTEL";
  if (value.startsWith("/admin/library")) return "LIBRARY";
  if (value.startsWith("/admin/assets")) return "INVENTORY";
  if (value.startsWith("/admin/notifications") || value.startsWith("/admin/events") ||
      value.startsWith("/admin/gallery")) return "COMMUNICATIONS";
  return null;
}

function StaffAccessDenied() {
  return (
    <div className="mx-auto mt-12 max-w-xl rounded-2xl border border-border bg-white p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">🔒</div>
      <h2 className="text-lg font-bold text-text-primary">Access not assigned</h2>
      <p className="mt-2 text-sm text-text-secondary">Your assigned role does not grant access to this dashboard module. Contact your ERP Admin if you need additional permissions.</p>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const { data: moduleData } = useSchoolModules();
  const isErpAdmin = user?.role === "ERP_ADMIN";
  const isPayrollOperator = ["ERP_ADMIN", "HR", "ACCOUNTANT"].includes(user?.role || "");
  const assignedPermissions = user?.permissionGroup?.permissions ?? [];
  const currentModule = staffModuleForPath(pathname);
  const requiredEntitlement = entitlementModuleForPath(pathname);
  const isModuleEntitled = !requiredEntitlement ||
    resolveModuleStatus(moduleData, requiredEntitlement).isEnabled;
  const isStaffAuthorized = pathname.startsWith("/admin/users")
    ? false
    : Boolean(currentModule && assignedPermissions.includes(currentModule + ".read"));
  const isAllowedCurrentPage = isModuleEntitled && (isErpAdmin || isStaffAuthorized || (isPayrollOperator && pathname.startsWith("/admin/hr")));

  const sidebarItems: SidebarItem[] = useMemo(() => {
    // 1. Top-Level Overview / Dashboard
    const items: SidebarItem[] = isErpAdmin
      ? [{ icon: "📊", label: "Dashboard", href: "/admin" }]
      : [];

    // 2. Canonical Groups Filtered by Strict Tenant Entitlements
    for (const group of NAV_GROUPS) {
      if (!isErpAdmin && group.label === "Administration") continue;
      if (group.moduleCode) {
        const groupStatus = resolveModuleStatus(moduleData, group.moduleCode);
        if (!groupStatus.isEnabled) {
          continue;
        }
      }

      const enabledChildren: SidebarSubItem[] = [];
      for (const child of group.children) {
        const childStatus = resolveModuleStatus(moduleData, child.moduleCode);
        const requiredModule = staffModuleForPath(child.href);
        const hasStaffRead = isErpAdmin || (isPayrollOperator && child.href.startsWith("/admin/hr")) || Boolean(requiredModule && assignedPermissions.includes(requiredModule + ".read"));
        if (childStatus.isEnabled && hasStaffRead) {
          enabledChildren.push({
            icon: child.icon,
            label: child.label,
            href: child.href,
            badge: childStatus.badge || child.badge,
          });
        }
      }

      // Hide group if all its children are unentitled
      if (enabledChildren.length > 0) {
        items.push({
          icon: group.icon,
          label: group.label,
          href: group.href,
          children: enabledChildren,
        });
      }
    }

    return items;
  }, [moduleData, isErpAdmin, isPayrollOperator, assignedPermissions]);

  return (
    <>
      <DashboardLayout
        sidebarItems={sidebarItems}
        role={user?.permissionGroup?.name || (isErpAdmin ? "ERP Admin" : user?.role || "School Staff")}
        roleIcon="⚙️"
        roleColor="#3B82F6"
        userName={user?.name || "School Administrator"}
        userSubtitle={user?.email || "School Operations"}
      >
        {isErpAdmin && <SupportSessionBanner />}
        <Breadcrumbs />
        <QuickAccessDock />
        {isAllowedCurrentPage ? children : <StaffAccessDenied />}
      </DashboardLayout>
      <GlobalSearch />
    </>
  );
}
