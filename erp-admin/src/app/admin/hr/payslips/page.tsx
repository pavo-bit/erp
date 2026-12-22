"use client";

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import { GovernanceState, PayrollSubNav, formatInr, payrollStatusColor } from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type Run = {
  id: string;
  month: number;
  year: number;
  status: string;
  totalNet: number | string;
};

type MyPayslip = {
  id: string;
  month: number;
  year: number;
  runStatus: string;
  netPay: number | string;
  grossEarnings: number | string;
};

export default function PayslipsAndExportsPage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [myPayslips, setMyPayslips] = useState<MyPayslip[]>([]);
  const [customHeaders, setCustomHeaders] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [gov, runRows, mine] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/runs", "GET") as Promise<Run[]>,
        apiCall("/api/v1/hr/payroll/payslips/me", "GET") as Promise<MyPayslip[]>,
      ]);
      setGovernance(gov);
      setRuns(Array.isArray(runRows) ? runRows : []);
      setMyPayslips(Array.isArray(mine) ? mine : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load payslips & exports.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const exportRuns = runs.filter((r) => ["APPROVED", "LOCKED", "PAID"].includes(r.status));
  const headerParam = customHeaders.trim()
    ? `?headers=${encodeURIComponent(customHeaders.trim())}`
    : "";

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Payslips & Bank Exports"
        subtitle="Download deterministic PDF payslips and generate finance-verified bank-transfer CSV files"
      />
      <PayrollSubNav governance={governance} />

      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            My Payslips ({myPayslips.length})
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Period</th>
                <th className="px-4 py-2 text-left">Status</th>
                <th className="px-4 py-2 text-right">Net Pay</th>
                <th className="px-4 py-2 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myPayslips.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2">{p.year}-{String(p.month).padStart(2, "0")}</td>
                  <td className="px-4 py-2"><StatusBadge status={p.runStatus} color={payrollStatusColor(p.runStatus)} /></td>
                  <td className="px-4 py-2 text-right font-mono">{formatInr(p.netPay)}</td>
                  <td className="px-4 py-2 text-right">
                    <a
                      href={`/api/v1/hr/payroll/payslips/${p.id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 text-white text-xs"
                    >
                      <Download className="h-3 w-3" /> PDF
                    </a>
                  </td>
                </tr>
              ))}
              {myPayslips.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">No personal payslips yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div>
            <h2 className="font-semibold text-sm text-slate-900">Finance Bank-Transfer CSV Export</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Requires approved employee bank details and PAYROLL_EXPORT permission. Exporting does not auto-mark runs as PAID.
            </p>
          </div>
          <input
            value={customHeaders}
            onChange={(e) => setCustomHeaders(e.target.value)}
            placeholder="Optional 6 comma-separated custom CSV headers"
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {exportRuns.map((r) => (
              <div key={r.id} className="px-3 py-2.5 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium">{r.year}-{String(r.month).padStart(2, "0")}</span>
                  <span className="ml-2 text-xs font-mono text-slate-500">{formatInr(r.totalNet)}</span>
                </div>
                <a
                  href={`/api/v1/hr/payroll/runs/${r.id}/bank-export${headerParam}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-700 text-white text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5" /> Bank CSV
                </a>
              </div>
            ))}
            {exportRuns.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-slate-500">No approved/locked payroll runs available for export.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
