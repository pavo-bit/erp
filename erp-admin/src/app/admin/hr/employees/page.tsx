"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import {
  GovernanceState,
  PayrollSubNav,
  assignmentDisplayStatus,
  formatInr,
  payrollStatusColor,
} from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type Employee = {
  id: string;
  name: string;
  email: string;
  role: string;
  employeeId?: string | null;
  department?: string | null;
};

type Assignment = {
  id: string;
  userId: string;
  basicPay: number | string;
  effectiveFrom: string;
  status: string;
};

type BankAccount = {
  userId: string;
  accountNumberMasked: string;
  status: string;
};

export default function EmployeeDirectoryPage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [gov, emps, assigns, bankList] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/employees", "GET") as Promise<Employee[]>,
        apiCall("/api/v1/hr/payroll/assignments", "GET") as Promise<Assignment[]>,
        apiCall("/api/v1/hr/payroll/bank-details", "GET") as Promise<BankAccount[]>,
      ]);
      setGovernance(gov);
      setEmployees(Array.isArray(emps) ? emps : []);
      setAssignments(Array.isArray(assigns) ? assigns : []);
      setBanks(Array.isArray(bankList) ? bankList : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const latestAssignmentByUser = useMemo(() => {
    const map = new Map<string, Assignment>();
    for (const a of assignments) {
      if (!map.has(a.userId)) map.set(a.userId, a);
    }
    return map;
  }, [assignments]);

  const bankByUser = useMemo(() => {
    const map = new Map<string, BankAccount>();
    for (const b of banks) map.set(b.userId, b);
    return map;
  }, [banks]);

  const roles = useMemo(
    () => Array.from(new Set(employees.map((e) => e.role))).sort(),
    [employees],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return employees.filter((e) => {
      if (roleFilter !== "ALL" && e.role !== roleFilter) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        (e.employeeId || "").toLowerCase().includes(q) ||
        (e.department || "").toLowerCase().includes(q)
      );
    });
  }, [employees, query, roleFilter]);

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PageHeader
        title="Employee Directory"
        subtitle="Search eligible school employees and inspect salary, bank, attendance, leave, and payslip profiles"
      />
      <PayrollSubNav governance={governance} />

      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, email, employee ID, or department..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Roles</option>
          {roles.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5 text-left">Employee</th>
                <th className="px-4 py-2.5 text-left">Role / Dept</th>
                <th className="px-4 py-2.5 text-right">Basic Pay</th>
                <th className="px-4 py-2.5 text-left">Salary Status</th>
                <th className="px-4 py-2.5 text-left">Bank Account</th>
                <th className="px-4 py-2.5 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((emp) => {
                const assign = latestAssignmentByUser.get(emp.id);
                const bank = bankByUser.get(emp.id);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{emp.name}</div>
                      <div className="text-xs text-slate-500">
                        {emp.employeeId || emp.email}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700">
                      <div>{emp.role}</div>
                      {emp.department && <div className="text-slate-400">{emp.department}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {assign ? formatInr(assign.basicPay) : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {assign ? (
                        <StatusBadge
                          status={assignmentDisplayStatus(assign.status, assign.effectiveFrom)}
                          color={payrollStatusColor(assign.status)}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {bank ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono">{bank.accountNumberMasked}</span>
                          <StatusBadge status={bank.status} color={payrollStatusColor(bank.status)} />
                        </div>
                      ) : (
                        <span className="text-slate-400">Not configured</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href={`/admin/hr/employees/${emp.id}`}
                        className="inline-block px-3 py-1 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                      >
                        Open Profile
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500 text-xs">
                    No matching employees found.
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
