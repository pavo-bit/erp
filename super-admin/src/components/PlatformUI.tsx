"use client";

import type {ReactNode} from "react";
import type {LucideIcon} from "lucide-react";
import {motion} from "framer-motion";
import {ArrowUpRight} from "lucide-react";

export function PageIntro({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:ReactNode}){
  return <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0"><div className="sa-eyebrow mb-2">{eyebrow}</div><h1 className="sa-page-title">{title}</h1><div className="sa-page-accent"/><p className="sa-page-description mt-2 max-w-2xl text-[12px] leading-6">{description}</p></div>
    {action?<div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>:null}
  </div>;
}
export function MetricCard({label,value,helper,icon:Icon,accent="#f15a24",loading=false}:{label:string;value:string|number;helper?:string;icon:LucideIcon;accent?:string;loading?:boolean}){
  return <motion.div initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} whileHover={{y:-2}} transition={{duration:.22}}
    className="sa-card sa-metric-card min-w-0 p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0">
      <div className="text-[9px] font-semibold uppercase tracking-[.12em] text-[#999999]">{label}</div>
      <div className="sa-metric-value mt-3 text-[30px] font-medium">{loading?<span className="inline-block h-8 w-20 animate-pulse rounded-full bg-[#e7e7e7]"/>:value}</div>
      {helper?<div className="mt-1.5 text-[10px] leading-4 text-[#999999]">{helper}</div>:null}
    </div>
    <div className="sa-metric-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{color:accent}}><Icon className="h-[17px] w-[17px]" strokeWidth={1.6}/></div></div>
  </motion.div>;
}
export function Panel({title,description,action,children,className="",bodyClassName=""}:{title:string;description?:string;action?:ReactNode;children:ReactNode;className?:string;bodyClassName?:string}){
  return <section className={"sa-card sa-panel min-w-0 overflow-hidden "+className}>
    <div className="sa-panel-heading flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
      <div><h2 className="text-[12px] font-semibold tracking-[.01em] text-[#3b3b3b]">{title}</h2>{description?<p className="mt-1 text-[10px] text-[#999999]">{description}</p>:null}</div>
      {action}
    </div><div className={bodyClassName||"p-5"}>{children}</div>
  </section>;
}
export function StatusPill({status}:{status?:string|null}){
  const value=(status||"UNKNOWN").toUpperCase();
  const good=["ACTIVE","APPROVED","HEALTHY","ENABLED","PUBLISHED","SUCCESS","PAID","RECORDED"].includes(value);
  const warning=["PENDING","TRIAL","DEGRADED","UNDER_REVIEW","INVESTIGATING","HIGH","ATTENTION_REQUIRED","LOADING"].includes(value);
  const danger=["SUSPENDED","REJECTED","FAILED","CRITICAL","UNHEALTHY","CANCELLED","EXPIRED","DISABLED","BLOCKED"].includes(value);
  const tone=good?"sa-status--good":warning?"sa-status--warning":danger?"sa-status--danger":"sa-status--neutral";
  return <span className={"sa-status "+tone}><span className="sa-status-dot"/>{value.replace(/_/g," ")}</span>;
}
export function HorizontalBarList({items,emptyMessage="No records available.",valueSuffix="",accent="#f15a24"}:{items:Array<{label:string;value:number}>;emptyMessage?:string;valueSuffix?:string;accent?:string}){
  const maxValue=Math.max(1,...items.map(item=>item.value));
  if(items.length===0)return <div className="py-8 text-center text-xs text-[#999999]">{emptyMessage}</div>;
  return <div className="space-y-4">{items.map((item,index)=>{
    const width=Math.max(item.value>0?2:0,(item.value/maxValue)*100);
    return <div key={item.label}><div className="mb-1.5 flex items-center justify-between gap-3"><span className="truncate text-[10px] font-medium text-[#626262]">{item.label}</span><span className="shrink-0 text-[10px] font-semibold tabular-nums text-[#555555]">{item.value.toLocaleString("en-IN")}{valueSuffix}</span></div>
      <div className="h-[6px] overflow-hidden rounded-full bg-[#e8e8e8] shadow-[inset_2px_2px_4px_#dcdcdc,inset_-2px_-2px_4px_#fff]"><motion.div initial={{width:0}} animate={{width:String(width)+"%"}} transition={{duration:.72,delay:index*.04,ease:"easeOut"}} className="h-full rounded-full" style={{background:"linear-gradient(90deg,"+accent+",#ff946e)"}}/></div></div>;
  })}</div>;
}
export function EmptyState({title,description,icon:Icon}:{title:string;description:string;icon:LucideIcon}){
  return <div className="flex flex-col items-center justify-center px-5 py-12 text-center"><div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#f1f1f1] text-[#f15a24] shadow-[inset_3px_3px_6px_#dedede,inset_-3px_-3px_6px_#fff]"><Icon className="h-[18px] w-[18px]"/></div><h3 className="text-[12px] font-semibold text-[#414141]">{title}</h3><p className="mt-1 max-w-sm text-[10px] leading-5 text-[#999999]">{description}</p></div>;
}
export function InlineLink({href,children}:{href:string;children:ReactNode}){
  return <a href={href} className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#f15a24] no-underline hover:text-[#d94c1b]">{children}<ArrowUpRight className="h-3 w-3"/></a>;
}
