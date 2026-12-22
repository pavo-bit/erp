"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import {
  GovernanceState,
  PayrollSubNav,
  assignmentDisplayStatus,
  formatInr,
  payrollStatusColor,
} from "@/components/payroll/PayrollSubNav";
import { apiCall } from "@/lib/api-hooks";

type TabKey = "overview" | "salary" | "bank" | "attendance" | "leaves" | "payslips";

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
  effectiveTo?: string | null;
  status: string;
  version?: number;
  changeReason?: string | null;
  components?: Array<{ code: string; name: string; kind: string; calculation: string; amount?: number; percentage?: number }>;
};

type BankAccount = {
  userId: string;
  beneficiaryName: string;
  bankName?: string | null;
  accountNumberMasked: string;
  ifscCode: string;
  accountType: string;
  status: string;
  rejectionReason?: string | null;
};

type AttendanceRow = {
  id: string;
  date: string;
  status: string;
  units: number | string;
  remarks?: string | null;
};

type LeaveBalance = {
  leaveType: string;
  allocated: number | string;
  used: number | string;
  remaining: number | string;
};

type LeaveRequest = {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number | string;
  status: string;
  reason?: string | null;
};

type PayslipItem = {
  id: string;
  month: number;
  year: number;
  netPay: number | string;
  grossEarnings: number | string;
  runStatus: string;
};

export default function EmployeeProfilePage() {
  const params = useParams<{ id: string }>();
  const userId = String(params?.id ?? "");
  const [tab, setTab] = useState<TabKey>("overview");
  const [governance, setGovernance] = useState<GovernanceState | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [bank, setBank] = useState<BankAccount | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [payslips, setPayslips] = useState<PayslipItem[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Bank edit form
  const [beneficiaryName, setBeneficiaryName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [accountType, setAccountType] = useState("SAVINGS");
  const [changeReason, setChangeReason] = useState("");

  const load = useCallback(async () => {
    if (!userId) return;
    setError("");
    try {
      const year = new Date().getFullYear();
      const [gov, emps, assigns, bankList, attRows, balRows, leaveRows] = await Promise.all([
        apiCall("/api/v1/hr/payroll/governance", "GET") as Promise<GovernanceState>,
        apiCall("/api/v1/hr/payroll/employees", "GET") as Promise<Employee[]>,
        apiCall("/api/v1/hr/payroll/assignments", "GET") as Promise<Assignment[]>,
        apiCall("/api/v1/hr/payroll/bank-details", "GET") as Promise<BankAccount[]>,
        apiCall(`/api/v1/hr/staff-attendance/attendance?userId=${encodeURIComponent(userId)}`, "GET") as Promise<AttendanceRow[]>,
        apiCall(`/api/v1/hr/staff-attendance/leave-balances?userId=${encodeURIComponent(userId)}&year=${year}`, "GET") as Promise<LeaveBalance[]>,
        apiCall(`/api/v1/hr/staff-attendance/leaves?userId=${encodeURIComponent(userId)}`, "GET") as Promise<LeaveRequest[]>,
      ]);
      setGovernance(gov);
      const foundEmp = (Array.isArray(emps) ? emps : []).find((e) => e.id === userId) ?? null;
      setEmployee(foundEmp);
      setAssignments((Array.isArray(assigns) ? assigns : []).filter((a) => a.userId === userId));
      const foundBank = (Array.isArray(bankList) ? bankList : []).find((b) => b.userId === userId) ?? null;
      setBank(foundBank);
      if (foundBank) {
        setBeneficiaryName(foundBank.beneficiaryName);
        setBankName(foundBank.bankName || "");
        setIfscCode(foundBank.ifscCode);
        setAccountType(foundBank.accountType || "SAVINGS");
      } else if (foundEmp) {
        setBeneficiaryName(foundEmp.name);
      }
      setAttendance(Array.isArray(attRows) ? attRows : []);
      setBalances(Array.isArray(balRows) ? balRows : []);
      setLeaves(Array.isArray(leaveRows) ? leaveRows : []);

      // Load payslips from recent runs for this employee
      const runs = (await apiCall("/api/v1/hr/payroll/runs", "GET")) as Array<{ id: string; month: number; year: number; status: string }>;
      const collected: PayslipItem[] = [];
      for (const r of (Array.isArray(runs) ? runs : []).slice(0, 6)) {
        const items = (await apiCall(`/api/v1/hr/payroll/runs/${r.id}/items`, "GET")) as Array<any>;
        for (const it of Array.isArray(items) ? items : []) {
          if (it.userId === userId) {
            collected.push({
              id: it.id,
              month: r.month,
              year: r.year,
              netPay: it.netPay,
              grossEarnings: it.grossEarnings,
              runStatus: r.status,
            });
          }
        }
      }
      setPayslips(collected);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load employee profile.");
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveBank = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiCall(`/api/v1/hr/payroll/bank-details/${userId}`, "PUT", {
        beneficiaryName,
        bankName: bankName || null,
        accountNumber,
        ifscCode,
        accountType,
        changeReason: changeReason || undefined,
      });
      setAccountNumber("");
      setChangeReason("");
      setMessage("Encrypted bank details submitted for maker-checker approval.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bank details.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-3">
        <Link href="/admin/hr/employees" className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Employee Directory
        </Link>
      </div>
      <PageHeader
        title={employee ? employee.name : "Employee Profile"}
        subtitle={employee ? `${employee.role} • ${employee.employeeId || employee.email}` : "Loading employee profile..."}
      />
      <PayrollSubNav governance={governance} />

      {message && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">{message}</div>}
      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      <div className="flex flex-wrap gap-2 mb-5">
        {(
          [
            ["overview", "Overview"],
            ["salary", "Salary Structure"],
            ["bank", "Bank Details"],
            ["attendance", "Attendance"],
            ["leaves", "Leaves"],
            ["payslips", "Payslips"],
          ] as Array<[TabKey, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
              tab === k ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-sm">
            <h3 className="font-semibold text-slate-900">Employee Identity</h3>
            <p><span className="text-slate-500">Name:</span> {employee?.name}</p>
            <p><span className="text-slate-500">Email:</span> {employee?.email}</p>
            <p><span className="text-slate-500">Role:</span> {employee?.role}</p>
            <p><span className="text-slate-500">Department:</span> {employee?.department || "—"}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-sm">
            <h3 className="font-semibold text-slate-900">Compensation & Bank Summary</h3>
            <p>
              <span className="text-slate-500">Current Basic Pay:</span>{" "}
              {assignments[0] ? formatInr(assignments[0].basicPay) : "Unassigned"}
            </p>
            <p>
              <span className="text-slate-500">Bank Account:</span>{" "}
              {bank ? `${bank.accountNumberMasked} (${bank.ifscCode}) — ${bank.status}` : "Not configured"}
            </p>
          </div>
        </div>
      )}

      {tab === "salary" && (
        <div className="space-y-3">
          {assignments.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900">Version {a.version ?? 1}</span>
                  <span className="text-xs text-slate-500 ml-2">Effective {a.effectiveFrom.slice(0, 10)}</span>
                </div>
                <StatusBadge
                  status={assignmentDisplayStatus(a.status, a.effectiveFrom)}
                  color={payrollStatusColor(a.status)}
                />
              </div>
              <p className="text-sm mt-2">Basic Pay: <strong className="font-mono">{formatInr(a.basicPay)}</strong></p>
              {a.changeReason && <p className="text-xs text-slate-500 mt-1">Reason: {a.changeReason}</p>}
              {Array.isArray(a.components) && a.components.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {a.components.map((c) => (
                    <span key={c.code} className="px-2 py-0.5 rounded bg-slate-100 text-xs text-slate-700">
                      {c.code} ({c.kind}): {c.calculation === "FIXED" ? formatInr(c.amount) : `${c.percentage}%`}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {assignments.length === 0 && <p className="text-sm text-slate-500">No salary assignments yet.</p>}
        </div>
      )}

      {tab === "bank" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-sm">
            <h3 className="font-semibold text-slate-900">Stored Bank Record (AES-256-GCM Encrypted)</h3>
            {bank ? (
              <>
                <p><span className="text-slate-500">Beneficiary:</span> {bank.beneficiaryName}</p>
                <p><span className="text-slate-500">Bank:</span> {bank.bankName || "—"}</p>
                <p><span className="text-slate-500">Account:</span> <span className="font-mono">{bank.accountNumberMasked}</span></p>
                <p><span className="text-slate-500">IFSC:</span> <span className="font-mono">{bank.ifscCode}</span></p>
                <p><span className="text-slate-500">Status:</span> <StatusBadge status={bank.status} color={payrollStatusColor(bank.status)} /></p>
                {bank.rejectionReason && <p className="text-xs text-rose-700">Rejection reason: {bank.rejectionReason}</p>}
              </>
            ) : (
              <p className="text-slate-500 text-xs">No bank account submitted yet.</p>
            )}
          </div>
          <form onSubmit={handleSaveBank} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm">
            <h3 className="font-semibold text-slate-900">Update Bank Details (Requires Approval)</h3>
            <input required value={beneficiaryName} onChange={(e) => setBeneficiaryName(e.target.value)} placeholder="Beneficiary Name" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            <input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank Name" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            <input required value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account Number (9-18 digits)" className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
            <div className="grid grid-cols-2 gap-2">
              <input required value={ifscCode} onChange={(e) => setIfscCode(e.target.value.toUpperCase())} placeholder="IFSC (e.g. SBIN0001234)" className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
              <select value={accountType} onChange={(e) => setAccountType(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
                <option value="SAVINGS">SAVINGS</option>
                <option value="CURRENT">CURRENT</option>
              </select>
            </div>
            <input value={changeReason} onChange={(e) => setChangeReason(e.target.value)} placeholder="Reason for update (optional)" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50">
              {busy ? "Encrypting..." : "Submit Encrypted Bank Details"}
            </button>
          </form>
        </div>
      )}

      {tab === "attendance" && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Date</th>
                <th className="px-4 py-2 text-left">Status</th>
                <th className="px-4 py-2 text-right">Units</th>
                <th className="px-4 py-2 text-left">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendance.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-2">{row.date.slice(0, 10)}</td>
                  <td className="px-4 py-2"><StatusBadge status={row.status} color={payrollStatusColor(row.status)} /></td>
                  <td className="px-4 py-2 text-right font-mono">{row.units}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{row.remarks || "—"}</td>
                </tr>
              ))}
              {attendance.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">No attendance records.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "leaves" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {balances.map((b) => (
              <div key={b.leaveType} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
                <div className="text-xs text-slate-500">{b.leaveType}</div>
                <div className="font-semibold text-slate-900 mt-1">
                  {b.remaining} remaining <span className="text-xs font-normal text-slate-500">({b.used} / {b.allocated})</span>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2 text-left">Type</th>
                  <th className="px-4 py-2 text-left">Dates</th>
                  <th className="px-4 py-2 text-right">Days</th>
                  <th className="px-4 py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaves.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2">{l.leaveType}</td>
                    <td className="px-4 py-2 text-xs">{l.startDate.slice(0, 10)} → {l.endDate.slice(0, 10)}</td>
                    <td className="px-4 py-2 text-right font-mono">{l.days}</td>
                    <td className="px-4 py-2"><StatusBadge status={l.status} color={payrollStatusColor(l.status)} /></td>
                  </tr>
                ))}
                {leaves.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">No leave requests.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "payslips" && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Period</th>
                <th className="px-4 py-2 text-left">Run Status</th>
                <th className="px-4 py-2 text-right">Gross</th>
                <th className="px-4 py-2 text-right">Net Pay</th>
                <th className="px-4 py-2 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payslips.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2">{p.year}-{String(p.month).padStart(2, "0")}</td>
                  <td className="px-4 py-2"><StatusBadge status={p.runStatus} color={payrollStatusColor(p.runStatus)} /></td>
                  <td className="px-4 py-2 text-right font-mono">{formatInr(p.grossEarnings)}</td>
                  <td className="px-4 py-2 text-right font-mono font-semibold">{formatInr(p.netPay)}</td>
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
              {payslips.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500">No payslips found in recent runs.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
