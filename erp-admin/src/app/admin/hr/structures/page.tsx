"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import {
  GovernanceState,
  PayrollSubNav,
  assignmentDisplayStatus,
  formatInr,
} from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type CatalogueItem = {
  id: string;
  code: string;
  name: string;
  kind: "EARNING" | "DEDUCTION";
  calculation: "FIXED" | "PERCENT_OF_BASIC";
  defaultAmount?: number | string | null;
  defaultPercentage?: number | string | null;
  statutoryClassification: string;
  isActive: boolean;
  version: number;
};

type Employee = { id: string; name: string; role: string; employeeId?: string | null };
type Assignment = {
  id: string;
  userId: string;
  employeeName: string;
  basicPay: number | string;
  effectiveFrom: string;
  status: string;
  version?: number;
  changeReason?: string | null;
};

export default function SalaryStructuresPage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Catalogue form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"EARNING" | "DEDUCTION">("EARNING");
  const [calculation, setCalculation] = useState<"FIXED" | "PERCENT_OF_BASIC">("FIXED");
  const [defaultVal, setDefaultVal] = useState("");

  // Assignment form
  const [userId, setUserId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [basicPay, setBasicPay] = useState("");
  const [hraAmount, setHraAmount] = useState("");
  const [changeReason, setChangeReason] = useState("");

  const load = useCallback(async () => {
    try {
      const [gov, cat, emps, assigns] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/component-catalogue", "GET") as Promise<CatalogueItem[]>,
        apiCall("/api/v1/hr/payroll/employees", "GET") as Promise<Employee[]>,
        apiCall("/api/v1/hr/payroll/assignments", "GET") as Promise<Assignment[]>,
      ]);
      setGovernance(gov);
      setCatalogue(Array.isArray(cat) ? cat : []);
      setEmployees(Array.isArray(emps) ? emps : []);
      setAssignments(Array.isArray(assigns) ? assigns : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load salary structures.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const currentActiveForSelected = useMemo(
    () => assignments.find((a) => a.userId === userId && a.status === "ACTIVE") ?? null,
    [assignments, userId],
  );

  const handleCreateComponent = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall("/api/v1/hr/payroll/component-catalogue", "POST", {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        kind,
        calculation,
        defaultAmount: calculation === "FIXED" ? Number(defaultVal || 0) : undefined,
        defaultPercentage: calculation === "PERCENT_OF_BASIC" ? Number(defaultVal || 0) : undefined,
      });
      setCode("");
      setName("");
      setDefaultVal("");
      setMessage("Salary component added to school catalogue.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save component.");
    } finally {
      setBusy(false);
    }
  };

  const toggleCatalogueStatus = async (item: CatalogueItem) => {
    try {
      await apiCall(`/api/v1/hr/payroll/component-catalogue/${item.id}/status`, "PATCH", {
        isActive: !item.isActive,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update component status.");
    }
  };

  const handleCreateAssignment = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const components =
        Number(hraAmount || 0) > 0
          ? [{ code: "HRA", name: "House Rent Allowance", kind: "EARNING", calculation: "FIXED", amount: Number(hraAmount) }]
          : [];
      await apiCall("/api/v1/hr/payroll/assignments", "POST", {
        userId,
        effectiveFrom,
        basicPay: Number(basicPay),
        calendarCode: "SCHOOL",
        changeReason: changeReason.trim() || undefined,
        components,
      });
      setBasicPay("");
      setHraAmount("");
      setChangeReason("");
      setMessage("Salary assignment submitted as PENDING_APPROVAL.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create salary assignment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PageHeader
        title="Salary Structures & Catalogue"
        description="Configure school-wide salary components and submit maker-checker salary assignments"
      />
      <PayrollSubNav governance={governance} />

      {message && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">{message}</div>}
      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <form onSubmit={handleCreateComponent} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-slate-900">Add Salary Component to Catalogue</h2>
          <div className="grid grid-cols-2 gap-2">
            <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Code (e.g. HRA)" className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Display Name" className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select value={kind} onChange={(e) => setKind(e.target.value as "EARNING" | "DEDUCTION")} className="px-3 py-2 border border-slate-200 rounded-lg">
              <option value="EARNING">EARNING</option>
              <option value="DEDUCTION">DEDUCTION</option>
            </select>
            <select value={calculation} onChange={(e) => setCalculation(e.target.value as "FIXED" | "PERCENT_OF_BASIC")} className="px-3 py-2 border border-slate-200 rounded-lg">
              <option value="FIXED">FIXED</option>
              <option value="PERCENT_OF_BASIC">% OF BASIC</option>
            </select>
            <input type="number" step="0.01" min="0" value={defaultVal} onChange={(e) => setDefaultVal(e.target.value)} placeholder={calculation === "FIXED" ? "Amount" : "%"} className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800">
            Save Catalogue Component
          </button>
        </form>

        <form onSubmit={handleCreateAssignment} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-slate-900">Create / Revise Salary Assignment</h2>
          <select required value={userId} onChange={(e) => setUserId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
            <option value="">Select Employee…</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} ({emp.role})
              </option>
            ))}
          </select>
          {currentActiveForSelected && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
              Current Active Basic Pay: <strong>{formatInr(currentActiveForSelected.basicPay)}</strong> (since {currentActiveForSelected.effectiveFrom.slice(0, 10)})
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <input required type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input required type="number" min="0" step="0.01" value={basicPay} onChange={(e) => setBasicPay(e.target.value)} placeholder="Basic Pay (INR)" className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input type="number" min="0" step="0.01" value={hraAmount} onChange={(e) => setHraAmount(e.target.value)} placeholder="HRA (optional)" className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <input value={changeReason} onChange={(e) => setChangeReason(e.target.value)} placeholder="Revision / Change Reason (e.g. Annual increment)" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800">
            Submit Assignment for Approval
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Component Catalogue ({catalogue.length})
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-3 py-2 text-left">Code</th>
                <th className="px-3 py-2 text-left">Kind</th>
                <th className="px-3 py-2 text-right">Default</th>
                <th className="px-3 py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {catalogue.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2">
                    <div className="font-mono font-medium">{c.code}</div>
                    <div className="text-xs text-slate-500">{c.name}</div>
                  </td>
                  <td className="px-3 py-2 text-xs">{c.kind}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs">
                    {c.calculation === "FIXED" ? formatInr(c.defaultAmount) : `${c.defaultPercentage ?? 0}%`}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => toggleCatalogueStatus(c)}
                      className={`px-2 py-0.5 rounded text-xs font-medium ${
                        c.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {c.isActive ? "ACTIVE" : "INACTIVE"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Recent Salary Assignments ({assignments.length})
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-3 py-2 text-left">Employee</th>
                <th className="px-3 py-2 text-left">Effective</th>
                <th className="px-3 py-2 text-right">Basic</th>
                <th className="px-3 py-2 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignments.slice(0, 15).map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2">
                    <div className="font-medium">{a.employeeName}</div>
                    {a.changeReason && <div className="text-xs text-slate-400">{a.changeReason}</div>}
                  </td>
                  <td className="px-3 py-2 text-xs">{a.effectiveFrom.slice(0, 10)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatInr(a.basicPay)}</td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      status={assignmentDisplayStatus(a.status, a.effectiveFrom)}
                      color={
                        a.status === "ACTIVE"
                          ? "#16a34a"
                          : a.status === "APPROVED"
                            ? "#2563eb"
                            : a.status === "PENDING_APPROVAL"
                              ? "#d97706"
                              : a.status === "REJECTED"
                                ? "#dc2626"
                                : "#64748b"
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
