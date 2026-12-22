"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Download, Upload } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import { GovernanceState, PayrollSubNav, payrollStatusColor } from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type PreviewRow = {
  rowNumber: number;
  email?: string;
  employeeId?: string;
  basicPay?: number;
  effectiveFrom?: string;
  valid: boolean;
  error?: string;
};

type PreviewResult = {
  importId: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: PreviewRow[];
};

type ImportHistoryRow = {
  id: string;
  fileName: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  committedRows?: number;
  createdAt: string;
};

export default function BulkSalaryImportPage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [history, setHistory] = useState<ImportHistoryRow[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [gov, hist] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/assignments/bulk/history", "GET") as Promise<ImportHistoryRow[]>,
      ]);
      setGovernance(gov);
      setHistory(Array.isArray(hist) ? hist : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load bulk import history.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handlePreview = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/v1/hr/payroll/assignments/bulk/preview", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to preview bulk salary file.");
      }
      setPreview(json.data);
      setMessage(`Preview ready: ${json.data.validRows} valid, ${json.data.invalidRows} invalid rows.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await apiCall(
        `/api/v1/hr/payroll/assignments/bulk/${preview.importId}/commit`,
        "POST",
        {},
      );
      setMessage(`Committed ${res?.committedRows ?? preview.validRows} salary assignments as PENDING_APPROVAL.`);
      setPreview(null);
      setFile(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Commit failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Bulk Salary Import"
        subtitle="4-step workflow: download template, upload CSV/XLSX, review validation, and commit pending assignments"
      />
      <PayrollSubNav governance={governance} />

      {message && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">{message}</div>}
      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h2 className="font-semibold text-sm text-slate-900">Step 1: Download Import Template</h2>
          <p className="text-xs text-slate-500">
            Includes eligible school employees and canonical component columns.
          </p>
          <div className="flex gap-2">
            <a
              href="/api/v1/hr/payroll/assignments/bulk/template?format=csv"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" /> CSV Template
            </a>
            <a
              href="/api/v1/hr/payroll/assignments/bulk/template?format=xlsx"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" /> XLSX Template
            </a>
          </div>
        </div>

        <form onSubmit={handlePreview} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h2 className="font-semibold text-sm text-slate-900">Step 2: Upload & Preview</h2>
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-slate-600"
          />
          <button
            disabled={busy || !file}
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" /> {busy ? "Validating..." : "Validate & Preview"}
          </button>
        </form>
      </div>

      {preview && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 mb-6 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-slate-900">
                Step 3 & 4: Review Rows ({preview.validRows} valid / {preview.invalidRows} invalid)
              </h3>
            </div>
            <button
              disabled={busy || preview.validRows === 0}
              onClick={handleCommit}
              className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 disabled:opacity-50"
            >
              Commit {preview.validRows} Valid Rows
            </button>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2 text-left">Row</th>
                  <th className="px-3 py-2 text-left">Employee</th>
                  <th className="px-3 py-2 text-left">Effective</th>
                  <th className="px-3 py-2 text-right">Basic Pay</th>
                  <th className="px-3 py-2 text-left">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td className="px-3 py-2">{r.rowNumber}</td>
                    <td className="px-3 py-2">{r.email || r.employeeId || "—"}</td>
                    <td className="px-3 py-2">{r.effectiveFrom || "—"}</td>
                    <td className="px-3 py-2 text-right font-mono">{r.basicPay ?? "—"}</td>
                    <td className="px-3 py-2">
                      {r.valid ? (
                        <span className="text-emerald-700 font-medium">Valid</span>
                      ) : (
                        <span className="text-rose-700">{r.error}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
          Import History
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2 text-left">File</th>
              <th className="px-4 py-2 text-left">Status</th>
              <th className="px-4 py-2 text-right">Valid / Total</th>
              <th className="px-4 py-2 text-left">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {history.map((h) => (
              <tr key={h.id}>
                <td className="px-4 py-2">{h.fileName}</td>
                <td className="px-4 py-2"><StatusBadge status={h.status} color={payrollStatusColor(h.status)} /></td>
                <td className="px-4 py-2 text-right font-mono">{h.validRows} / {h.totalRows}</td>
                <td className="px-4 py-2 text-xs text-slate-500">{h.createdAt.slice(0, 10)}</td>
              </tr>
            ))}
            {history.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">No bulk imports yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
