"use client";

import { useMemo, useState } from "react";
import { Activity, FileText, KeyRound, LockKeyhole, RefreshCw, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import GrafanaDashboardSection from "@/components/GrafanaDashboardSection";
import { useSecurityAuditLogs } from "@/lib/api";
import { EmptyState, MetricCard, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

interface AuditLogEntry {
  id: string; action: string; details?: unknown; ipAddress?: string; userAgent?: string; createdAt: string;
  user?: { id: string; name?: string; email?: string };
  school?: { id: string; name?: string };
}
function maskEmail(email?: string): string {
  if (!email) return "SYSTEM";
  const [user,domain]=email.split("@");
  if (!domain) return "ANONYMOUS";
  const userMask=user.length<=2 ? "**" : user[0]+"***"+user[user.length-1];
  const parts=domain.split(".");
  const domainMask=parts.length>1 ? parts[0][0]+"***."+parts.slice(1).join(".") : "host.internal";
  return userMask+"@"+domainMask;
}
function maskIp(ip?: string): string {
  if (!ip) return "INTERNAL";
  const parts=ip.split(".");
  return parts.length===4 ? parts[0]+"."+parts[1]+".***.***" : "MASKED";
}

export default function SecurityCenterPage() {
  const [activeView,setActiveView]=useState<"overview"|"events">("overview");
  const [searchQuery,setSearchQuery]=useState("");
  const [actionFilter,setActionFilter]=useState("ALL");
  const {data,error,isLoading,mutate}=useSecurityAuditLogs();
  const logs:AuditLogEntry[]=Array.isArray(data)?data:[];
  const filteredLogs=useMemo(()=>logs.filter((log)=>{
    const query=searchQuery.trim().toLowerCase();
    const match=!query || log.action.toLowerCase().includes(query) ||
      (log.school?.name||"").toLowerCase().includes(query) ||
      (log.user?.email||"").toLowerCase().includes(query);
    return match && (actionFilter==="ALL" || log.action===actionFilter);
  }),[logs,searchQuery,actionFilter]);
  const actions=Array.from(new Set(logs.map(log=>log.action))).sort();
  const schoolContexts=new Set(logs.map(log=>log.school?.id).filter(Boolean)).size;
  const latestEvent=logs.length?[...logs].sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime())[0]:undefined;

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Trust & governance" title="Security Center" description="Platform security telemetry, protected access controls and privacy-aware audit history."
        action={<button type="button" onClick={()=>mutate()} className="sa-secondary-button"><RefreshCw className={"h-3.5 w-3.5 "+(isLoading?"animate-spin":"")}/> Refresh events</button>} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Audit events returned" value={error?"—":logs.length.toLocaleString("en-IN")} helper="Current audit API result set" icon={FileText} loading={isLoading}/>
        <MetricCard label="Distinct action types" value={error?"—":actions.length.toLocaleString("en-IN")} helper="Action categories in returned events" icon={Activity} accent="#9a7955" loading={isLoading}/>
        <MetricCard label="School contexts" value={error?"—":schoolContexts.toLocaleString("en-IN")} helper="Distinct tenant contexts represented" icon={ShieldCheck} accent="#64816e" loading={isLoading}/>
        <MetricCard label="Most recent event" value={latestEvent?new Date(latestEvent.createdAt).toLocaleDateString("en-IN"):error?"—":"None"} helper={latestEvent?new Date(latestEvent.createdAt).toLocaleTimeString("en-IN"):"From returned audit events"} icon={KeyRound} accent="#8b765f" loading={isLoading}/>
      </div>

      <div className="flex flex-wrap gap-2 rounded-xl border border-[#e9e1d7] bg-white p-1.5">
        <button type="button" onClick={()=>setActiveView("overview")} className={"rounded-lg px-4 py-2 text-[11px] font-bold transition "+(activeView==="overview"?"bg-[#76583b] text-white":"text-[#786c60] hover:bg-[#f7f3ed]")}>Security telemetry</button>
        <button type="button" onClick={()=>setActiveView("events")} className={"rounded-lg px-4 py-2 text-[11px] font-bold transition "+(activeView==="events"?"bg-[#76583b] text-white":"text-[#786c60] hover:bg-[#f7f3ed]")}>Audit event registry</button>
      </div>

      {activeView==="overview"?(
        <>
          <GrafanaDashboardSection dashboardUid="ssvm_security_events" dashboardSlug="security-events-and-guardrails"
            title="Security telemetry" description="Authentication failures, lockouts, CSRF checks and webhook validation signals from the platform observability stack." hideViewOptions/>
          <Panel title="Recent audit activity" description="Latest events returned by the audit log API." action={<button type="button" onClick={()=>setActiveView("events")} className="text-[11px] font-bold text-[#76583b]">View registry →</button>} bodyClassName="p-0">
            {isLoading?<div className="p-8 text-center text-[11px] text-[#928679]">Loading audit events…</div>
              :error?<div className="p-6 text-[12px] text-[#9a5146]">Audit events could not be loaded. No security status is inferred from a failed request.</div>
              :logs.length===0?<EmptyState icon={FileText} title="No audit events returned" description="The audit service returned an empty event set."/>
              :<div className="sa-table-wrap"><table className="sa-table"><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>School context</th><th>Masked IP</th></tr></thead><tbody>
                {logs.slice(0,6).map(log=><tr key={log.id}><td>{new Date(log.createdAt).toLocaleString("en-IN")}</td><td className="font-semibold text-[#4b3b2b]">{log.action}</td><td>{maskEmail(log.user?.email)}</td><td>{log.school?.name||"Platform / global"}</td><td className="font-mono text-[10px]">{maskIp(log.ipAddress)}</td></tr>)}
              </tbody></table></div>}
          </Panel>
        </>
      ):(
        <Panel title="Sanitized platform audit stream" description="Personal identifiers and network details are masked in this view." bodyClassName="p-0">
          <div className="flex flex-col gap-3 border-b border-[#f0ebe5] p-4 sm:flex-row">
            <div className="relative flex-1"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a09283]"/><input className="sa-input pl-10" value={searchQuery} onChange={event=>setSearchQuery(event.target.value)} placeholder="Search action, school or masked actor"/></div>
            <select className="sa-input min-w-[190px] sm:w-auto" value={actionFilter} onChange={event=>setActionFilter(event.target.value)}><option value="ALL">All actions</option>{actions.map(action=><option key={action} value={action}>{action}</option>)}</select>
          </div>
          {isLoading?<div className="p-8 text-center text-[11px] text-[#928679]">Loading audit registry…</div>
            :error?<div className="p-6 text-[12px] text-[#9a5146]">Unable to load audit events. Refresh after checking the platform API.</div>
            :filteredLogs.length===0?<EmptyState icon={Search} title="No matching audit events" description="Try a different filter or search phrase."/>
            :<div className="sa-table-wrap"><table className="sa-table"><thead><tr><th>Timestamp</th><th>Action</th><th>Actor (masked)</th><th>School context</th><th>IP address (masked)</th><th>Record</th></tr></thead><tbody>
              {filteredLogs.map(log=><tr key={log.id}><td className="whitespace-nowrap">{new Date(log.createdAt).toLocaleString("en-IN")}</td><td><span className="font-semibold text-[#4b3b2b]">{log.action}</span></td><td>{maskEmail(log.user?.email)}</td><td>{log.school?.name||"Platform / global"}</td><td className="font-mono text-[10px]">{maskIp(log.ipAddress)}</td><td><StatusPill status="RECORDED"/></td></tr>)}
            </tbody></table></div>}
        </Panel>
      )}
      <div className="flex items-start gap-2 rounded-xl border border-[#e9e1d7] bg-[#faf8f5] p-4 text-[10px] leading-5 text-[#85796c]"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-[#806144]"/>This screen displays returned audit records and Grafana telemetry. It does not claim that every security control is currently healthy merely because the page loaded.</div>
    </div>
  );
}
