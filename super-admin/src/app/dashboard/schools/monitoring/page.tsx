"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, Building2, ExternalLink, GraduationCap, Network, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { apiCall, useDemoChainMonitoring } from "@/lib/api";
import { MetricCard, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";
import GrafanaDashboardSection from "@/components/GrafanaDashboardSection";

interface ModuleRow { code: string; name: string; enabled: boolean; isCore: boolean; operationalState: string; }
interface DemoSchool {
  id: string; name: string; code: string; status: string; isActive: boolean; tenantState: string; updatedAt: string;
  erpAdminEmail: string | null;
  lastAttendanceAt: string | null;
  stats: { students: number; teachers: number; parents: number; invoices: number; pendingInvoices: number; attendanceRecords: number; };
  modules: ModuleRow[];
}
interface DemoGroup { id: string; name: string; schools: DemoSchool[]; }
interface DemoChainFeed { demoSeedEnabled: boolean; generatedAt: string; groups: DemoGroup[]; }

export default function SchoolMonitoringPage() {
  const [selectedUnit, setSelectedUnit] = useState("ALL_UNITS");
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const { data, error, isLoading, mutate } = useDemoChainMonitoring();
  const feed = data as DemoChainFeed | undefined;
  const groups = feed?.groups ?? [];
  const allSchools = useMemo(() => groups.flatMap((group) => group.schools), [groups]);
  const schools = selectedUnit === "ALL_UNITS" ? allSchools : allSchools.filter((school) => school.id === selectedUnit);
  const totalStudents = allSchools.reduce((sum, school) => sum + school.stats.students, 0);
  const totalTeachers = allSchools.reduce((sum, school) => sum + school.stats.teachers, 0);
  const totalAttendance = allSchools.reduce((sum, school) => sum + school.stats.attendanceRecords, 0);
  const enabledModuleCount = allSchools.reduce((sum, school) => sum + school.modules.filter((module) => module.enabled).length, 0);
  const healthySchools = allSchools.filter((school) => school.isActive && school.tenantState === "ACTIVE").length;

  async function provisionDemoChain() {
    setIsProvisioning(true);
    setFeedback(null);
    try {
      await apiCall("/api/v1/schools/demo-chain", "POST", {});
      await mutate();
      setFeedback("Demo chain provisioned or refreshed. Sample records remain isolated in the three DEMO tenants.");
    } catch (provisionError) {
      setFeedback(provisionError instanceof Error ? provisionError.message : "Demo chain provisioning failed.");
    } finally {
      setIsProvisioning(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Institution management / School network" title="Chain Operations & Live School Monitoring"
        description="Live tenant-level student, teacher, attendance, fee and module-entitlement data. The feed refreshes every five seconds; module changes are enforced by the shared ERP API."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {feed?.demoSeedEnabled && (
              <button type="button" onClick={provisionDemoChain} disabled={isProvisioning}
                className="sa-primary-button inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50">
                <RefreshCw className={`h-3.5 w-3.5 ${isProvisioning ? "animate-spin" : ""}`} />
                {isProvisioning ? "Provisioning…" : "Provision / Refresh Demo Chain"}
              </button>
            )}
            <a href="http://localhost:3004" target="_blank" rel="noreferrer" className="sa-secondary-button">
              Open Grafana <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a href="http://localhost:9090/targets" target="_blank" rel="noreferrer" className="sa-secondary-button">
              Prometheus Targets <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        } />

      {feedback && <div role="status" className="rounded-xl border border-[#e6dfd4] bg-white px-4 py-3 text-xs text-[#5b4b3a]">{feedback}</div>}
      {!feed?.demoSeedEnabled && !error && (
        <div className="rounded-xl border border-[#e6dfd4] bg-white px-4 py-3 text-xs text-[#7b6d5c]">
          Demo provisioning is disabled. Enable ALLOW_DEMO_SEED=true only in a non-production backend environment to create the sample chain.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Demo schools online" value={error ? "—" : `${healthySchools} / ${allSchools.length}`} icon={Building2} accent="#558066" loading={isLoading} />
        <MetricCard label="Student records" value={error ? "—" : totalStudents.toLocaleString("en-IN")} icon={GraduationCap} accent="#9a7955" loading={isLoading} />
        <MetricCard label="Teacher records" value={error ? "—" : totalTeachers.toLocaleString("en-IN")} icon={Users} accent="#8b765f" loading={isLoading} />
        <MetricCard label="Attendance records" value={error ? "—" : totalAttendance.toLocaleString("en-IN")} icon={Activity} accent="#6d5438" loading={isLoading} />
      </div>

      <section className="sa-card flex flex-col justify-between gap-3 border border-[#e6dfd4] bg-white p-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-bold text-[#352c22]"><Network className="h-4 w-4 text-[#8a7d6f]" /> Chain selector</div>
          <p className="mt-1 text-[10px] text-[#918575]">{feed?.generatedAt ? `Last feed update: ${new Date(feed.generatedAt).toLocaleString("en-IN")}` : "Waiting for the platform feed"}</p>
        </div>
        <select value={selectedUnit} onChange={(event) => setSelectedUnit(event.target.value)} className="sa-input min-w-[240px] py-2 text-[11px]">
          <option value="ALL_UNITS">All demo chain schools</option>
          {allSchools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
        </select>
      </section>

      <Panel title="Demo school network" description="Each school is a separate tenant in the same SchoolGroup. Open its module controls to enable or disable modules for that ERP Admin." bodyClassName="p-0">
        {error ? <div className="p-6 text-sm text-[#9a5146]">Unable to load tenant monitoring data. Check the platform API and retry.</div>
          : isLoading ? <div className="p-10 text-center text-xs text-[#928679]">Loading live school feed…</div>
          : schools.length === 0 ? (
            <div className="p-8 text-center">
              <Network className="mx-auto h-7 w-7 text-[#9a8d7e]" />
              <h3 className="mt-3 text-sm font-semibold text-[#493a2c]">No demo chain provisioned</h3>
              <p className="mx-auto mt-1 max-w-lg text-xs text-[#928679]">Provision the three demo schools in a non-production environment. Their sample data will appear here without mixing with real tenant records.</p>
            </div>
          ) : (
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead><tr><th>School / Tenant</th><th>Students & teachers</th><th>Fees & attendance</th><th>Module access</th><th>Status</th><th className="text-right">Control</th></tr></thead>
                <tbody>
                  {schools.map((school) => {
                    const enabledModules = school.modules.filter((module) => module.enabled);
                    const optionalModules = school.modules.filter((module) => !module.isCore);
                    return (
                      <tr key={school.id}>
                        <td>
                          <div className="font-bold text-[#362b20]">{school.name}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-[#938576]">{school.code}</div>
                          <div className="mt-1 text-[9px] text-[#7f6b55]">ERP Admin: {school.erpAdminEmail || "Not provisioned"}</div>
                          <div className="mt-1 text-[9px] text-[#a09283]">Tenant updated {new Date(school.updatedAt).toLocaleString("en-IN")}</div>
                        </td>
                        <td><div className="font-semibold">{school.stats.students.toLocaleString("en-IN")} students</div>
                          <div className="mt-0.5 text-[10px] text-[#938576]">{school.stats.teachers.toLocaleString("en-IN")} teachers · {school.stats.parents.toLocaleString("en-IN")} parents</div></td>
                        <td>
                          <div className="font-semibold">{school.stats.invoices.toLocaleString("en-IN")} invoices</div>
                          <div className="mt-0.5 text-[10px] text-[#938576]">{school.stats.pendingInvoices.toLocaleString("en-IN")} pending · {school.stats.attendanceRecords.toLocaleString("en-IN")} attendance events</div>
                          <div className="mt-0.5 text-[9px] text-[#a09283]">Latest attendance: {school.lastAttendanceAt ? new Date(school.lastAttendanceAt).toLocaleDateString("en-IN") : "No records"}</div>
                        </td>
                        <td>
                          <div className="font-semibold">{enabledModules.length} / {school.modules.length} enabled</div>
                          <div className="mt-0.5 text-[10px] text-[#938576]">{optionalModules.filter((module) => module.enabled).map((module) => module.code).join(", ") || "No optional modules enabled"}</div>
                        </td>
                        <td><StatusPill status={school.isActive && school.tenantState === "ACTIVE" ? "ACTIVE" : school.status || "UNKNOWN"} /></td>
                        <td><div className="flex flex-wrap justify-end gap-2">
                          <Link className="sa-secondary-button" href={`/dashboard/schools/${school.id}`}>Overview</Link>
                          <Link className="sa-primary-button" href={`/dashboard/schools/${school.id}/modules`}><ShieldCheck className="h-3.5 w-3.5" /> Modules</Link>
                        </div></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </Panel>

      <Panel title="Entitlement coverage" description={`${enabledModuleCount} module grants are currently enabled across the demo chain. Each school can be controlled independently.`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {allSchools.map((school) => (
            <div key={school.id} className="rounded-xl border border-[#eee7dd] bg-[#fcfaf7] p-4">
              <div className="text-xs font-bold text-[#493a2c]">{school.name}</div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {school.modules.map((module) => (
                  <span key={module.code} title={module.operationalState}
                    className={`rounded-full border px-2 py-1 text-[9px] font-semibold ${module.enabled ? "border-[#cfe2d2] bg-[#edf7ee] text-[#2c683b]" : "border-[#e8dfd4] bg-[#f5f1eb] text-[#918575]"}`}>
                    {module.code}: {module.enabled ? "ON" : "OFF"}
                  </span>
                ))}
              </div>
              <Link href={`/dashboard/schools/${school.id}/modules`} className="mt-3 inline-flex text-[10px] font-semibold text-[#8c6540] no-underline hover:underline">
                Manage this school’s modules <ExternalLink className="ml-1 h-3 w-3" />
              </Link>
            </div>
          ))}
        </div>
      </Panel>

      <GrafanaDashboardSection dashboardUid="erp-overview" dashboardSlug="erp-executive-overview"
        title="Infrastructure & Telemetry"
        description="Use the connected Grafana dashboards for infrastructure metrics. Tenant counts and module entitlements above are sourced from the ERP database, not synthetic uptime values." />
    </div>
  );
}
