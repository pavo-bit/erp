"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

export type GovernanceState = {
  erpAdminCount: number;
  singleAdminGovernanceWarning: boolean;
  designatedApproverId: string | null;
  designatedApprover?: { id: string; name: string; role: string; email?: string } | null;
  eligibleSecondApprovers?: Array<{ id: string; name: string; role: string; email?: string; department?: string | null }>;
  myPermissions?: string[];
};

const TABS = [
  { href: "/admin/hr", label: "Overview" },
  { href: "/admin/hr/employees", label: "Employees" },
  { href: "/admin/hr/structures", label: "Salary Structures" },
  { href: "/admin/hr/bulk-import", label: "Bulk Import" },
  { href: "/admin/hr/attendance", label: "Staff Attendance" },
  { href: "/admin/hr/leaves", label: "Leaves" },
  { href: "/admin/hr/approvals", label: "Approval Inbox" },
  { href: "/admin/hr/runs", label: "Payroll Runs" },
  { href: "/admin/hr/payslips", label: "Payslips & Exports" },
];

export function formatInr(value: number | string | null | undefined): string {
  return (
    "₹" +
    Number(value ?? 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function payrollStatusColor(status: string): string {
  const s = status.toUpperCase();
  if (s.includes("ACTIVE") || s.includes("APPROVED") || s === "PAID" || s === "PRESENT" || s === "COMMITTED" || s === "VERIFIED") {
    return "#16a34a";
  }
  if (s.includes("REJECT") || s === "ABSENT" || s === "FAILED" || s === "CANCELLED") {
    return "#dc2626";
  }
  if (s.includes("PENDING") || s === "DRAFT" || s === "HALF_DAY" || s === "VALIDATED") {
    return "#d97706";
  }
  if (s === "LOCKED" || s === "PAID_LEAVE") {
    return "#2563eb";
  }
  return "#64748b";
}

export function assignmentDisplayStatus(status: string, effectiveFrom?: string | null): string {
  if (status === "APPROVED" && effectiveFrom) {
    const todayKey = new Date().toISOString().slice(0, 10);
    if (effectiveFrom.slice(0, 10) > todayKey) {
      return "APPROVED — SCHEDULED";
    }
  }
  return status;
}

export function PayrollSubNav({ governance }: { governance?: GovernanceState | null }) {
  const pathname = usePathname();

  return (
    <div className="space-y-3 mb-6">
      <nav className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {TABS.map((tab) => {
          const active =
            tab.href === "/admin/hr"
              ? pathname === "/admin/hr"
              : pathname === tab.href || pathname.startsWith(tab.href + "/");
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {governance?.singleAdminGovernanceWarning && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-900 text-xs">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <div className="flex-1">
            <p className="font-semibold">Single-Admin Governance Warning</p>
            <p className="mt-0.5 text-amber-800">
              Only one active ERP Admin exists for this school. Designate a second eligible approver in{" "}
              <Link href="/admin/hr/approvals" className="underline font-medium">
                Approval Inbox
              </Link>{" "}
              before maker-checker-protected salary or payroll approvals can be completed.
            </p>
          </div>
        </div>
      )}

      {governance && !governance.singleAdminGovernanceWarning && governance.designatedApprover && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-emerald-900 text-xs">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            Designated Second Approver:{" "}
            <strong>{governance.designatedApprover.name}</strong> ({governance.designatedApprover.role})
          </span>
        </div>
      )}
    </div>
  );
}
