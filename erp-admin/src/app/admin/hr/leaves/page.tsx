"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import { GovernanceState, PayrollSubNav, payrollStatusColor } from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type Employee = { id: string; name: string; role: string };
type LeaveRequest = {
  id: string;
  userId: string;
  employeeName?: string;
  leaveType: string;
  isPaid: boolean;
  startDate: string;
  endDate: string;
  days: number | string;
  status: string;
  reason?: string | null;
};

const now = new Date();

export default function LeaveManagementPage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [allocUserId, setAllocUserId] = useState("");
  const [allocYear, setAllocYear] = useState(now.getFullYear());
  const [allocType, setAllocType] = useState("CASUAL");
  const [allocDays, setAllocDays] = useState("12");

  const [leaveType, setLeaveType] = useState("CASUAL");
  const [isPaid, setIsPaid] = useState(true);
  const [startDate, setStartDate] = useState(now.toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(now.toISOString().slice(0, 10));
  const [reason, setReason] = useState("");

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [gov, emps, reqs] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/employees", "GET") as Promise<Employee[]>,
        apiCall("/api/v1/hr/staff-attendance/leaves", "GET") as Promise<LeaveRequest[]>,
      ]);
      setGovernance(gov);
      setEmployees(Array.isArray(emps) ? emps : []);
      setLeaves(Array.isArray(reqs) ? reqs : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load leave management.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAllocate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall("/api/v1/hr/staff-attendance/leave-balances", "PUT", {
        userId: allocUserId,
        year: allocYear,
        leaveType: allocType,
        allocated: Number(allocDays),
      });
      setMessage("Leave balance allocated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to allocate balance.");
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall("/api/v1/hr/staff-attendance/leaves", "POST", {
        leaveType,
        isPaid,
        startDate,
        endDate,
        reason: reason.trim() || undefined,
      });
      setReason("");
      setMessage("Leave request submitted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit leave request.");
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (id: string, action: "approve" | "reject") => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall(`/api/v1/hr/staff-attendance/leaves/${id}/${action}`, "POST", {
        reason: action === "reject" ? "Rejected by HR/Admin" : undefined,
      });
      setMessage(`Leave request ${action}d.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} leave.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Leave Management"
        subtitle="Allocate annual leave balances, submit leave requests, and process approvals"
      />
      <PayrollSubNav governance={governance} />

      {message && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">{message}</div>}
      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <form onSubmit={handleAllocate} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-slate-900">Allocate Annual Leave Balance</h2>
          <select required value={allocUserId} onChange={(e) => setAllocUserId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
            <option value="">Select Employee…</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name} ({e.role})</option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input type="number" value={allocYear} onChange={(e) => setAllocYear(Number(e.target.value))} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <select value={allocType} onChange={(e) => setAllocType(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
              <option value="CASUAL">CASUAL</option>
              <option value="SICK">SICK</option>
              <option value="EARNED">EARNED</option>
              <option value="UNPAID">UNPAID</option>
            </select>
            <input type="number" step="0.5" min="0" value={allocDays} onChange={(e) => setAllocDays(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium">
            Save Balance
          </button>
        </form>

        <form onSubmit={handleApply} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-slate-900">Submit Leave Request (Self)</h2>
          <div className="grid grid-cols-2 gap-2">
            <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
              <option value="CASUAL">CASUAL</option>
              <option value="SICK">SICK</option>
              <option value="EARNED">EARNED</option>
              <option value="UNPAID">UNPAID</option>
            </select>
            <label className="flex items-center gap-2 text-xs px-2">
              <input type="checkbox" checked={isPaid} onChange={(e) => setIsPaid(e.target.checked)} /> Paid Leave
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium">
            Submit Leave
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
          Leave Requests ({leaves.length})
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Employee</th>
              <th className="px-4 py-2 text-left">Type</th>
              <th className="px-4 py-2 text-left">Period</th>
              <th className="px-4 py-2 text-right">Days</th>
              <th className="px-4 py-2 text-left">Status</th>
              <th className="px-4 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leaves.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2">{l.employeeName || l.userId}</td>
                <td className="px-4 py-2 text-xs">{l.leaveType} ({l.isPaid ? "Paid" : "Unpaid"})</td>
                <td className="px-4 py-2 text-xs">{l.startDate.slice(0, 10)} → {l.endDate.slice(0, 10)}</td>
                <td className="px-4 py-2 text-right font-mono">{l.days}</td>
                <td className="px-4 py-2"><StatusBadge status={l.status} color={payrollStatusColor(l.status)} /></td>
                <td className="px-4 py-2 text-right space-x-2">
                  {l.status === "PENDING" && (
                    <>
                      <button onClick={() => handleDecision(l.id, "approve")} className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs">
                        Approve
                      </button>
                      <button onClick={() => handleDecision(l.id, "reject")} className="px-2.5 py-1 rounded bg-rose-700 text-white text-xs">
                        Reject
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {leaves.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">No leave requests.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
