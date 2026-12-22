"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import { GovernanceState, PayrollSubNav, formatInr, payrollStatusColor } from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type Run = {
  id: string;
  month: number;
  year: number;
  status: string;
  totalGross: number | string;
  totalDeductions: number | string;
  totalNet: number | string;
  paymentMode?: string | null;
  paymentReference?: string | null;
};

type RunItem = {
  id: string;
  employeeNameSnapshot: string;
  employeeIdSnapshot?: string | null;
  basicPay: number | string;
  grossEarnings: number | string;
  statutoryDeductions: number | string;
  otherDeductions: number | string;
  netPay: number | string;
  unpaidUnits: number | string;
};

const now = new Date();

export default function PayrollRunsPage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [items, setItems] = useState<RunItem[]>([]);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [paymentMode, setPaymentMode] = useState<"BANK" | "CASH">("BANK");
  const [paymentReference, setPaymentReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [gov, runRows] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/runs", "GET") as Promise<Run[]>,
      ]);
      setGovernance(gov);
      setRuns(Array.isArray(runRows) ? runRows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load payroll runs.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadItems = async (runId: string) => {
    setSelectedRunId(runId);
    try {
      const rows = (await apiCall(`/api/v1/hr/payroll/runs/${runId}/items`, "GET")) as RunItem[];
      setItems(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load run items.");
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const created = await apiCall("/api/v1/hr/payroll/runs", "POST", { month, year });
      setMessage(`Draft payroll run generated (${formatInr(created?.totalNet)}).`);
      await load();
      if (created?.id) await loadItems(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to generate payroll draft.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (runId: string, action: "approve" | "lock" | "delete") => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      if (action === "delete") {
        await apiCall(`/api/v1/hr/payroll/runs/${runId}`, "DELETE");
        setMessage("Draft payroll run deleted.");
        if (selectedRunId === runId) {
          setSelectedRunId(null);
          setItems([]);
        }
      } else {
        await apiCall(`/api/v1/hr/payroll/runs/${runId}/${action}`, "POST", {});
        setMessage(`Payroll run ${action}ed.`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} run.`);
    } finally {
      setBusy(false);
    }
  };

  const handlePay = async (runId: string) => {
    if (paymentReference.trim().length < 4) {
      setError("Enter a valid payment reference (4–100 characters) before recording payment.");
      return;
    }
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall(`/api/v1/hr/payroll/runs/${runId}/pay`, "POST", {
        paymentMode,
        paymentReference: paymentReference.trim(),
      });
      setPaymentReference("");
      setMessage("Payroll payment recorded and double-entry ledger transaction posted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record payroll payment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PageHeader
        title="Payroll Runs"
        subtitle="Generate monthly payroll drafts, enforce maker-checker approvals, lock snapshots, and post ledger disbursements"
      />
      <PayrollSubNav governance={governance} />

      {message && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">{message}</div>}
      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <form onSubmit={handleGenerate} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-end gap-3 text-sm">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Month</label>
            <input type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-24 px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Year</label>
            <input type="number" min={2020} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-28 px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800">
            Generate Draft Run
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-end gap-3 text-sm">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Disbursement Mode</label>
            <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as "BANK" | "CASH")} className="px-3 py-2 border border-slate-200 rounded-lg">
              <option value="BANK">BANK</option>
              <option value="CASH">CASH</option>
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs text-slate-500 mb-1">Bank / UTR Payment Reference</label>
            <input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="e.g. UTR-NOV-2026-001" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden mb-6">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2.5 text-left">Period</th>
              <th className="px-4 py-2.5 text-left">Status</th>
              <th className="px-4 py-2.5 text-right">Gross</th>
              <th className="px-4 py-2.5 text-right">Deductions</th>
              <th className="px-4 py-2.5 text-right">Net Payable</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {runs.map((r) => (
              <tr key={r.id} className={selectedRunId === r.id ? "bg-slate-50" : ""}>
                <td className="px-4 py-2.5 font-medium">
                  <button onClick={() => loadItems(r.id)} className="hover:underline text-left">
                    {r.year}-{String(r.month).padStart(2, "0")}
                  </button>
                </td>
                <td className="px-4 py-2.5"><StatusBadge status={r.status} color={payrollStatusColor(r.status)} /></td>
                <td className="px-4 py-2.5 text-right font-mono">{formatInr(r.totalGross)}</td>
                <td className="px-4 py-2.5 text-right font-mono">{formatInr(r.totalDeductions)}</td>
                <td className="px-4 py-2.5 text-right font-mono font-semibold">{formatInr(r.totalNet)}</td>
                <td className="px-4 py-2.5 text-right space-x-1.5">
                  <button onClick={() => loadItems(r.id)} className="px-2 py-1 rounded border border-slate-200 text-xs">Items</button>
                  {r.status === "DRAFT" && (
                    <>
                      <button disabled={busy} onClick={() => runAction(r.id, "approve")} className="px-2 py-1 rounded bg-emerald-700 text-white text-xs">Approve</button>
                      <button disabled={busy} onClick={() => runAction(r.id, "delete")} className="px-2 py-1 rounded bg-rose-700 text-white text-xs">Delete</button>
                    </>
                  )}
                  {r.status === "APPROVED" && (
                    <button disabled={busy} onClick={() => runAction(r.id, "lock")} className="px-2 py-1 rounded bg-indigo-700 text-white text-xs">Lock</button>
                  )}
                  {r.status === "LOCKED" && (
                    <button disabled={busy} onClick={() => handlePay(r.id)} className="px-2 py-1 rounded bg-slate-900 text-white text-xs">Record Pay</button>
                  )}
                  <a href={`/api/v1/hr/payroll/register/${r.id}.csv`} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-xs">
                    <Download className="h-3 w-3" /> CSV
                  </a>
                </td>
              </tr>
            ))}
            {runs.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">No payroll runs yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {selectedRunId && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Run Items Breakdown ({items.length})
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Employee</th>
                <th className="px-4 py-2 text-right">Basic</th>
                <th className="px-4 py-2 text-right">Gross</th>
                <th className="px-4 py-2 text-right">Statutory</th>
                <th className="px-4 py-2 text-right">Other Ded.</th>
                <th className="px-4 py-2 text-right">Unpaid</th>
                <th className="px-4 py-2 text-right">Net Pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-2">{it.employeeNameSnapshot}</td>
                  <td className="px-4 py-2 text-right font-mono">{formatInr(it.basicPay)}</td>
                  <td className="px-4 py-2 text-right font-mono">{formatInr(it.grossEarnings)}</td>
                  <td className="px-4 py-2 text-right font-mono">{formatInr(it.statutoryDeductions)}</td>
                  <td className="px-4 py-2 text-right font-mono">{formatInr(it.otherDeductions)}</td>
                  <td className="px-4 py-2 text-right font-mono">{it.unpaidUnits}</td>
                  <td className="px-4 py-2 text-right font-mono font-semibold">{formatInr(it.netPay)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
