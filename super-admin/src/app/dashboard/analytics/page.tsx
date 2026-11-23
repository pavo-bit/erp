"use client";

import Link from "next/link";
import { Activity, ArrowRight, BarChart3, Building2, FileCheck2, GraduationCap, IndianRupee, Users } from "lucide-react";
import { useSchools, useSaasMetrics } from "@/lib/api";
import { EmptyState, HorizontalBarList, MetricCard, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

interface SchoolRecord { id: string; name: string; status?: string; isActive?: boolean; _count?: { students?: number; teachers?: number }; }
interface Metrics {
  schools?: { total?: number; active?: number; suspended?: number };
  users?: { activeStudents?: number; activeTeachers?: number };
  financials?: { totalInvoices?: number; paidInvoices?: number; collectionRatePercentage?: number; totalRevenueCollected?: number | string };
  subscriptions?: { breakdown?: Array<{ status: string; count: number }> };
  recentRegistrations?: Array<{ id: string; schoolName: string; principalName: string; email: string; status: string; createdAt: string }>;
}
function formatINR(value: number | string | undefined) {
  if (value === undefined || value === null || !Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value));
}

export default function AnalyticsPage() {
  const { data: metricsData, error: metricsError, isLoading: metricsLoading } = useSaasMetrics();
  const { data: schoolsData, error: schoolsError, isLoading: schoolsLoading } = useSchools();
  const metrics = (metricsData || {}) as Metrics;
  const schools: SchoolRecord[] = Array.isArray(schoolsData) ? schoolsData : [];
  const subscriptionItems = (metrics.subscriptions?.breakdown || []).map((item) => ({ label: item.status.replace(/_/g," "), value: Number(item.count || 0) }));
  const tenantStatusItems = metrics.schools ? [
    { label: "Active schools", value: Number(metrics.schools.active || 0) },
    { label: "Other / suspended", value: Math.max(0, Number(metrics.schools.total || 0) - Number(metrics.schools.active || 0)) },
  ] : [];
  const largestSchools = [...schools].sort((a,b) => Number(b._count?.students || 0) - Number(a._count?.students || 0)).slice(0,7);

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Platform intelligence" title="Global Analytics" description="Aggregated adoption, tenant, subscription and school-fee indicators across the SSVM ERP network."
        action={<Link href="/dashboard/infrastructure" className="sa-secondary-button"><Activity className="h-4 w-4" /> Infrastructure telemetry <ArrowRight className="h-3.5 w-3.5" /></Link>} />
      {(metricsError || schoolsError) ? <div className="rounded-xl border border-[#ead4cd] bg-[#fff7f5] px-4 py-3 text-[12px] text-[#9a5146]">Some analytics could not be loaded. Values are shown only when returned by the API.</div> : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="School tenants" value={metrics.schools?.total?.toLocaleString("en-IN") ?? "—"} helper={(metrics.schools?.active ?? "—") + " active"} icon={Building2} loading={metricsLoading} />
        <MetricCard label="Active students" value={metrics.users?.activeStudents?.toLocaleString("en-IN") ?? "—"} helper="All school tenants" icon={GraduationCap} accent="#987654" loading={metricsLoading} />
        <MetricCard label="Active teachers" value={metrics.users?.activeTeachers?.toLocaleString("en-IN") ?? "—"} helper="All school tenants" icon={Users} accent="#6c866e" loading={metricsLoading} />
        <MetricCard label="School fee collections" value={formatINR(metrics.financials?.totalRevenueCollected)} helper="Paid invoice amounts across tenants; not SaaS subscription revenue" icon={IndianRupee} accent="#9a7650" loading={metricsLoading} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Panel title="Tenant status distribution" description="Active school records compared with other school statuses.">
          <HorizontalBarList items={tenantStatusItems} emptyMessage="Tenant status metrics have not been returned." />
          <div className="mt-4 border-t border-[#f0ebe5] pt-3 text-[10px] text-[#94887c]">Tenant status is sourced from the platform school registry.</div>
        </Panel>
        <Panel title="Subscription status distribution" description="Current subscription records grouped by their status.">
          <HorizontalBarList items={subscriptionItems} emptyMessage="No subscription status information returned." accent="#9a7650" />
          <div className="mt-4 border-t border-[#f0ebe5] pt-3 text-[10px] text-[#94887c]">This chart represents subscription counts, not subscription revenue.</div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.25fr_1fr]">
        <Panel title="School population by tenant" description="Largest tenant student populations based on school-level record counts." bodyClassName="p-0">
          {schoolsLoading ? <div className="p-5 text-xs text-[#928679]">Loading school population…</div>
            : schoolsError ? <div className="p-6 text-[12px] text-[#9a5146]">Unable to load tenant population data.</div>
            : largestSchools.length === 0 ? <EmptyState icon={Users} title="No school population data" description="The school registry did not return tenant counts." />
            : <div className="sa-table-wrap"><table className="sa-table">
              <thead><tr><th>School</th><th>Students</th><th>Teachers</th><th>Status</th></tr></thead>
              <tbody>{largestSchools.map((school) => (
                <tr key={school.id}><td><Link href={"/dashboard/schools/" + school.id} className="font-bold text-[#4b3b2b] no-underline hover:text-[#8a6846]">{school.name}</Link></td>
                  <td className="font-semibold tabular-nums">{(school._count?.students ?? 0).toLocaleString("en-IN")}</td><td className="tabular-nums">{(school._count?.teachers ?? 0).toLocaleString("en-IN")}</td><td><StatusPill status={school.status || (school.isActive ? "ACTIVE" : "INACTIVE")} /></td></tr>
              ))}</tbody>
            </table></div>}
        </Panel>
        <Panel title="Financial performance indicators" description="Invoice-level operational metrics returned by the platform endpoint.">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#faf8f5] p-4"><div className="text-[10px] text-[#8f8274]">Total invoices</div><div className="mt-2 text-2xl font-bold text-[#3f352c]">{metrics.financials?.totalInvoices?.toLocaleString("en-IN") ?? "—"}</div></div>
            <div className="rounded-xl bg-[#faf8f5] p-4"><div className="text-[10px] text-[#8f8274]">Paid invoices</div><div className="mt-2 text-2xl font-bold text-[#3f352c]">{metrics.financials?.paidInvoices?.toLocaleString("en-IN") ?? "—"}</div></div>
          </div>
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between"><span className="text-[11px] font-semibold text-[#786b5e]">Paid invoice rate</span><span className="text-[12px] font-bold text-[#6c5035]">{metrics.financials?.collectionRatePercentage ?? "—"}%</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-[#f0ebe4]"><div className="h-full rounded-full bg-[#806144] transition-all duration-700" style={{ width: String(Math.min(100, Math.max(0, Number(metrics.financials?.collectionRatePercentage || 0)))) + "%" }} /></div>
            <p className="mt-2 text-[10px] leading-5 text-[#94887c]">Paid invoice count divided by total invoice count; this is not a percentage of currency collected.</p>
          </div>
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-[#eee7de] p-3 text-[10px] leading-5 text-[#84776a]"><FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8a7054]" />Current backend metrics expose aggregated invoice amounts, not subscription billing revenue or a dated subscription-revenue series.</div>
        </Panel>
      </div>

      <Panel title="Recent school registrations" description="Latest applications received by the SaaS registration workflow." bodyClassName="p-0">
        {(metrics.recentRegistrations || []).length === 0 ? <EmptyState icon={BarChart3} title="No recent registration data" description="Recent school applications will appear here when available." />
          : <div className="sa-table-wrap"><table className="sa-table">
            <thead><tr><th>School</th><th>Principal</th><th>Email</th><th>Submitted</th><th>Status</th></tr></thead>
            <tbody>{(metrics.recentRegistrations || []).map((item) => <tr key={item.id}><td className="font-semibold text-[#4b3b2b]">{item.schoolName}</td><td>{item.principalName}</td><td>{item.email}</td><td>{new Date(item.createdAt).toLocaleDateString("en-IN")}</td><td><StatusPill status={item.status} /></td></tr>)}</tbody>
          </table></div>}
      </Panel>
    </div>
  );
}
