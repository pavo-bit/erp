"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Activity, ExternalLink, Maximize2, Minimize2, RefreshCw, ShieldAlert } from "lucide-react";

export interface ViewOption { id: string; label: string; icon: string; panelId?: number; description: string; }
const DEFAULT_VIEW_OPTIONS: ViewOption[] = [
  { id: "overview", label: "Executive overview", icon: "◫", description: "Platform-wide infrastructure and service telemetry" },
  { id: "traffic", label: "Live traffic", icon: "↗", panelId: 7, description: "HTTP request throughput by API route" },
  { id: "latency", label: "API latency", icon: "◷", panelId: 8, description: "P50, P95 and P99 request latency" },
  { id: "finance", label: "Fee operations", icon: "₹", panelId: 9, description: "School invoice and collection telemetry" },
  { id: "users", label: "Role distribution", icon: "◎", panelId: 10, description: "Platform user distribution by role" },
  { id: "memory", label: "Node.js runtime", icon: "⌁", panelId: 11, description: "Process memory and V8 heap utilisation" },
];
const REFRESH_OPTIONS = [
  { label: "5 seconds", value: "5s" }, { label: "10 seconds", value: "10s" },
  { label: "30 seconds", value: "30s" }, { label: "1 minute", value: "1m" }, { label: "Manual", value: "" },
];
const TIME_RANGES = [
  { label: "15m", from: "now-15m" }, { label: "1h", from: "now-1h" },
  { label: "6h", from: "now-6h" }, { label: "24h", from: "now-24h" },
];
interface GrafanaDashboardSectionProps {
  dashboardUid?: string; dashboardSlug?: string; title?: string; description?: string;
  viewOptions?: ViewOption[]; hideViewOptions?: boolean;
}

export default function GrafanaDashboardSection({
  dashboardUid = "erp-overview",
  dashboardSlug = "erp-executive-overview",
  title = "Platform observability",
  description = "Live infrastructure and application telemetry through the protected platform gateway.",
  viewOptions = DEFAULT_VIEW_OPTIONS,
  hideViewOptions = false,
}: GrafanaDashboardSectionProps) {
  const [activeView, setActiveView] = useState(viewOptions[0]?.id || "overview");
  const [refreshInterval, setRefreshInterval] = useState("30s");
  const [timeRange, setTimeRange] = useState("now-1h");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [grafanaOnline, setGrafanaOnline] = useState<boolean | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const grafanaBaseUrl = (process.env.NEXT_PUBLIC_GRAFANA_PROXY_URL || process.env.NEXT_PUBLIC_GRAFANA_URL || "/api/v1/platform/grafana").replace(/\/$/, "");

  const checkGrafanaHealth = useCallback(async () => {
    try {
      const response = await fetch(grafanaBaseUrl + "/dashboard", { method: "GET", credentials: "include" });
      if (response.ok) { setGrafanaOnline(true); setHealthError(null); }
      else {
        setGrafanaOnline(false);
        setHealthError(response.status === 401 || response.status === 403
          ? "Your platform session is not authorised for the Grafana gateway."
          : "Grafana gateway returned HTTP " + response.status + ".");
      }
    } catch (error: unknown) {
      setGrafanaOnline(false);
      setHealthError(error instanceof Error ? error.message : "Grafana gateway is unreachable.");
    }
  }, [grafanaBaseUrl]);

  useEffect(() => {
    let mounted = true;
    const run = async () => { if (mounted) await checkGrafanaHealth(); };
    void run();
    const timer = window.setInterval(() => void run(), 30000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [checkGrafanaHealth]);

  const selectedView = viewOptions.find((view) => view.id === activeView) || viewOptions[0];
  const params = new URLSearchParams({ from: timeRange, to: "now", theme: "light" });
  if (refreshInterval) params.set("refresh", refreshInterval);
  let iframeUrl = "";
  if (selectedView?.panelId) {
    params.set("orgId", "1"); params.set("panelId", String(selectedView.panelId));
    iframeUrl = grafanaBaseUrl + "/d-solo/" + dashboardUid + "/" + dashboardSlug + "?" + params.toString();
  } else {
    params.set("kiosk", "tv");
    iframeUrl = grafanaBaseUrl + "/d/" + dashboardUid + "/" + dashboardSlug + "?" + params.toString();
  }
  const externalUrl = grafanaBaseUrl + "/d/" + dashboardUid + "/" + dashboardSlug + "?from=" + timeRange + "&to=now";

  const refresh = async () => {
    setIsRefreshing(true);
    setReloadKey((value) => value + 1);
    await checkGrafanaHealth();
    setIsRefreshing(false);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[18px] font-bold tracking-tight text-[#342d26]">{title}</h2>
            <span className={"sa-status " + (grafanaOnline === true ? "sa-status--good" : grafanaOnline === false ? "sa-status--danger" : "sa-status--neutral")}>
              <span className="sa-status-dot" />{grafanaOnline === true ? "Gateway connected" : grafanaOnline === false ? "Gateway unavailable" : "Checking gateway"}
            </span>
          </div>
          <p className="mt-1 max-w-2xl text-[11px] leading-5 text-[#8b8074]">{description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-[#e8e0d5] bg-white p-1">
            {TIME_RANGES.map((range) => <button key={range.from} type="button" onClick={() => setTimeRange(range.from)}
              className={"rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition " + (timeRange === range.from ? "bg-[#76583b] text-white" : "text-[#806f5c] hover:bg-[#f6f1ea]")}>{range.label}</button>)}
          </div>
          <select aria-label="Grafana refresh interval" value={refreshInterval} onChange={(event) => setRefreshInterval(event.target.value)} className="sa-input !min-h-[34px] !w-auto !py-1.5 text-[10px]">
            {REFRESH_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <button type="button" onClick={refresh} aria-label="Refresh Grafana" className="sa-secondary-button !min-h-[34px] !px-3"><RefreshCw className={"h-3.5 w-3.5 " + (isRefreshing ? "animate-spin" : "")} /></button>
          <button type="button" onClick={() => setIsFullscreen((value) => !value)} aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"} className="sa-secondary-button !min-h-[34px] !px-3">
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <a className="sa-primary-button !min-h-[34px]" href={externalUrl} target="_blank" rel="noopener noreferrer">Open Grafana <ExternalLink className="h-3.5 w-3.5" /></a>
        </div>
      </div>

      {!hideViewOptions && viewOptions.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {viewOptions.map((view) => <button key={view.id} type="button" onClick={() => setActiveView(view.id)}
            className={"inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-[11px] font-semibold transition " +
              (activeView === view.id ? "border-[#c8b397] bg-[#f2ebe2] text-[#63482f]" : "border-[#e9e1d7] bg-white text-[#807467] hover:bg-[#faf8f5]")}>
            <span>{view.icon}</span>{view.label}</button>)}
        </div>
      ) : null}

      <motion.div layout className={"overflow-hidden rounded-2xl border border-[#ded3c5] bg-[#15120f] shadow-[0_14px_40px_rgba(57,42,28,.10)] " + (isFullscreen ? "fixed inset-3 z-[9999] flex flex-col" : "")}>
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#28221c] px-4 py-3 text-[#efe7dc]">
          <div className="min-w-0"><div className="text-[11px] font-bold">{selectedView?.label || title}</div><div className="mt-0.5 truncate text-[9px] text-[#b9ab9a]">{selectedView?.description || description}</div></div>
          <div className="flex shrink-0 items-center gap-2 text-[9px] text-[#cabba9]"><Activity className="h-3.5 w-3.5" /><span>Platform gateway</span></div>
        </div>
        {grafanaOnline === null ? (
          <div className="flex h-[540px] flex-col items-center justify-center gap-3 bg-[#f8f5f0] px-6 text-center"><RefreshCw className="h-6 w-6 animate-spin text-[#8b6a48]" /><div className="text-[12px] font-semibold text-[#514538]">Checking Grafana gateway</div><p className="text-[10px] text-[#918477]">The dashboard will appear after the platform gateway responds.</p></div>
        ) : grafanaOnline === false ? (
          <div className="flex h-[540px] flex-col items-center justify-center bg-[#f8f5f0] px-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f8ece9] text-[#a45045]"><ShieldAlert className="h-6 w-6" /></div>
            <h3 className="text-[14px] font-bold text-[#44382d]">Grafana monitoring is unavailable</h3><p className="mt-2 max-w-lg text-[11px] leading-5 text-[#887c70]">{healthError || "The protected monitoring gateway could not be reached."}</p>
            <button type="button" onClick={refresh} className="sa-primary-button mt-4"><RefreshCw className="h-3.5 w-3.5" /> Retry connection</button>
          </div>
        ) : <iframe key={iframeUrl + "-" + reloadKey} src={iframeUrl} title={"Grafana - " + (selectedView?.label || title)}
            className={"w-full flex-1 border-0 bg-[#15120f] " + (isFullscreen ? "min-h-0" : selectedView?.panelId ? "h-[520px]" : "h-[720px]")} loading="eager" allowFullScreen />}
        {isFullscreen ? <button type="button" onClick={() => setIsFullscreen(false)} className="absolute right-5 top-3 z-10 rounded-lg border border-white/20 bg-[#30271f] px-3 py-2 text-[10px] font-bold text-white"><Minimize2 className="mr-1 inline h-3 w-3" /> Close full screen</button> : null}
      </motion.div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-[#978a7d]">
        <span>Embedded through the authenticated platform reverse-proxy gateway.</span><span>Platform administrator access only · Gateway checked every 30 seconds.</span>
      </div>
    </section>
  );
}
