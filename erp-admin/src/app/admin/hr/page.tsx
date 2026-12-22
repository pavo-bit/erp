"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  BriefcaseBusiness,
  CalendarDays,
  CheckSquare,
  CircleDollarSign,
  FileSpreadsheet,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageHeader, StatCard, StatusBadge } from "@/components/DashboardLayout";
import { GovernanceState, PayrollSubNav, formatInr, payrollStatusColor } from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type Employee = { id: string; name: string; role: string; employeeId?: string };
type Assignment = { id: string; status: string };
type BankRow = { id: string; status: string };
type Run = { id: string; month: number; year: number; status: string; totalNet: number | string; totalGross: number | string };

const monthLabel = (month: number) =>
  new Date(Date.UTC(2020, month - 1, 1)).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });

export default function PayrollOverviewPage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [bankRows, setBankRows] = useState<BankRow[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [gov, emps, assigns, banks, runRows] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/employees", "GET") as Promise<Employee[]>,
        apiCall("/api/v1/hr/payroll/assignments", "GET") as Promise<Assignment[]>,
        apiCall("/api/v1/hr/payroll/bank-details", "GET") as Promise<BankRow[]>,
        apiCall("/api/v1/hr/payroll/runs", "GET") as Promise<Run[]>,
      ]);
      setGovernance(gov);
      setEmployees(Array.isArray(emps) ? emps : []);
      setAssignments(Array.isArray(assigns) ? assigns : []);
      setBankRows(Array.isArray(banks) ? banks : []);
      setRuns(Array.isArray(runRows) ? runRows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load payroll overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pendingApprovals =
    assignments.filter((a) => a.status === "PENDING_APPROVAL").length +
    bankRows.filter((b) => b.status === "PENDING_APPROVAL").length +
    runs.filter((r) => r.status === "DRAFT").length;

  const latestRun = runs[0] ?? null;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PageHeader
        title="HR & Payroll Overview"
        subtitle="School-wide employee compensation, attendance, leaves, maker-checker approvals, and disbursements"
      />
      <PayrollSubNav governance={governance} />

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Eligible Employees"
          value={loading ? "…" : String(employees.length)}
          icon={<Users className="w-5 h-5 text-slate-600" />}
        />
        <StatCard
          label="Pending Approvals"
          value={loading ? "…" : String(pendingApprovals)}
          icon={<CheckSquare className="w-5 h-5 text-amber-600" />}
        />
        <StatCard
          label="Latest Run Net"
          value={loading ? "…" : latestRun ? formatInr(latestRun.totalNet) : "No runs"}
          icon={<CircleDollarSign className="w-5 h-5 text-emerald-600" />}
        />
        <StatCard
          label="Payroll Runs"
          value={loading ? "…" : String(runs.length)}
          icon={<BriefcaseBusiness className="w-5 h-5 text-indigo-600" />}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Link
          href="/admin/hr/employees"
          className="rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Users className="h-4 w-4 text-slate-700" /> Employee Directory
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Inspect employee profiles, salary structures, masked bank details, and payslips.
          </p>
        </Link>
        <Link
          href="/admin/hr/approvals"
          className="rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-amber-600" /> Approval Inbox ({pendingApprovals})
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Review salary revisions, bank detail submissions, draft runs, and second-approver governance.
          </p>
        </Link>
        <Link
          href="/admin/hr/runs"
          className="rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Monthly Payroll Runs
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Generate drafts, lock approved runs, post double-entry ledger entries, and export registers.
          </p>
        </Link>
        <Link
          href="/admin/hr/attendance"
          className="rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <CalendarDays className="h-4 w-4 text-sky-600" /> Staff Attendance & Sync
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Mark daily staff attendance and sync unpaid absences to payroll.
          </p>
        </Link>
        <Link
          href="/admin/hr/leaves"
          className="rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <CalendarDays className="h-4 w-4 text-indigo-600" /> Leave Balances & Inbox
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Allocate annual leave quotas and approve/reject employee leave requests.
          </p>
        </Link>
        <Link
          href="/admin/hr/bulk-import"
          className="rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <FileSpreadsheet className="h-4 w-4 text-slate-700" /> Bulk Salary Import
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Download templates, validate CSV/XLSX rows, and commit pending salary assignments.
          </p>
        </Link>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Recent Payroll Runs</h2>
          <Link href="/admin/hr/runs" className="text-xs font-medium text-slate-700 hover:underline">
            Manage Runs →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5 text-left">Period</th>
                <th className="px-4 py-2.5 text-left">Status</th>
                <th className="px-4 py-2.5 text-right">Gross</th>
                <th className="px-4 py-2.5 text-right">Net Payable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.slice(0, 6).map((run) => (
                <tr key={run.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {monthLabel(run.month)} {run.year}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={run.status} color={payrollStatusColor(run.status)} />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">{formatInr(run.totalGross)}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold">{formatInr(run.totalNet)}</td>
                </tr>
              ))}
              {!loading && runs.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500 text-xs">
                    No payroll runs created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
