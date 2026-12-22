"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import { GovernanceState, PayrollSubNav, formatInr, payrollStatusColor } from "@/components/payroll/PayrollSubNav";
import { useAuth } from "@/lib/auth-context";
import { apiCall } from "@/lib/api-hooks";

type Assignment = {
  id: string;
  employeeName: string;
  basicPay: number | string;
  effectiveFrom: string;
  status: string;
  createdById: string;
  changeReason?: string | null;
};

type BankAccount = {
  userId: string;
  employeeName: string;
  beneficiaryName: string;
  accountNumberMasked: string;
  ifscCode: string;
  status: string;
  updatedById: string;
  changeReason?: string | null;
};

type Run = {
  id: string;
  month: number;
  year: number;
  status: string;
  totalNet: number | string;
  createdById: string;
};

export default function ApprovalInboxPage() {
  const { user } = useAuth();
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selectedApproverId, setSelectedApproverId] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [gov, assigns, bankRows, runRows] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/assignments", "GET") as Promise<Assignment[]>,
        apiCall("/api/v1/hr/payroll/bank-details", "GET") as Promise<BankAccount[]>,
        apiCall("/api/v1/hr/payroll/runs", "GET") as Promise<Run[]>,
      ]);
      setGovernance(gov);
      setSelectedApproverId(gov.designatedApproverId || "");
      setAssignments((Array.isArray(assigns) ? assigns : []).filter((a) => a.status === "PENDING_APPROVAL"));
      setBanks((Array.isArray(bankRows) ? bankRows : []).filter((b) => b.status === "PENDING_APPROVAL"));
      setRuns((Array.isArray(runRows) ? runRows : []).filter((r) => r.status === "DRAFT"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load approval inbox.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDesignate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedApproverId) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall("/api/v1/hr/payroll/governance/designate-approver", "POST", {
        userId: selectedApproverId,
      });
      setMessage("Designated second payroll approver updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to designate second approver.");
    } finally {
      setBusy(false);
    }
  };

  const actAssignment = async (id: string, action: "approve" | "reject") => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall(`/api/v1/hr/payroll/assignments/${id}/${action}`, "POST", {
        decisionReason: decisionReason.trim() || undefined,
        reason: action === "reject" ? decisionReason.trim() || "Rejected during review" : undefined,
      });
      setMessage(`Salary assignment ${action}d.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} assignment.`);
    } finally {
      setBusy(false);
    }
  };

  const actBank = async (userId: string, action: "approve" | "reject") => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall(`/api/v1/hr/payroll/bank-details/${userId}/${action}`, "POST", {
        reason: action === "reject" ? decisionReason.trim() || "Verification failed" : undefined,
      });
      setMessage(`Bank details ${action}d.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} bank details.`);
    } finally {
      setBusy(false);
    }
  };

  const approveRun = async (runId: string) => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall(`/api/v1/hr/payroll/runs/${runId}/approve`, "POST", {});
      setMessage("Payroll run approved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to approve payroll run.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Payroll Approval Inbox"
        subtitle="Maker-checker queue for salary revisions, encrypted bank details, draft payroll runs, and governance"
      />
      <PayrollSubNav governance={governance} />

      {message && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">{message}</div>}
      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <form onSubmit={handleDesignate} className="rounded-xl border border-slate-200 bg-white p-4 mb-6 flex flex-wrap items-end gap-3 text-sm">
        <div className="flex-1 min-w-[240px]">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            <ShieldCheck className="inline h-3.5 w-3.5 mr-1 text-emerald-600" />
            Second Approver Governance ({governance?.erpAdminCount ?? 0} ERP Admin(s))
          </label>
          <select
            value={selectedApproverId}
            onChange={(e) => setSelectedApproverId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          >
            <option value="">Select eligible staff member as second approver…</option>
            {(governance?.eligibleSecondApprovers ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>
        </div>
        <button disabled={busy || !selectedApproverId} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50">
          Designate Second Approver
        </button>
      </form>

      <div className="mb-4">
        <input
          value={decisionReason}
          onChange={(e) => setDecisionReason(e.target.value)}
          placeholder="Optional approval note / required rejection reason (3–500 chars)"
          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        />
      </div>

      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Pending Salary Assignments ({assignments.length})
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Employee</th>
                <th className="px-4 py-2 text-left">Effective</th>
                <th className="px-4 py-2 text-right">Basic Pay</th>
                <th className="px-4 py-2 text-left">Reason</th>
                <th className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignments.map((a) => {
                const isSelf = a.createdById === user?.id;
                return (
                  <tr key={a.id}>
                    <td className="px-4 py-2 font-medium">{a.employeeName}</td>
                    <td className="px-4 py-2 text-xs">{a.effectiveFrom.slice(0, 10)}</td>
                    <td className="px-4 py-2 text-right font-mono">{formatInr(a.basicPay)}</td>
                    <td className="px-4 py-2 text-xs text-slate-500">{a.changeReason || "—"}</td>
                    <td className="px-4 py-2 text-right space-x-2">
                      {isSelf ? (
                        <span className="text-xs text-amber-700">Maker cannot self-approve</span>
                      ) : (
                        <>
                          <button disabled={busy} onClick={() => actAssignment(a.id, "approve")} className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs">Approve</button>
                          <button disabled={busy} onClick={() => actAssignment(a.id, "reject")} className="px-2.5 py-1 rounded bg-rose-700 text-white text-xs">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {assignments.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-5 text-center text-xs text-slate-500">No pending salary assignments.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Pending Bank Account Changes ({banks.length})
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Employee</th>
                <th className="px-4 py-2 text-left">Beneficiary</th>
                <th className="px-4 py-2 text-left">Masked Account</th>
                <th className="px-4 py-2 text-left">IFSC</th>
                <th className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {banks.map((b) => {
                const isSelf = b.updatedById === user?.id;
                return (
                  <tr key={b.userId}>
                    <td className="px-4 py-2 font-medium">{b.employeeName}</td>
                    <td className="px-4 py-2 text-xs">{b.beneficiaryName}</td>
                    <td className="px-4 py-2 font-mono text-xs">{b.accountNumberMasked}</td>
                    <td className="px-4 py-2 font-mono text-xs">{b.ifscCode}</td>
                    <td className="px-4 py-2 text-right space-x-2">
                      {isSelf ? (
                        <span className="text-xs text-amber-700">Maker cannot self-approve</span>
                      ) : (
                        <>
                          <button disabled={busy} onClick={() => actBank(b.userId, "approve")} className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs">Approve</button>
                          <button disabled={busy} onClick={() => actBank(b.userId, "reject")} className="px-2.5 py-1 rounded bg-rose-700 text-white text-xs">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {banks.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-5 text-center text-xs text-slate-500">No pending bank changes.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Draft Payroll Runs ({runs.length})
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Period</th>
                <th className="px-4 py-2 text-left">Status</th>
                <th className="px-4 py-2 text-right">Net Payable</th>
                <th className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.map((r) => {
                const isSelf = r.createdById === user?.id;
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-2 font-medium">{r.year}-{String(r.month).padStart(2, "0")}</td>
                    <td className="px-4 py-2"><StatusBadge status={r.status} color={payrollStatusColor(r.status)} /></td>
                    <td className="px-4 py-2 text-right font-mono">{formatInr(r.totalNet)}</td>
                    <td className="px-4 py-2 text-right">
                      {isSelf ? (
                        <span className="text-xs text-amber-700">Maker cannot self-approve</span>
                      ) : (
                        <button disabled={busy} onClick={() => approveRun(r.id)} className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs">
                          Approve Run
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {runs.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-5 text-center text-xs text-slate-500">No draft payroll runs waiting for approval.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
