"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import { GovernanceState, PayrollSubNav, payrollStatusColor } from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type Employee = { id: string; name: string; role: string; employeeId?: string | null };
type AttendanceRow = {
  id: string;
  userId: string;
  employeeName?: string;
  date: string;
  status: string;
  units: number | string;
  source?: string;
  remarks?: string | null;
};

const now = new Date();

export default function StaffAttendancePage() {
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [userId, setUserId] = useState("");
  const [date, setDate] = useState(now.toISOString().slice(0, 10));
  const [status, setStatus] = useState("PRESENT");
  const [units, setUnits] = useState("1");
  const [remarks, setRemarks] = useState("");
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [gov, emps, att] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/employees", "GET") as Promise<Employee[]>,
        apiCall(`/api/v1/hr/staff-attendance/attendance?date=${encodeURIComponent(date)}`, "GET") as Promise<AttendanceRow[]>,
      ]);
      setGovernance(gov);
      setEmployees(Array.isArray(emps) ? emps : []);
      setRecords(Array.isArray(att) ? att : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load staff attendance.");
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMark = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall("/api/v1/hr/staff-attendance/attendance", "POST", {
        userId: userId || undefined,
        date,
        status,
        units: Number(units),
        remarks: remarks.trim() || undefined,
      });
      setRemarks("");
      setMessage("Attendance saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save attendance.");
    } finally {
      setBusy(false);
    }
  };

  const handleSyncToPayroll = async () => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const res = await apiCall("/api/v1/hr/staff-attendance/sync-to-payroll", "POST", {
        month,
        year,
      });
      setMessage(
        `Synced staff attendance to payroll (${res?.synced ?? 0} synced, ${res?.skippedManual ?? 0} manual overrides preserved).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync attendance to payroll.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Staff Attendance"
        subtitle="Record daily staff attendance and sync unpaid absences to the monthly payroll run"
      />
      <PayrollSubNav governance={governance} />

      {message && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">{message}</div>}
      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <form onSubmit={handleMark} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-slate-900">Mark Employee Attendance</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select required value={userId} onChange={(e) => setUserId(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
              <option value="">Select Employee…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.role})</option>
              ))}
            </select>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select value={status} onChange={(e) => {
              const s = e.target.value;
              setStatus(s);
              if (s === "HALF_DAY") setUnits("0.5");
              else setUnits("1");
            }} className="px-3 py-2 border border-slate-200 rounded-lg">
              <option value="PRESENT">PRESENT</option>
              <option value="ABSENT">ABSENT</option>
              <option value="HALF_DAY">HALF_DAY</option>
              <option value="PAID_LEAVE">PAID_LEAVE</option>
              <option value="UNPAID_LEAVE">UNPAID_LEAVE</option>
            </select>
            <input type="number" step="0.5" min="0.5" max="2" value={units} onChange={(e) => setUnits(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks" className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium">
            Save Attendance
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-slate-900">Sync to Payroll</h2>
          <p className="text-xs text-slate-500">
            Canonical sync updates unpaid absences for the selected month while preserving manual overrides.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input type="number" min={2020} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <button
            disabled={busy}
            onClick={handleSyncToPayroll}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Sync to Payroll
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
          Attendance Log for {date}
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Employee</th>
              <th className="px-4 py-2 text-left">Status</th>
              <th className="px-4 py-2 text-right">Units</th>
              <th className="px-4 py-2 text-left">Source</th>
              <th className="px-4 py-2 text-left">Remarks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {records.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2">{r.employeeName || r.userId}</td>
                <td className="px-4 py-2"><StatusBadge status={r.status} color={payrollStatusColor(r.status)} /></td>
                <td className="px-4 py-2 text-right font-mono">{r.units}</td>
                <td className="px-4 py-2 text-xs text-slate-500">{r.source || "MANUAL"}</td>
                <td className="px-4 py-2 text-xs text-slate-500">{r.remarks || "—"}</td>
              </tr>
            ))}
            {records.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500">No attendance marked for {date}.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
