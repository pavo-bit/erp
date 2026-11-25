"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BriefcaseBusiness, CalendarDays, CircleDollarSign, FileSpreadsheet, Plus, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { PageHeader, StatCard, StatusBadge } from "@/components/DashboardLayout";
import { useAuth } from "@/lib/auth-context";
import { apiCall } from "@/lib/api-hooks";

type Employee = { id: string; name: string; role: string; employeeId?: string };
type Assignment = { id: string; userId: string; employeeName: string; employeeRole: string; basicPay: number | string; effectiveFrom: string; effectiveTo?: string | null; calendarCode: string; status: string; version?: number; rejectionReason?: string | null; components?: Array<{ code: string }> };
type Run = { id: string; month: number; year: number; status: string; totalGross: number | string; totalDeductions: number | string; totalNet: number | string; paymentReference?: string | null };
type CalendarDay = { date: string; dayType: "WORKING" | "PAID_HOLIDAY" | "UNPAID_HOLIDAY" | "NON_WORKING"; scheduledUnits: number; isPaid: boolean; note?: string };
type Setting = { code: string; enabled: boolean; config: Record<string, unknown> };
type PayrollItem = { id: string; employeeNameSnapshot: string; employeeIdSnapshot?: string; basicPay: number | string; grossEarnings: number | string; statutoryDeductions: number | string; otherDeductions: number | string; netPay: number | string; unpaidUnits: number | string };

const money = (value: number | string | null | undefined) => "₹" + Number(value ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthLabel = (month: number) => new Date(Date.UTC(2020, month - 1, 1)).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });
const now = new Date();

export default function HRPage() {
  const { user } = useAuth();
  const isErpAdmin = user?.role === "ERP_ADMIN";
  const [tab, setTab] = useState<"runs" | "assignments" | "calendar" | "compliance">("runs");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [items, setItems] = useState<PayrollItem[]>([]);
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [settings, setSettings] = useState<Setting[]>([]);
  const [calendarDraft, setCalendarDraft] = useState<CalendarDay[]>([]);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [calendarCode, setCalendarCode] = useState("SCHOOL");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [basicPay, setBasicPay] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(now.toISOString().slice(0, 10));
  const [hra, setHra] = useState("");
  const [pfCovered, setPfCovered] = useState(false);
  const [esiCovered, setEsiCovered] = useState(false);
  const [pfVoluntary, setPfVoluntary] = useState(false);
  const [tdsMonthly, setTdsMonthly] = useState("0");
  const [paidLeaveTypes, setPaidLeaveTypes] = useState("");
  const [unpaidLeaveTypes, setUnpaidLeaveTypes] = useState("");
  const [absenceUserId, setAbsenceUserId] = useState("");
  const [absenceDate, setAbsenceDate] = useState(now.toISOString().slice(0, 10));
  const [absenceUnits, setAbsenceUnits] = useState("1");
  const [absencePaid, setAbsencePaid] = useState(false);
  const [ledgerConfig, setLedgerConfig] = useState<Record<string, string>>({
    salaryExpenseCode: "5010-SAL", bankAccountCode: "1010-BANK", cashAccountCode: "1020-CASH",
    employeeDeductionsPayableCode: "", employerContributionExpenseCode: "", employerContributionsPayableCode: "",
  });

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [employeeRows, assignmentRows, runRows, settingRows] = await Promise.all([
        apiCall("/api/v1/hr/payroll/employees", "GET") as Promise<Employee[]>,
        apiCall("/api/v1/hr/payroll/assignments", "GET") as Promise<Assignment[]>,
        apiCall("/api/v1/hr/payroll/runs", "GET") as Promise<Run[]>,
        apiCall("/api/v1/hr/payroll/statutory-settings", "GET") as Promise<Setting[]>,
      ]) as [Employee[], Assignment[], Run[], Setting[]];
      setEmployees(Array.isArray(employeeRows) ? employeeRows : []);
      setAssignments(Array.isArray(assignmentRows) ? assignmentRows : []);
      setRuns(Array.isArray(runRows) ? runRows : []);
      setSettings(Array.isArray(settingRows) ? settingRows : []);
      const ledger = settingRows?.find((setting) => setting.code === "LEDGER");
      const leavePolicy = settingRows?.find((setting) => setting.code === "LEAVE_POLICY");
      setPaidLeaveTypes(Array.isArray(leavePolicy?.config.paidLeaveTypes) ? leavePolicy.config.paidLeaveTypes.map(String).join(", ") : "");
      setUnpaidLeaveTypes(Array.isArray(leavePolicy?.config.unpaidLeaveTypes) ? leavePolicy.config.unpaidLeaveTypes.map(String).join(", ") : "");
      if (ledger) setLedgerConfig((previous) => ({ ...previous, ...Object.fromEntries(Object.entries(ledger.config).map(([key, value]) => [key, String(value ?? "")])) }));
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCalendar = useCallback(async () => {
    try {
      const saved = await apiCall("/api/v1/hr/payroll/calendar?month=" + month + "&year=" + year + "&calendarCode=" + encodeURIComponent(calendarCode), "GET") as CalendarDay[];
      const existing = new Map((Array.isArray(saved) ? saved : []).map((day) => [String(day.date).slice(0, 10), day]));
      const count = new Date(year, month, 0).getDate();
      setCalendarDraft(Array.from({ length: count }, (_, index) => {
        const date = year + "-" + String(month).padStart(2, "0") + "-" + String(index + 1).padStart(2, "0");
        return existing.get(date) ?? { date, dayType: "NON_WORKING", scheduledUnits: 0, isPaid: false };
      }));
    } catch (error) {
      setMessage((error as Error).message);
      setCalendarDraft([]);
    }
  }, [calendarCode, month, year]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { void loadCalendar(); }, [loadCalendar]);

  const activeRuns = useMemo(() => runs.filter((run) => run.status !== "PAID"), [runs]);
  const paidRuns = useMemo(() => runs.filter((run) => run.status === "PAID"), [runs]);

  const perform = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try { await work(); }
    catch (error) { setMessage((error as Error).message || "Operation failed"); }
    finally { setBusy(false); }
  };

  const saveAssignment = () => perform(async () => {
    if (!employeeId || !basicPay || Number(basicPay) < 0) throw new Error("Select an employee and enter a valid monthly basic salary.");
    const components = Number(hra) > 0 ? [{ code: "HRA", name: "House Rent Allowance", kind: "EARNING", calculation: "FIXED", amount: Number(hra) }] : [];
    await apiCall("/api/v1/hr/payroll/assignments", "POST", {
      userId: employeeId, effectiveFrom, basicPay: Number(basicPay), calendarCode, components,
      statutoryProfile: { pfCovered, esiCovered, pfVoluntaryAboveCeiling: pfVoluntary, tdsMonthlyAmount: Number(tdsMonthly) || 0 },
    });
    setMessage("Salary revision submitted for independent ERP Admin approval.");
    setBasicPay(""); setHra(""); setPfCovered(false); setEsiCovered(false); setPfVoluntary(false); setTdsMonthly("0");
    await refresh();
  });

  const decideAssignment = (assignment: Assignment, action: "approve" | "reject") => perform(async () => {
    if (action === "reject") {
      const reason = window.prompt("Enter rejection reason for this salary revision:");
      if (!reason) return;
      await apiCall("/api/v1/hr/payroll/assignments/" + assignment.id + "/reject", "POST", { reason });
      setMessage("Salary revision rejected.");
    } else {
      await apiCall("/api/v1/hr/payroll/assignments/" + assignment.id + "/approve", "POST", {});
      setMessage("Salary revision approved.");
    }
    await refresh();
  });

  const generateRun = () => perform(async () => {
    const run = await apiCall("/api/v1/hr/payroll/runs", "POST", { month, year }) as Run;
    setSelectedRun(run.id);
    setMessage("Draft generated. Check the register before ERP Admin approval.");
    await refresh();
    const rows = await apiCall("/api/v1/hr/payroll/runs/" + run.id + "/items", "GET") as PayrollItem[];
    setItems(Array.isArray(rows) ? rows : []);
  });

  const loadItems = (runId: string) => perform(async () => {
    const rows = await apiCall("/api/v1/hr/payroll/runs/" + runId + "/items", "GET") as PayrollItem[];
    setSelectedRun(runId);
    setItems(Array.isArray(rows) ? rows : []);
  });

  const changeRun = (run: Run, action: "approve" | "lock" | "delete") => perform(async () => {
    const url = "/api/v1/hr/payroll/runs/" + run.id + (action === "delete" ? "" : "/" + action);
    await apiCall(url, action === "delete" ? "DELETE" : "POST", action === "delete" ? undefined : {});
    setMessage(action === "approve" ? "Payroll run approved." : action === "lock" ? "Payroll run locked. Employee payslips are now visible." : "Draft deleted.");
    await refresh();
  });

  const recordPayment = (run: Run) => perform(async () => {
    const paymentReference = window.prompt("Enter the bank transaction reference or cash voucher number after actual payment is completed.");
    if (!paymentReference) return;
    const paymentMode = window.confirm("Choose OK for BANK transfer. Choose Cancel for CASH payment.") ? "BANK" : "CASH";
    await apiCall("/api/v1/hr/payroll/runs/" + run.id + "/pay", "POST", { paymentReference, paymentMode });
    setMessage("Payment confirmation and ledger posting recorded.");
    await refresh();
  });

  const syncLeave = () => perform(async () => {
    const result = await apiCall("/api/v1/hr/payroll/absences/sync-approved-leave", "POST", { month, year }) as { synced: number; paid: number; unpaid: number; unclassified: number; skippedNonWorking: number };
    setMessage("Approved teacher leave synced: " + result.synced + " entries (" + result.paid + " paid, " + result.unpaid + " unpaid); " + result.unclassified + " unclassified leave types skipped.");
  });

  const syncAttendance = () => perform(async () => {
    const result = await apiCall("/api/v1/hr/payroll/absences/sync-teacher-attendance", "POST", { month, year }) as { synced: number; skippedNonWorking: number };
    setMessage("Teacher ABSENT attendance synced: " + result.synced + " LOP entries; " + result.skippedNonWorking + " entries fell on non-working or unconfigured calendar days.");
  });

  const syncStaffAttendance = () => perform(async () => {
    const result = await apiCall("/api/v1/hr/payroll/absences/sync-staff-attendance", "POST", { month, year }) as { synced: number; paid: number; unpaid: number; skippedNonWorking: number };
    setMessage("Staff attendance synced: " + result.synced + " entries (" + result.paid + " paid leave, " + result.unpaid + " unpaid/LOP); " + result.skippedNonWorking + " non-working days skipped.");
  });

  const saveManualAbsence = () => perform(async () => {
    if (!absenceUserId) throw new Error("Select an employee for the absence adjustment.");
    await apiCall("/api/v1/hr/payroll/absences", "POST", { userId: absenceUserId, date: absenceDate, units: Number(absenceUnits), isPaid: absencePaid, notes: "Manual payroll absence/leave adjustment" });
    setMessage("Absence adjustment saved.");
  });

  const saveLeavePolicy = () => saveSetting("LEAVE_POLICY", true, {
    paidLeaveTypes: paidLeaveTypes.split(",").map((value) => value.trim().toUpperCase()).filter(Boolean),
    unpaidLeaveTypes: unpaidLeaveTypes.split(",").map((value) => value.trim().toUpperCase()).filter(Boolean),
  });

  const saveCalendar = () => perform(async () => {
    await apiCall("/api/v1/hr/payroll/calendar", "PUT", { calendarCode, days: calendarDraft });
    setMessage("School calendar saved. Only scheduled WORKING units count toward loss-of-pay.");
    await loadCalendar();
  });

  const saveSetting = (code: string, enabled: boolean, config?: Record<string, unknown>) => perform(async () => {
    const existing = settings.find((setting) => setting.code === code);
    await apiCall("/api/v1/hr/payroll/statutory-settings/" + code, "PUT", { enabled, config: config ?? existing?.config ?? {} });
    setMessage(code + " setting saved.");
    await refresh();
  });

  const updateDay = (index: number, dayType: CalendarDay["dayType"]) => setCalendarDraft((days) => days.map((day, position) => position !== index ? day : {
    ...day, dayType, scheduledUnits: dayType === "WORKING" ? (day.scheduledUnits || 1) : 0,
    isPaid: dayType === "PAID_HOLIDAY" || (dayType === "WORKING" && day.isPaid),
  }));

  return (
    <>
      <PageHeader title="HR & Payroll" subtitle="Employee salary structures, school calendar, statutory rules and controlled monthly payroll" />
      <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon="👥" label="Active employees" value={String(employees.length)} color="#2563EB" />
        <StatCard icon="🧾" label="Salary assignments" value={String(assignments.length)} color="#0D9488" />
        <StatCard icon="⏳" label="Open payroll runs" value={String(activeRuns.length)} color="#D97706" />
        <StatCard icon="✅" label="Paid payroll runs" value={String(paidRuns.length)} color="#059669" />
      </div>
      {message && <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">{message}</div>}
      <div className="mb-6 flex flex-wrap gap-2">
        {([
          ["runs", "Payroll Runs", CircleDollarSign], ["assignments", "Salary Assignments", Users],
          ["calendar", "Work Calendar", CalendarDays], ["compliance", "Statutory & Ledger", ShieldCheck],
        ] as const).map(([key, label, Icon]) => <button key={key} type="button" onClick={() => setTab(key)}
          className={"inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold " + (tab === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700")}>
          <Icon className="h-4 w-4" />{label}
        </button>)}
        <button type="button" onClick={() => void refresh()} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold"><RefreshCw className="h-4 w-4" />Refresh</button>
      </div>

      {loading ? <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">Loading payroll workspace…</div> : tab === "runs" ? (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <label className="text-sm font-medium">Month<select value={month} onChange={(event) => setMonth(Number(event.target.value))} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2">{Array.from({length:12},(_,index)=>index+1).map((value)=><option key={value} value={value}>{monthLabel(value)}</option>)}</select></label>
              <label className="text-sm font-medium">Year<input type="number" value={year} onChange={(event)=>setYear(Number(event.target.value))} className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-2" /></label>
              <button type="button" disabled={busy} onClick={() => void generateRun()} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus className="mr-1 inline h-4 w-4" />Generate draft</button>
            </div>
            <p className="mb-4 text-xs text-slate-500">A draft uses salary history, configured calendar units, synced teacher &amp; staff attendance, classified approved leave, manual non-teaching absences and enabled statutory rules. Calendar days must be configured before payroll generation.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>void syncAttendance()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Sync teacher attendance</button><button type="button" disabled={busy} onClick={()=>void syncStaffAttendance()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Sync staff attendance</button><button type="button" disabled={busy} onClick={()=>void syncLeave()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Sync approved teacher leave</button></div>
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold text-slate-900">Monthly payroll history</h2></div>
            {runs.length===0?<p className="px-5 py-12 text-center text-sm text-slate-500">No payroll runs created yet.</p>:<div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{["Period","Gross","Deductions","Net payable","Status","Actions"].map((v)=><th key={v} className="px-4 py-3">{v}</th>)}</tr></thead>
              <tbody>{runs.map((run)=><tr key={run.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold">{monthLabel(run.month)} {run.year}</td><td className="px-4 py-3">{money(run.totalGross)}</td><td className="px-4 py-3">{money(run.totalDeductions)}</td><td className="px-4 py-3 font-bold">{money(run.totalNet)}</td><td className="px-4 py-3"><StatusBadge status={run.status} color={run.status === "PAID" ? "#059669" : run.status === "LOCKED" ? "#0D9488" : run.status === "APPROVED" ? "#2563EB" : "#D97706"} /></td>
                <td className="px-4 py-3"><div className="flex flex-wrap gap-2">
                  <button onClick={()=>void loadItems(run.id)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">Register</button>
                  {run.status==="DRAFT"&&<button onClick={()=>void changeRun(run,"delete")} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600">Delete</button>}
                  {isErpAdmin&&run.status==="DRAFT"&&<button onClick={()=>void changeRun(run,"approve")} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">Approve</button>}
                  {isErpAdmin&&run.status==="APPROVED"&&<button onClick={()=>void changeRun(run,"lock")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Lock</button>}
                  {isErpAdmin&&run.status==="LOCKED"&&<button onClick={()=>void recordPayment(run)} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">Record payment</button>}
                  {run.status==="PAID"&&<span className="text-xs text-emerald-700">Ref: {run.paymentReference||"—"}</span>}
                </div></td>
              </tr>)}</tbody>
            </table></div>}
          </section>
          {selectedRun&&<section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="font-bold">Payroll register</h2><div className="flex items-center gap-4"><a href={"/api/v1/hr/payroll/register/"+selectedRun+".csv"} className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700"><FileSpreadsheet className="h-4 w-4" />Export CSV</a><a href={"/api/v1/hr/payroll/runs/"+selectedRun+"/bank-export"} className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700"><FileSpreadsheet className="h-4 w-4" />Bank Export</a></div></div>
            <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{["Employee","Employee ID","Basic","Gross","Statutory","Other","LOP units","Net"].map((v)=><th key={v} className="px-3 py-3">{v}</th>)}</tr></thead>
              <tbody>{items.map((item)=><tr key={item.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{item.employeeNameSnapshot}</td><td className="px-3 py-3">{item.employeeIdSnapshot||"—"}</td><td className="px-3 py-3">{money(item.basicPay)}</td><td className="px-3 py-3">{money(item.grossEarnings)}</td><td className="px-3 py-3">{money(item.statutoryDeductions)}</td><td className="px-3 py-3">{money(item.otherDeductions)}</td><td className="px-3 py-3">{Number(item.unpaidUnits).toFixed(2)}</td><td className="px-3 py-3 font-bold">{money(item.netPay)}</td></tr>)}</tbody>
            </table></div>
          </section>}
        </div>
      ) : tab === "assignments" ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(320px,420px)_1fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold"><BriefcaseBusiness className="h-5 w-5" />New salary revision</h2>
            <div className="space-y-3">
              <label className="block text-sm font-medium">Employee<select value={employeeId} onChange={(event)=>setEmployeeId(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"><option value="">Select employee</option>{employees.map((employee)=><option key={employee.id} value={employee.id}>{employee.name} · {employee.role}</option>)}</select></label>
              <label className="block text-sm font-medium">Effective from<input type="date" value={effectiveFrom} onChange={(event)=>setEffectiveFrom(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
              <label className="block text-sm font-medium">Monthly basic pay (₹)<input type="number" min="0" step="0.01" value={basicPay} onChange={(event)=>setBasicPay(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
              <label className="block text-sm font-medium">Fixed HRA (₹, optional)<input type="number" min="0" step="0.01" value={hra} onChange={(event)=>setHra(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
              <label className="block text-sm font-medium">Work calendar<input value={calendarCode} onChange={(event)=>setCalendarCode(event.target.value.toUpperCase())} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
              <div className="rounded-xl bg-slate-50 p-3"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Employee statutory profile</p>
                <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={pfCovered} onChange={(event)=>setPfCovered(event.target.checked)} />Covered by PF</label>
                <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={pfVoluntary} onChange={(event)=>setPfVoluntary(event.target.checked)} />PF contribution above ceiling</label>
                <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={esiCovered} onChange={(event)=>setEsiCovered(event.target.checked)} />Covered by ESI</label>
                <label className="block text-sm">Reviewed monthly TDS withholding (₹)<input type="number" min="0" step="0.01" value={tdsMonthly} onChange={(event)=>setTdsMonthly(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
              </div>
              <button type="button" disabled={busy} onClick={()=>void saveAssignment()} className="w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Save effective-dated salary revision</button>
            </div>
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold">Salary history</h2><p className="text-xs text-slate-500">New revisions require independent ERP Admin approval before entering payroll.</p></div>
            <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{["Employee","Role","Basic/month","Effective","Calendar","Status","Actions"].map((v)=><th key={v} className="px-4 py-3">{v}</th>)}</tr></thead>
              <tbody>{assignments.map((assignment)=><tr key={assignment.id} className="border-t border-slate-100"><td className="px-4 py-3 font-semibold">{assignment.employeeName}</td><td className="px-4 py-3">{assignment.employeeRole}</td><td className="px-4 py-3">{money(assignment.basicPay)}</td><td className="px-4 py-3">{String(assignment.effectiveFrom).slice(0,10)}{assignment.effectiveTo?" – "+String(assignment.effectiveTo).slice(0,10):" – Open"}</td><td className="px-4 py-3">{assignment.calendarCode}</td><td className="px-4 py-3"><StatusBadge status={assignment.status||"ACTIVE"} color={assignment.status==="ACTIVE"?"#059669":assignment.status==="APPROVED"?"#2563EB":assignment.status==="REJECTED"?"#DC2626":assignment.status==="SUPERSEDED"?"#64748B":"#D97706"} />{assignment.rejectionReason&&<p className="mt-1 text-xs text-red-600">{assignment.rejectionReason}</p>}</td><td className="px-4 py-3">{isErpAdmin&&assignment.status==="PENDING_APPROVAL"?<div className="flex gap-2"><button type="button" onClick={()=>void decideAssignment(assignment,"approve")} className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white">Approve</button><button type="button" onClick={()=>void decideAssignment(assignment,"reject")} className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600">Reject</button></div>:<span className="text-xs text-slate-400">v{assignment.version??1}</span>}</td></tr>)}</tbody>
            </table></div>
          </section>
        </div>
      ) : tab === "calendar" ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 p-5"><h2 className="font-bold">Employee work calendar</h2><p className="mt-1 text-sm text-slate-500">Set working dates and scheduled units based on the school calendar or employee-group roster. Unconfigured dates are not treated as working days.</p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="text-sm">Calendar code<input value={calendarCode} onChange={(event)=>setCalendarCode(event.target.value.toUpperCase())} className="mt-1 block w-32 rounded-lg border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm">Month<select value={month} onChange={(event)=>setMonth(Number(event.target.value))} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2">{Array.from({length:12},(_,i)=>i+1).map((v)=><option key={v} value={v}>{monthLabel(v)}</option>)}</select></label>
              <label className="text-sm">Year<input type="number" value={year} onChange={(event)=>setYear(Number(event.target.value))} className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-2" /></label>
              <button type="button" disabled={busy} onClick={()=>void saveCalendar()} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">Save month calendar</button>
            </div>
          </div>
          <div className="max-h-[560px] overflow-y-auto">{calendarDraft.map((day,index)=><div key={day.date} className="grid grid-cols-[110px_minmax(160px,1fr)_100px_90px] items-center gap-3 border-b border-slate-100 px-5 py-2.5 text-sm">
            <span className="font-medium">{day.date}</span><select value={day.dayType} onChange={(event)=>updateDay(index,event.target.value as CalendarDay["dayType"])} className="rounded-lg border border-slate-300 px-2 py-1.5"><option value="WORKING">Working day</option><option value="PAID_HOLIDAY">Paid holiday</option><option value="UNPAID_HOLIDAY">Unpaid holiday</option><option value="NON_WORKING">Non-working / weekly off</option></select>
            <label className="text-xs">Units<input type="number" min="0" max="2" step="0.5" disabled={day.dayType!=="WORKING"} value={day.scheduledUnits} onChange={(event)=>setCalendarDraft((days)=>days.map((value,position)=>position===index?{...value,scheduledUnits:Number(event.target.value)}:value))} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" /></label>
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={day.isPaid} onChange={(event)=>setCalendarDraft((days)=>days.map((value,position)=>position===index?{...value,isPaid:event.target.checked}:value))} />Paid</label>
          </div>)}</div>
          <div className="border-t border-slate-100 p-5"><h3 className="mb-3 font-bold">Manual staff absence adjustment</h3><div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <select value={absenceUserId} onChange={(event)=>setAbsenceUserId(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2"><option value="">Select staff member</option>{employees.map((employee)=><option key={employee.id} value={employee.id}>{employee.name}</option>)}</select>
            <input type="date" value={absenceDate} onChange={(event)=>setAbsenceDate(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min="0.5" max="2" step="0.5" value={absenceUnits} onChange={(event)=>setAbsenceUnits(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
            <button type="button" disabled={busy} onClick={()=>void saveManualAbsence()} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white">Save absence</button>
          </div><label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={absencePaid} onChange={(event)=>setAbsencePaid(event.target.checked)} />Paid leave/absence (not deducted as LOP)</label></div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="mb-2 flex items-center gap-2 font-bold"><ShieldCheck className="h-5 w-5" />Statutory deductions</h2><p className="mb-4 text-sm text-slate-500">PF/ESI are disabled by default. Enable only after verifying the establishment registration and each employee’s coverage.</p>
            {["PF","ESI","PT","TDS"].map((code)=>{const setting=settings.find((value)=>value.code===code);const descriptions:Record<string,string>={PF:"12% employee + 12% employer; ₹25,000 default wage ceiling.",ESI:"0.75% employee + 3.25% employer; ₹21,000 default ceiling.",PT:"Odisha professional tax schedule.",TDS:"Uses each employee’s reviewed monthly withholding amount."};return <div key={code} className="flex items-center justify-between border-t border-slate-100 py-4"><div><p className="font-semibold">{code}</p><p className="text-xs text-slate-500">{descriptions[code]}</p></div><button type="button" onClick={()=>void saveSetting(code,!setting?.enabled)} className={"rounded-full px-4 py-2 text-xs font-bold "+(setting?.enabled?"bg-emerald-100 text-emerald-700":"bg-slate-100 text-slate-600")}>{setting?.enabled?"Enabled":"Disabled"}</button></div>;})}
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Confirm statutory applicability, coverage, current rates, declarations and registrations with your payroll professional before enabling deductions.</p><div className="mt-5 border-t border-slate-100 pt-4"><h3 className="mb-2 font-semibold">Approved leave-type policy</h3><p className="mb-3 text-xs text-slate-500">Comma-separated leaveType codes. Only leave types explicitly classified as paid or unpaid are imported; unknown types are skipped rather than deducted.</p><label className="mb-3 block text-sm">Paid leave types<input value={paidLeaveTypes} onChange={(event)=>setPaidLeaveTypes(event.target.value)} placeholder="CASUAL, SICK, EARNED" className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label><label className="block text-sm">Unpaid leave types<input value={unpaidLeaveTypes} onChange={(event)=>setUnpaidLeaveTypes(event.target.value)} placeholder="LOSS_OF_PAY, UNPAID" className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label><button type="button" disabled={!isErpAdmin||busy} onClick={()=>void saveLeavePolicy()} className="mt-3 w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-40">Save leave-type policy</button></div>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="mb-2 font-bold">Ledger account mapping</h2><p className="mb-4 text-sm text-slate-500">Required before payment recording. The real bank/cash transfer must already be completed outside the ERP.</p>
            {([
              ["salaryExpenseCode","Salary expense account"],["bankAccountCode","Bank account"],["cashAccountCode","Cash account"],
              ["employeeDeductionsPayableCode","Employee deductions payable"],["employerContributionExpenseCode","Employer contribution expense"],["employerContributionsPayableCode","Employer contribution liability"],
            ] as const).map(([key,label])=><label key={key} className="mb-3 block text-sm font-medium">{label}<input value={ledgerConfig[key]??""} onChange={(event)=>setLedgerConfig((value)=>({...value,[key]:event.target.value}))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>)}
            <button type="button" disabled={!isErpAdmin||busy} onClick={()=>void saveSetting("LEDGER",true,ledgerConfig)} className="mt-2 w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-40">Save payroll ledger mapping</button>
            {!isErpAdmin&&<p className="mt-2 text-xs text-slate-500">Only ERP Admin can update ledger account mapping.</p>}
          </section>
        </div>
      )}
      <div className="mt-5 text-xs text-slate-500">Salary settings are available to ERP Admin, HR and Accountant. Other employees can view only their own payslips after a run is locked.</div>
    </>
  );
}
