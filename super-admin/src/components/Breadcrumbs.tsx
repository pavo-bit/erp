"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {ChevronRight,Home} from "lucide-react";

const LABELS:Record<string,string>={
 dashboard:"Command Center",schools:"School Network",requests:"Registrations & Onboarding",
 analytics:"Global Analytics",security:"Security Center",governance:"Data Governance",
 infrastructure:"Infrastructure & Grafana",shfi:"Health & SHFI",settings:"Platform Configuration",
 modules:"Module Entitlements",shifts:"Shift Configuration",
};
export function SuperAdminBreadcrumbs(){
 const pathname=usePathname();
 if(pathname==="/dashboard")return null;
 const segments=pathname.split("/").filter(Boolean);
 const crumbs:Array<{label:string;href?:string}>=[{label:"Command Center",href:"/dashboard"}];
 if(segments.length>1){const section=segments[1];crumbs.push({label:LABELS[section]||section.replace(/-/g," ")});if(section==="schools"&&segments.length>=4)crumbs.push({label:LABELS[segments[3]]||"Tenant details"});}
 return <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 text-[9px] font-medium tracking-[.04em] text-[#a1a1a1]">
   <Home className="h-3 w-3"/>{crumbs.map((crumb,index)=><div key={crumb.label} className="flex items-center gap-2">{index>0?<ChevronRight className="h-3 w-3 text-[#c9c9c9]"/>:null}
    {crumb.href&&index<crumbs.length-1?<Link href={crumb.href} className="text-[#999999] no-underline hover:text-[#f15a24]">{crumb.label}</Link>:<span className={index===crumbs.length-1?"font-semibold text-[#5a5a5a]":""}>{crumb.label}</span>}</div>)}
 </nav>;
}
