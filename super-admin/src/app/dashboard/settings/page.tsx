"use client";

import Link from "next/link";
import { Building2, Database, LockKeyhole, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { PageIntro,Panel,StatusPill } from "@/components/PlatformUI";

const sections=[
  {title:"Platform branding",description:"Global white-label settings, platform logo, colours and shared sign-in presentation.",icon:Sparkles,status:"NOT AVAILABLE",detail:"A persisted platform branding configuration API is not currently connected to this page."},
  {title:"Global feature controls",description:"Platform-level feature switches and deployment-wide configuration.",icon:SlidersHorizontal,status:"NOT AVAILABLE",detail:"Static example feature flags have been removed so the console does not imply that they are live or editable."},
  {title:"Platform security configuration",description:"Platform identity, tenant isolation, privileged access and global security policies.",icon:LockKeyhole,status:"REFERENCE",detail:"Security controls are enforced through backend authentication, authorization and database policies; this screen does not change them."},
];
export default function GlobalSettingsPage(){
  return(
    <div className="space-y-6">
      <PageIntro eyebrow="Platform operations" title="Platform Configuration" description="Central administration of platform-wide configuration. The current backend does not expose a persisted configuration editor, so this page contains no simulated settings."/>
      <div className="rounded-xl border border-[#eadfce] bg-[#fbf7f0] p-4"><div className="flex items-start gap-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#806144]"><Database className="h-4 w-4"/></div><div><div className="text-[12px] font-bold text-[#594731]">Configuration editor not connected</div><p className="mt-1 text-[11px] leading-5 text-[#887a69]">The previous interface showed hardcoded branding values and feature flags in read-only mode. Those sample values are intentionally no longer presented as current platform configuration.</p></div></div></div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">{sections.map(section=>{const Icon=section.icon;return <section key={section.title} className="sa-card p-5"><div className="flex items-start justify-between gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f4eee6] text-[#806144]"><Icon className="h-5 w-5"/></div><StatusPill status={section.status}/></div><h2 className="mt-4 text-[13px] font-bold text-[#40362d]">{section.title}</h2><p className="mt-1 text-[10px] leading-5 text-[#8e8276]">{section.description}</p><div className="mt-4 border-t border-[#f0ebe5] pt-3 text-[10px] leading-5 text-[#827568]">{section.detail}</div></section>;})}</div>
      <Panel title="Platform administration" description="Operational functions are available in their dedicated, API-backed workspaces."><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Link href="/dashboard/schools" className="sa-secondary-button justify-start"><Building2 className="h-4 w-4"/> Manage school tenants</Link><Link href="/dashboard/security" className="sa-secondary-button justify-start"><ShieldCheck className="h-4 w-4"/> Open security center</Link></div></Panel>
    </div>
  );
}
