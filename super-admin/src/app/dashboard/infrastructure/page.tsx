"use client";

import { useState } from "react";
import { Activity, Database, Layers, RefreshCw, Server, ShieldAlert, Wifi } from "lucide-react";
import GrafanaDashboardSection from "@/components/GrafanaDashboardSection";
import { useShfiOverview } from "@/lib/api";
import { EmptyState, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

type InfraView = "overview" | "api" | "queues";
interface Dependency { name?: string; status?: string; latencyMs?: number; }
interface HealthOverview {
  overallStatus?: string; dependencies?: Record<string, Dependency>;
  metrics?: { openIncidents?: number; criticalIncidents?: number };
}
const TABS: Array<{ id: InfraView; label: string; description: string }> = [
  { id: "overview", label: "Platform overview", description: "Infrastructure overview and service telemetry" },
  { id: "api", label: "API performance", description: "Throughput, latency percentiles and request failures" },
  { id: "queues", label: "Queues & outbox", description: "Background processing, queue depth and outbox reliability" },
];
export default function InfrastructureMonitoringPage() {
  const [activeTab, setActiveTab] = useState<InfraView>("overview");
  const { data, error, isLoading, mutate } = useShfiOverview();
  const overview = data as HealthOverview | undefined;
  const dependencies = Object.entries(overview?.dependencies || {});
  const active = TABS.find((tab) => tab.id === activeTab) || TABS[0];

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Platform operations" title="Infrastructure & Grafana" description="Platform-wide observability, application performance and background-processing telemetry. Restricted to platform administrators."
        action={<button type="button" onClick={() => mutate()} className="sa-secondary-button"><RefreshCw className="h-3.5 w-3.5" /> Refresh health</button>} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sa-card flex items-center justify-between p-4"><div><div className="text-[10px] text-[#928679]">Overall health</div><div className="mt-1 text-[17px] font-bold text-[#3e342a]">{isLoading ? "Checking…" : error || !overview ? "Unavailable" : overview.overallStatus || "Unknown"}</div></div>{error || !overview ? <StatusPill status="UNKNOWN" /> : <StatusPill status={overview.overallStatus} />}</div>
        <div className="sa-card flex items-center justify-between p-4"><div><div className="text-[10px] text-[#928679]">Open incidents</div><div className="mt-1 text-[17px] font-bold text-[#3e342a]">{isLoading || error ? "—" : overview?.metrics?.openIncidents ?? "—"}</div></div><ShieldAlert className="h-5 w-5 text-[#9d6f4b]" /></div>
        <div className="sa-card flex items-center justify-between p-4"><div><div className="text-[10px] text-[#928679]">Critical incidents</div><div className="mt-1 text-[17px] font-bold text-[#3e342a]">{isLoading || error ? "—" : overview?.metrics?.criticalIncidents ?? "—"}</div></div><Activity className="h-5 w-5 text-[#9d6f4b]" /></div>
      </div>
      <Panel title="Service dependency health" description="Live dependency signals returned by the SHFI health endpoint." action={<StatusPill status={error || !overview ? "UNKNOWN" : overview.overallStatus} />}>
        {isLoading ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[1,2,3,4].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-[#f2eee8]" />)}</div>
          : error || dependencies.length === 0 ? <EmptyState icon={Server} title="Dependency status unavailable" description="No verified dependency readings were returned. Grafana may provide additional telemetry when its gateway is reachable." />
          : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{dependencies.map(([key,dependency]) => {
            const Icon = key.toLowerCase().includes("database") ? Database : key.toLowerCase().includes("queue") ? Layers : key.toLowerCase().includes("redis") ? Wifi : Server;
            return <div key={key} className="rounded-xl border border-[#eee7de] bg-white p-4"><div className="flex items-center justify-between gap-2"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f5efe7] text-[#806144]"><Icon className="h-4 w-4" /></div><StatusPill status={dependency.status} /></div><div className="mt-3 text-[11px] font-bold text-[#473b30]">{dependency.name || key}</div><div className="mt-1 text-[10px] text-[#928679]">{typeof dependency.latencyMs === "number" ? "Reported latency " + dependency.latencyMs + " ms" : "Latency not reported"}</div></div>;
          })}</div>}
      </Panel>
      <div className="flex flex-wrap gap-2 rounded-xl border border-[#e9e1d7] bg-white p-1.5">
        {TABS.map((tab) => <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={"rounded-lg px-4 py-2 text-[11px] font-bold transition " + (activeTab === tab.id ? "bg-[#76583b] text-white shadow-sm" : "text-[#786c60] hover:bg-[#f7f3ed]")}>{tab.label}</button>)}
      </div>
      <GrafanaDashboardSection
        dashboardUid={activeTab === "overview" ? "ssvm_platform_overview" : activeTab === "api" ? "ssvm_api_performance" : "ssvm_queues_and_outbox"}
        dashboardSlug={activeTab === "overview" ? "platform-overview" : activeTab === "api" ? "api-performance" : "queues-and-outbox"}
        title={active.label} description={active.description} hideViewOptions />
    </div>
  );
}
