"use client";

import Link from "next/link";
import { Activity, ArrowRight, BarChart3, Building2, ClipboardList, GraduationCap, IndianRupee, Network, ShieldAlert, Users } from "lucide-react";
import { useSchools, useSaasMetrics, useShfiOverview } from "@/lib/api";
import { EmptyState, HorizontalBarList, MetricCard, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

interface SchoolRecord {
  id: string; name: string; code?: string; city?: string; status?: string; isActive?: boolean;
  subscription?: { status?: string; planConfig?: { name?: string } } | null;
  _count?: { students?: number; teachers?: number };
}
interface Metrics {
  schools?: { total?: number; active?: number; suspended?: number };
  users?: { activeStudents?: number; activeTeachers?: number };
  financials?: { totalRevenueCollected?: number | string };
  subscriptions?: { breakdown?: Array<{ status: string; count: number }> };
  recentRegistrations?: Array<{ id: string; schoolName: string; principalName: string; email: string; status: string; createdAt: string }>;
}
interface Health { overallStatus?: string; metrics?: { openIncidents?: number; criticalIncidents?: number }; }
function money(value: number | string | undefined): string {
  if (value === undefined || value === null || !Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value));
}

export default function DashboardPage() {
  const { data: metricsData, error: metricsError, isLoading: metricsLoading } = useSaasMetrics();
  const { data: schoolsData, error: schoolsError, isLoading: schoolsLoading } = useSchools();
  const { data: healthData, error: healthError, isLoading: healthLoading } = useShfiOverview();
  const metrics = (metricsData || {}) as Metrics;
  const health = healthData as Health | undefined;
  const schools: SchoolRecord[] = Array.isArray(schoolsData) ? schoolsData : [];
  const recentRegistrations = metrics.recentRegistrations || [];
  const subscriptionBreakdown = (metrics.subscriptions?.breakdown || []).map((item) => ({ label: item.status.replace(/_/g, " "), value: Number(item.count || 0) }));
  const topSchools = [...schools].sort((a,b) => Number(b._count?.students || 0) - Number(a._count?.students || 0)).slice(0,6);

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Platform overview" title="Command Center" description="A consolidated view of school tenants, platform adoption, onboarding activity and operational health."
        action={<><Link className="sa-secondary-button" href="/dashboard/analytics"><BarChart3 className="h-4 w-4" /> Analytics</Link><Link className="sa-primary-button" href="/dashboard/requests">Review applications <ArrowRight className="h-4 w-4" /></Link></>} />
      <section className="sa-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2ebe2] text-[#76583b]"><Network className="h-5 w-5" /></div>
          <div><div className="text-[12px] font-bold text-[#3a3129]">Platform operations</div><div className="mt-0.5 text-[10px] text-[#918477]">Infrastructure telemetry is managed separately from school administration.</div></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-semibold text-[#8a7e72]">SHFI status</span>
          {healthLoading ? <span className="sa-status">Checking</span> : healthError ? <StatusPill status="UNKNOWN" /> : <StatusPill status={health?.overallStatus} />}
          <Link href="/dashboard/infrastructure" className="sa-secondary-button">Open Grafana & infrastructure <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
      </section>
      {(metricsError || schoolsError) ? <div className="rounded-xl border border-[#ead4cd] bg-[#fff7f5] px-4 py-3 text-[12px] text-[#9a5146]">Some platform data could not be loaded. Unavailable metrics are shown as unknown rather than zero.</div> : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="School tenants" value={metrics.schools?.total?.toLocaleString("en-IN") ?? "—"} helper={(metrics.schools?.active ?? "—") + " active institutions"} icon={Building2} loading={metricsLoading} />
        <MetricCard label="Active students" value={metrics.users?.activeStudents?.toLocaleString("en-IN") ?? "—"} helper="Across all school tenants" icon={GraduationCap} accent="#9a7955" loading={metricsLoading} />
        <MetricCard label="Active teachers" value={metrics.users?.activeTeachers?.toLocaleString("en-IN") ?? "—"} helper="Across all school tenants" icon={Users} accent="#64816e" loading={metricsLoading} />
        <MetricCard label="School fee collections" value={money(metrics.financials?.totalRevenueCollected)} helper="Recorded school invoice payments; not SaaS subscription revenue" icon={IndianRupee} accent="#96734e" loading={metricsLoading} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.55fr_1fr]">
        <Panel title="School network" description="Largest school tenants by current student count."
          action={<Link href="/dashboard/schools" className="text-[11px] font-bold text-[#76583b] no-underline hover:underline">View all schools <ArrowRight className="inline h-3 w-3" /></Link>} bodyClassName="p-0">
          {schoolsLoading ? <div className="space-y-3 p-5"><div className="h-8 animate-pulse rounded-lg bg-[#f2eee8]" /><div className="h-8 animate-pulse rounded-lg bg-[#f2eee8]" /><div className="h-8 animate-pulse rounded-lg bg-[#f2eee8]" /></div>
            : schoolsError ? <div className="p-6 text-[12px] text-[#9a5146]">Unable to retrieve the school directory.</div>
            : schools.length === 0 ? <EmptyState icon={Building2} title="No school tenants returned" description="School records will appear here once the platform API returns tenant data." />
            : <div className="sa-table-wrap"><table className="sa-table">
              <thead><tr><th>Institution</th><th>Students</th><th>Teachers</th><th>Plan</th><th>Status</th></tr></thead>
              <tbody>{topSchools.map((school) => (
                <tr key={school.id}>
                  <td><Link href={"/dashboard/schools/" + school.id} className="font-bold text-[#4b3b2b] no-underline hover:text-[#8a6846]">{school.name}</Link><div className="mt-0.5 text-[10px] text-[#9a8e81]">{school.code || school.city || "School tenant"}</div></td>
                  <td className="font-semibold tabular-nums">{(school._count?.students ?? 0).toLocaleString("en-IN")}</td>
                  <td className="tabular-nums">{(school._count?.teachers ?? 0).toLocaleString("en-IN")}</td>
                  <td>{school.subscription?.planConfig?.name || "—"}</td>
                  <td><StatusPill status={school.status || (school.isActive ? "ACTIVE" : "INACTIVE")} /></td>
                </tr>
              ))}</tbody>
            </table></div>}
        </Panel>
        <Panel title="Subscription status" description="Current subscription records grouped by status.">
          <HorizontalBarList items={subscriptionBreakdown} emptyMessage="No subscription status data returned." />
          <div className="mt-5 border-t border-[#f0ebe5] pt-4 text-[10px] text-[#94887c]">Counts by subscription status; this is not subscription revenue.</div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.35fr_1fr]">
        <Panel title="Recent registration activity" description="Latest school applications received by the platform."
          action={<Link href="/dashboard/requests" className="text-[11px] font-bold text-[#76583b] no-underline hover:underline">Open onboarding <ArrowRight className="inline h-3 w-3" /></Link>} bodyClassName="p-0">
          {recentRegistrations.length === 0 ? <EmptyState icon={ClipboardList} title="No recent applications" description="New school registration requests will be listed here." />
            : <div className="sa-table-wrap"><table className="sa-table">
              <thead><tr><th>School</th><th>Applicant</th><th>Submitted</th><th>Status</th></tr></thead>
              <tbody>{recentRegistrations.slice(0,5).map((request) => (
                <tr key={request.id}><td className="font-semibold text-[#4b3b2b]">{request.schoolName}</td><td><div>{request.principalName}</div><div className="mt-0.5 text-[10px] text-[#9a8e81]">{request.email}</div></td><td>{new Date(request.createdAt).toLocaleDateString("en-IN")}</td><td><StatusPill status={request.status} /></td></tr>
              ))}</tbody>
            </table></div>}
        </Panel>
        <Panel title="Operational pulse" description="Current signals reported by the platform health service.">
          {healthLoading ? <div className="space-y-3"><div className="h-10 animate-pulse rounded-lg bg-[#f2eee8]" /><div className="h-10 animate-pulse rounded-lg bg-[#f2eee8]" /></div>
            : healthError || !health ? <EmptyState icon={Activity} title="Health data unavailable" description="The health endpoint did not return a verified status. Open infrastructure monitoring to investigate." />
            : <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl bg-[#faf8f5] p-4"><div><div className="text-[10px] text-[#8f8274]">Overall platform status</div><div className="mt-1 text-[17px] font-bold text-[#40362d]">{health.overallStatus || "UNKNOWN"}</div></div><Activity className="h-5 w-5 text-[#806144]" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#eee7de] p-3"><div className="text-[10px] text-[#93877b]">Open incidents</div><div className="mt-1 text-xl font-bold text-[#3f352c]">{health.metrics?.openIncidents ?? "—"}</div></div>
                <div className="rounded-xl border border-[#eee7de] p-3"><div className="text-[10px] text-[#93877b]">Critical incidents</div><div className="mt-1 flex items-center gap-1 text-xl font-bold text-[#9b594b]"><ShieldAlert className="h-4 w-4" />{health.metrics?.criticalIncidents ?? "—"}</div></div>
              </div>
              <Link href="/dashboard/shfi" className="inline-flex items-center gap-1 text-[11px] font-bold text-[#76583b] no-underline hover:underline">Open health & incident centre <ArrowRight className="h-3 w-3" /></Link>
            </div>}
        </Panel>
      </div>
    </div>
  );
}
