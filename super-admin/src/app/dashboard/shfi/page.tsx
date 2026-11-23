"use client";

import { useMemo,useState } from "react";
import { Activity,AlertTriangle,CheckCircle2,Clock3,Database,Layers,RefreshCw,Search,Server,ShieldAlert,Wifi } from "lucide-react";
import { useShfiOverview,useShfiIncidents } from "@/lib/api";
import { EmptyState,MetricCard,PageIntro,Panel,StatusPill } from "@/components/PlatformUI";

interface Dependency{name?:string;status?:string;latencyMs?:number;lastChecked?:string;details?:Record<string,unknown>;}
interface HealthOverview{overallStatus?:string;timestamp?:string;version?:string;environment?:string;uptimeSeconds?:number;dependencies?:Record<string,Dependency>;metrics?:{openIncidents?:number;criticalIncidents?:number;eventsInLastHour?:number;memoryUsageMB?:number;cpuLoadAverage?:number[]};}
interface Incident{id:string;title:string;status:string;severity:string;category?:string;confidence?:number|string;initialSymptom?:string;summary?:string;rootCause?:string;affectedService?:string;affectedModule?:string;eventCount?:number;createdAt?:string;}
function formatUptime(seconds?:number):string{if(typeof seconds!=="number"||!Number.isFinite(seconds))return "—";const days=Math.floor(seconds/86400);const hours=Math.floor((seconds%86400)/3600);const minutes=Math.floor((seconds%3600)/60);return days>0?days+"d "+hours+"h":hours+"h "+minutes+"m";}

export default function ShfiDashboardPage(){
  const [selectedStatus,setSelectedStatus]=useState("ALL");
  const [searchTerm,setSearchTerm]=useState("");
  const {data:overviewData,error:overviewError,isLoading:overviewLoading,mutate:refreshOverview}=useShfiOverview();
  const {data:incidentsData,error:incidentsError,isLoading:incidentsLoading,mutate:refreshIncidents}=useShfiIncidents();
  const overview=overviewData as HealthOverview|undefined;
  const incidents:Incident[]=Array.isArray(incidentsData)?incidentsData:[];
  const filteredIncidents=useMemo(()=>incidents.filter(incident=>{
    const matchesStatus=selectedStatus==="ALL"||incident.status===selectedStatus;
    const query=searchTerm.trim().toLowerCase();
    const matchesSearch=!query||incident.title.toLowerCase().includes(query)||(incident.affectedService||"").toLowerCase().includes(query)||(incident.affectedModule||"").toLowerCase().includes(query);
    return matchesStatus&&matchesSearch;
  }),[incidents,selectedStatus,searchTerm]);
  const dependencies=Object.entries(overview?.dependencies||{});
  const refreshAll=()=>{void refreshOverview();void refreshIncidents();};

  return(
    <div className="space-y-6">
      <PageIntro eyebrow="Platform operations" title="System Health & Incident Management" description="Deep dependency probes, diagnostic events and incident records returned by SHFI."
        action={<button type="button" onClick={refreshAll} className="sa-secondary-button"><RefreshCw className={"h-3.5 w-3.5 "+(overviewLoading||incidentsLoading?"animate-spin":"")}/> Refresh telemetry</button>}/>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Overall platform state" value={overviewLoading?"Checking…":overviewError||!overview?"UNKNOWN":overview.overallStatus||"UNKNOWN"} helper={overview?.timestamp?"Checked "+new Date(overview.timestamp).toLocaleTimeString("en-IN"):"No verified probe timestamp"} icon={Activity} loading={overviewLoading}/>
        <MetricCard label="Open incidents" value={overviewLoading||overviewError?"—":overview?.metrics?.openIncidents??"—"} helper="Not closed or resolved" icon={ShieldAlert} accent="#9c7653" loading={overviewLoading}/>
        <MetricCard label="Critical incidents" value={overviewLoading||overviewError?"—":overview?.metrics?.criticalIncidents??"—"} helper="Not closed or resolved" icon={AlertTriangle} accent="#a75b4d" loading={overviewLoading}/>
        <MetricCard label="Process uptime" value={overviewLoading||overviewError?"—":formatUptime(overview?.uptimeSeconds)} helper={overview?"Environment: "+(overview.environment||"unknown"):"Unavailable"} icon={Clock3} accent="#64816e" loading={overviewLoading}/>
      </div>
      {overviewError?<div className="rounded-xl border border-[#ead4cd] bg-[#fff7f5] px-4 py-3 text-[12px] text-[#9a5146]">The SHFI health overview could not be loaded. Dependency health is unknown until a successful probe response is received.</div>:null}
      <Panel title="Dependency health" description="Live probes from PostgreSQL, Redis, BullMQ and file storage.">
        {overviewLoading?<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[1,2,3,4].map(n=><div key={n} className="h-24 animate-pulse rounded-xl bg-[#f2eee8]"/>)}</div>
          :overviewError||dependencies.length===0?<EmptyState icon={Server} title="Dependency state unavailable" description="No verified dependency readings are available. Do not infer service health from an empty response."/>
          :<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{dependencies.map(([key,dependency])=>{const Icon=key==="database"?Database:key==="redis"?Wifi:key==="queues"?Layers:Server;return <div key={key} className="rounded-xl border border-[#eee7de] bg-white p-4"><div className="flex items-center justify-between gap-2"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f5efe7] text-[#806144]"><Icon className="h-4 w-4"/></div><StatusPill status={dependency.status}/></div><div className="mt-3 text-[11px] font-bold text-[#473b30]">{dependency.name||key}</div><div className="mt-1 text-[10px] text-[#928679]">{typeof dependency.latencyMs==="number"?"Latency "+dependency.latencyMs+" ms":"Latency not reported"}</div>{dependency.lastChecked?<div className="mt-1 text-[9px] text-[#a19588]">Checked {new Date(dependency.lastChecked).toLocaleTimeString("en-IN")}</div>:null}</div>;})}</div>}
      </Panel>
      <Panel title="Incident registry" description="Search and filter incident records returned by the SHFI incident API." action={<StatusPill status={incidentsError?"UNKNOWN":incidentsLoading?"LOADING":"RETRIEVED"}/>}>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex flex-wrap gap-1.5">{["ALL","DETECTED","INVESTIGATING","RESOLVED","CLOSED"].map(status=><button key={status} type="button" onClick={()=>setSelectedStatus(status)} className={"rounded-lg px-3 py-2 text-[10px] font-bold transition "+(selectedStatus===status?"bg-[#76583b] text-white":"bg-[#f7f3ed] text-[#786c60] hover:bg-[#efe6db]")}>{status.replace(/_/g," ")}</button>)}</div><div className="relative sm:w-64"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a09283]"/><input className="sa-input pl-10" value={searchTerm} onChange={event=>setSearchTerm(event.target.value)} placeholder="Search incidents"/></div></div>
        {incidentsLoading?<div className="p-8 text-center text-[11px] text-[#928679]">Loading incident registry…</div>
          :incidentsError?<div className="rounded-xl border border-[#ead4cd] bg-[#fff7f5] p-4 text-[12px] text-[#9a5146]">The incident registry could not be loaded.</div>
          :filteredIncidents.length===0?<EmptyState icon={CheckCircle2} title="No incidents in this result set" description="The incident API returned no records matching the current filters. This does not replace the separate dependency health probe."/>
          :<div className="sa-table-wrap"><table className="sa-table"><thead><tr><th>Incident</th><th>Severity</th><th>Service / module</th><th>Status</th><th>Events</th><th>Created</th></tr></thead><tbody>
            {filteredIncidents.map(incident=><tr key={incident.id}><td><div className="font-semibold text-[#45392e]">{incident.title}</div><div className="mt-0.5 max-w-[420px] truncate text-[10px] text-[#978b7e]">{incident.initialSymptom||incident.summary||"No symptom summary"}</div></td><td><StatusPill status={incident.severity}/></td><td>{incident.affectedService||incident.affectedModule||incident.category||"—"}</td><td><StatusPill status={incident.status}/></td><td className="tabular-nums">{incident.eventCount??"—"}</td><td className="whitespace-nowrap">{incident.createdAt?new Date(incident.createdAt).toLocaleString("en-IN"):"—"}</td></tr>)}
          </tbody></table></div>}
      </Panel>
    </div>
  );
}
