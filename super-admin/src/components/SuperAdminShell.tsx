"use client";

import { useEffect,useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence,motion } from "framer-motion";
import { Activity,BarChart3,Building2,ChevronDown,ClipboardList,Database,LayoutDashboard,LogOut,Menu,Network,Settings2,ShieldCheck,Server,X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { SuperAdminBreadcrumbs } from "@/components/Breadcrumbs";

export interface SuperAdminSubItem {label:string;href:string;badge?:string;}
export interface SuperAdminNavItem {icon:string;label:string;href:string;gradient:string;matchPrefix?:boolean;children?:SuperAdminSubItem[];}
export interface SuperAdminNavGroup {title:string;items:SuperAdminNavItem[];}
export const SUPER_ADMIN_NAV_GROUPS:SuperAdminNavGroup[]=[
  {title:"WORKSPACE",items:[{icon:"dashboard",label:"Command Center",href:"/dashboard",gradient:"instrument",matchPrefix:false}]},
  {title:"SCHOOL ECOSYSTEM",items:[
    {
      icon:"schools",
      label:"School Network",
      href:"/dashboard/schools",
      gradient:"instrument",
      matchPrefix:true,
      children:[
        {label:"Directory",href:"/dashboard/schools"},
        {label:"Finance Monitoring",href:"/dashboard/schools/finance",badge:"1"},
        {label:"TOTP Security (2FA)",href:"/dashboard/schools/totp",badge:"3"},
        {label:"Grafana & Prometheus",href:"/dashboard/schools/monitoring",badge:"4"},
        {label:"Gateway & Password Reset",href:"/dashboard/schools/gateway-reset",badge:"2"},
      ]
    },
    {icon:"requests",label:"Registrations & Onboarding",href:"/dashboard/requests",gradient:"instrument",matchPrefix:true},
  ]},
  {title:"INTELLIGENCE",items:[{icon:"analytics",label:"Global Analytics",href:"/dashboard/analytics",gradient:"instrument",matchPrefix:true}]},
  {title:"TRUST & GOVERNANCE",items:[
    {icon:"security",label:"Security Center",href:"/dashboard/security",gradient:"instrument",matchPrefix:true},
    {icon:"governance",label:"Data Governance",href:"/dashboard/governance",gradient:"instrument",matchPrefix:true},
  ]},
  {title:"PLATFORM OPERATIONS",items:[
    {icon:"infrastructure",label:"Infrastructure & Grafana",href:"/dashboard/infrastructure",gradient:"instrument",matchPrefix:true},
    {icon:"health",label:"Health & SHFI",href:"/dashboard/shfi",gradient:"instrument",matchPrefix:true},
    {icon:"settings",label:"Platform Configuration",href:"/dashboard/settings",gradient:"instrument",matchPrefix:true},
  ]},
];
const NAV_ICONS={dashboard:LayoutDashboard,schools:Building2,requests:ClipboardList,analytics:BarChart3,security:ShieldCheck,governance:Database,infrastructure:Server,health:Activity,settings:Settings2};
export function isRouteActive(currentPath:string,item:SuperAdminNavItem):boolean{
  if (item.children) {
    return currentPath === item.href || item.children.some(c => currentPath === c.href || currentPath.startsWith(c.href + "/"));
  }
  return item.matchPrefix?currentPath===item.href||currentPath.startsWith(item.href+"/"):currentPath===item.href;
}

function Brand({ displayName, primaryColor }: { displayName?: string; primaryColor?: string }){
  return <Link href="/dashboard" className="flex items-center gap-3 px-5 py-5 no-underline">
    <div className="sa-brand-mark flex h-10 w-10 items-center justify-center rounded-2xl" style={primaryColor ? { backgroundColor: primaryColor } : undefined}><Network className="h-[18px] w-[18px]"/></div>
    <div className="min-w-0"><div className="sa-brand-name text-[14px] font-semibold tracking-[-.035em]">{displayName || "SSVM ERP"}</div><div className="sa-brand-subtitle mt-0.5 text-[8px] font-medium uppercase tracking-[.2em]">PLATFORM CONSOLE</div></div>
  </Link>;
}
function Navigation({onNavigate}:{onNavigate?:()=>void}){
  const pathname=usePathname();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ "/dashboard/schools": true });

  const toggleExpand = (href: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setExpanded(prev => ({ ...prev, [href]: !prev[href] }));
  };

  return <nav aria-label="Super Admin navigation" className="sa-scrollbar flex-1 overflow-y-auto px-3 pb-4 pt-2">
    {SUPER_ADMIN_NAV_GROUPS.map(group=><div key={group.title} className="mb-5">
      <div className="sa-nav-group-label px-3 pb-2 text-[8px] font-semibold uppercase tracking-[.19em]">{group.title}</div>
      <div className="space-y-1">{group.items.map(item=>{
        const active=isRouteActive(pathname,item);
        const Icon=NAV_ICONS[item.icon as keyof typeof NAV_ICONS]||LayoutDashboard;
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const isExpanded = expanded[item.href] ?? active;

        return <div key={item.href} className="space-y-1">
          <div className="group relative flex items-center">
            <Link href={item.href} onClick={onNavigate} aria-current={active?"page":undefined}
              className="sa-nav-link flex-1 relative flex items-center gap-3 rounded-2xl px-3 py-[10px] text-[11px] font-medium no-underline">
              {active?<motion.span layoutId="sa-nav-indicator" className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-[#f15a24]"/>:null}
              <span className="sa-nav-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"><Icon className="h-[15px] w-[15px]" strokeWidth={1.65}/></span>
              <span className="min-w-0 flex-1 leading-4">{item.label}</span>
              {active?<span className="sa-nav-active-dot h-1.5 w-1.5 rounded-full"/>:null}
            </Link>

            {hasChildren && (
              <button
                type="button"
                onClick={(e) => toggleExpand(item.href, e)}
                className="absolute right-2 p-1.5 text-[#9a8e81] hover:text-[#282828] rounded-lg transition-transform duration-200 cursor-pointer"
                aria-label={`Toggle ${item.label} submenu`}
              >
                <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} />
              </button>
            )}
          </div>

          {hasChildren && isExpanded && (
            <div className="ml-6 space-y-1 pl-3 border-l border-[#e7e1d8]">
              {item.children!.map((sub) => {
                const isSubActive = pathname === sub.href;
                return (
                  <Link
                    key={sub.href}
                    href={sub.href}
                    onClick={onNavigate}
                    className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[10px] font-medium transition no-underline ${
                      isSubActive
                        ? "bg-[#ffffff] text-[#f15a24] shadow-xs font-semibold"
                        : "text-[#7a7063] hover:text-[#333333] hover:bg-white/60"
                    }`}
                  >
                    <span>{sub.label}</span>
                    {sub.badge && (
                      <span className="rounded-full bg-[#f4ede4] px-1.5 py-0.2 text-[8px] font-bold text-[#8c6b47]">
                        {sub.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>;
      })}</div>
    </div>)}
  </nav>;
}
export function SuperAdminShell({children}:{children:React.ReactNode}){
  const {user,logout}=useAuth();const pathname=usePathname();const [mobileOpen,setMobileOpen]=useState(false);
  const currentItem=SUPER_ADMIN_NAV_GROUPS.flatMap(group=>group.items).find(item=>isRouteActive(pathname,item));
  const pageTitle=currentItem?.label||"Platform console";
  useEffect(()=>{const handleKey=(event:KeyboardEvent)=>{if(event.key==="Escape")setMobileOpen(false);};window.addEventListener("keydown",handleKey);return()=>window.removeEventListener("keydown",handleKey);},[]);
  const [presentation, setPresentation] = useState<{
    displayName: string;
    primaryColor: string;
    maintenanceBannerEnabled: boolean;
    maintenanceBannerMessage: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/v1/platform/settings/public", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.success && json.data) {
          setPresentation(json.data);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [pathname]);
  useEffect(()=>setMobileOpen(false),[pathname]);
  return <div className="sa-shell min-h-screen">
    <aside className="sa-sidebar fixed inset-y-0 left-0 z-40 hidden w-[250px] flex-col border-r lg:flex">
      <Brand displayName={presentation?.displayName} primaryColor={presentation?.primaryColor}/><div className="sa-sidebar-divider mx-5 mb-3 h-px"/>
      <Navigation/>
      <div className="border-t border-[#e5e5e5] p-3">
        <div className="sa-profile-card flex items-center gap-3 rounded-2xl p-3">
          <div className="sa-profile-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold">{(user?.name||"Super Admin").charAt(0).toUpperCase()}</div>
          <div className="min-w-0 flex-1"><div className="sa-profile-name truncate text-[10px] font-semibold">{user?.name||"Super Admin"}</div><div className="sa-profile-email mt-0.5 truncate text-[9px]">{user?.email||"Platform account"}</div></div>
          <button onClick={logout} aria-label="Sign out" title="Sign out" className="sa-signout rounded-full p-2 transition"><LogOut className="h-3.5 w-3.5"/></button>
        </div>
        <div className="sa-sidebar-footnote px-2 pt-2 text-[8px] tracking-[.08em]">SSVM ERP · PLATFORM ACCESS</div>
      </div>
    </aside>

    <header className="sa-topbar sticky top-0 z-30 flex h-[64px] items-center justify-between border-b px-4 lg:ml-[250px] lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button onClick={()=>setMobileOpen(true)} aria-label="Open navigation" className="rounded-full p-2 text-[#777777] hover:bg-white lg:hidden"><Menu className="h-[18px] w-[18px]"/></button>
        <div className="min-w-0"><div className="sa-topbar-kicker hidden text-[8px] font-medium uppercase tracking-[.2em] sm:block">SSVM ERP / PLATFORM</div><div className="sa-topbar-title truncate text-[12px] font-semibold">{pageTitle}</div></div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="sa-topbar-role hidden rounded-full px-3 py-1.5 text-[9px] font-medium tracking-[.06em] sm:inline-flex">PLATFORM ADMINISTRATOR</span>
        <div className="sa-topbar-avatar flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-semibold">{(user?.name||"S").charAt(0).toUpperCase()}</div>
      </div>
    </header>

    <main className="sa-workspace min-h-[calc(100vh-64px)] px-4 pb-10 pt-6 lg:ml-[250px] lg:px-8 lg:pt-8">
      <div className="mx-auto max-w-[1560px]">
        {presentation?.maintenanceBannerEnabled && (
          <div role="status" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[12px] font-semibold text-amber-900">
            {presentation.maintenanceBannerMessage || "Platform maintenance mode is active."}
          </div>
        )}
        <SuperAdminBreadcrumbs/><div key={pathname} className="sa-page-enter">{children}</div>
      </div>
    </main>

    <AnimatePresence>
      {mobileOpen?<><motion.button aria-label="Close navigation backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setMobileOpen(false)} className="fixed inset-0 z-[60] bg-black/15 backdrop-blur-[2px] lg:hidden"/>
        <motion.aside initial={{x:"-100%"}} animate={{x:0}} exit={{x:"-100%"}} transition={{type:"spring",damping:28,stiffness:260}} className="sa-sidebar fixed inset-y-0 left-0 z-[70] flex w-[280px] flex-col border-r shadow-2xl lg:hidden">
          <div className="flex items-center justify-between"><Brand/><button onClick={()=>setMobileOpen(false)} aria-label="Close navigation" className="mr-4 rounded-full p-2 text-[#777777] hover:bg-white"><X className="h-4 w-4"/></button></div>
          <div className="sa-sidebar-divider mx-5 mb-3 h-px"/><Navigation onNavigate={()=>setMobileOpen(false)}/>
          <div className="border-t border-[#e5e5e5] p-4"><div className="sa-profile-email text-[9px]">{user?.email||"Platform account"}</div></div>
        </motion.aside></>:null}
    </AnimatePresence>
  </div>;
}
