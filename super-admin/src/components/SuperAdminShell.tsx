"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, BarChart3, Building2, ClipboardList, Database, LayoutDashboard,
  LogOut, Menu, Network, Settings2, ShieldCheck, Server, X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { SuperAdminBreadcrumbs } from "@/components/Breadcrumbs";

export interface SuperAdminNavItem {
  icon: string; label: string; href: string; gradient: string; matchPrefix?: boolean;
}
export interface SuperAdminNavGroup { title: string; items: SuperAdminNavItem[]; }

export const SUPER_ADMIN_NAV_GROUPS: SuperAdminNavGroup[] = [
  { title: "Workspace", items: [{ icon: "dashboard", label: "Command Center", href: "/dashboard", gradient: "wood", matchPrefix: false }] },
  { title: "School ecosystem", items: [
    { icon: "schools", label: "School Network", href: "/dashboard/schools", gradient: "wood", matchPrefix: true },
    { icon: "requests", label: "Registrations & Onboarding", href: "/dashboard/requests", gradient: "wood", matchPrefix: true },
  ]},
  { title: "Intelligence", items: [{ icon: "analytics", label: "Global Analytics", href: "/dashboard/analytics", gradient: "wood", matchPrefix: true }] },
  { title: "Trust & governance", items: [
    { icon: "security", label: "Security Center", href: "/dashboard/security", gradient: "wood", matchPrefix: true },
    { icon: "governance", label: "Data Governance", href: "/dashboard/governance", gradient: "wood", matchPrefix: true },
  ]},
  { title: "Platform operations", items: [
    { icon: "infrastructure", label: "Infrastructure & Grafana", href: "/dashboard/infrastructure", gradient: "wood", matchPrefix: true },
    { icon: "health", label: "Health & SHFI", href: "/dashboard/shfi", gradient: "wood", matchPrefix: true },
    { icon: "settings", label: "Platform Configuration", href: "/dashboard/settings", gradient: "wood", matchPrefix: true },
  ]},
];

const NAV_ICONS = {
  dashboard: LayoutDashboard, schools: Building2, requests: ClipboardList, analytics: BarChart3,
  security: ShieldCheck, governance: Database, infrastructure: Server, health: Activity, settings: Settings2,
};
export function isRouteActive(currentPath: string, item: SuperAdminNavItem): boolean {
  return item.matchPrefix ? currentPath === item.href || currentPath.startsWith(item.href + "/") : currentPath === item.href;
}
function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-3 px-5 py-5 no-underline">
      <div className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-[#76583b] text-white shadow-[0_6px_16px_rgba(97,69,41,.18)]"><Network className="h-5 w-5 text-white" /></div>
      <div className="min-w-0">
        <div className="text-[15px] font-extrabold tracking-[-.03em] text-[#302a24]">SSVM ERP</div>
        <div className="mt-0.5 text-[9px] font-bold uppercase tracking-[.16em] text-[#9a846c]">Platform console</div>
      </div>
    </Link>
  );
}
function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Super Admin navigation" className="sa-scrollbar flex-1 overflow-y-auto px-3 pb-4 pt-2">
      {SUPER_ADMIN_NAV_GROUPS.map((group) => (
        <div key={group.title} className="mb-5">
          <div className="px-3 pb-2 text-[9px] font-extrabold uppercase tracking-[.16em] text-[#a09283]">{group.title}</div>
          <div className="space-y-1">
            {group.items.map((item) => {
              const active = isRouteActive(pathname, item);
              const Icon = NAV_ICONS[item.icon as keyof typeof NAV_ICONS] || LayoutDashboard;
              return (
                <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
                  className={"group relative flex items-center gap-3 rounded-xl px-3 py-[10px] text-[12px] font-semibold no-underline transition-all " +
                    (active ? "bg-[#f2ebe2] text-[#674b31]" : "text-[#786e63] hover:bg-[#f8f5f1] hover:text-[#47382a]")}>
                  {active ? <motion.span layoutId="sa-nav-indicator" className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[#76583b]" /> : null}
                  <span className={"flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] transition-colors " +
                    (active ? "bg-white text-[#76583b] shadow-sm" : "bg-[#f7f4ef] text-[#948576] group-hover:text-[#76583b]")}>
                    <Icon className="h-[16px] w-[16px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1 leading-4">{item.label}</span>
                  {active ? <span className="h-1.5 w-1.5 rounded-full bg-[#8a6949]" /> : null}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
export function SuperAdminShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const currentItem = SUPER_ADMIN_NAV_GROUPS.flatMap((group) => group.items).find((item) => isRouteActive(pathname, item));
  const pageTitle = currentItem?.label || "Platform console";

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  return (
    <div className="sa-shell min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[258px] flex-col border-r border-[#e9e1d7] bg-white lg:flex">
        <Brand />
        <div className="mx-5 mb-3 h-px bg-[#f0ebe5]" />
        <Navigation />
        <div className="border-t border-[#eee8e0] p-3">
          <div className="flex items-center gap-3 rounded-xl bg-[#faf8f5] p-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#eadfd1] text-[12px] font-extrabold text-[#63492f]">{(user?.name || "Super Admin").charAt(0).toUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11px] font-bold text-[#44382c]">{user?.name || "Super Admin"}</div>
              <div className="mt-0.5 truncate text-[9px] text-[#95887a]">{user?.email || "Platform account"}</div>
            </div>
            <button onClick={logout} aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-[#887a6a] transition hover:bg-white hover:text-[#76583b]"><LogOut className="h-4 w-4" /></button>
          </div>
          <div className="px-2 pt-2 text-[9px] text-[#aaa094]">SSVM ERP · Platform access</div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between border-b border-[#e9e1d7] bg-white/95 px-4 backdrop-blur lg:ml-[258px] lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button onClick={() => setMobileOpen(true)} aria-label="Open navigation" className="rounded-lg p-2 text-[#68513a] hover:bg-[#f5efe7] lg:hidden"><Menu className="h-5 w-5" /></button>
          <div className="min-w-0">
            <div className="hidden text-[9px] font-bold uppercase tracking-[.15em] text-[#a09283] sm:block">SSVM ERP / Platform</div>
            <div className="truncate text-[13px] font-bold text-[#3c332b]">{pageTitle}</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden rounded-full border border-[#e9e1d7] bg-[#faf8f5] px-3 py-1.5 text-[10px] font-semibold text-[#75695d] sm:inline-flex">Platform administrator</span>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#76583b] text-[11px] font-bold text-white">{(user?.name || "S").charAt(0).toUpperCase()}</div>
        </div>
      </header>

      <main className="min-h-[calc(100vh-64px)] px-4 pb-10 pt-5 lg:ml-[258px] lg:px-8 lg:pt-7">
        <div className="mx-auto max-w-[1560px]">
          <SuperAdminBreadcrumbs />
          <div key={pathname} className="sa-page-enter">{children}</div>
        </div>
      </main>

      <AnimatePresence>
        {mobileOpen ? (
          <>
            <motion.button aria-label="Close navigation backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)} className="fixed inset-0 z-[60] bg-[#2b2118]/35 backdrop-blur-[2px] lg:hidden" />
            <motion.aside initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", damping: 28, stiffness: 260 }}
              className="fixed inset-y-0 left-0 z-[70] flex w-[280px] flex-col border-r border-[#e9e1d7] bg-white shadow-2xl lg:hidden">
              <div className="flex items-center justify-between">
                <Brand />
                <button onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="mr-4 rounded-lg p-2 text-[#75695d] hover:bg-[#f5efe7]"><X className="h-4 w-4" /></button>
              </div>
              <Navigation onNavigate={() => setMobileOpen(false)} />
              <div className="border-t border-[#eee8e0] p-4 text-[10px] text-[#8e8275]">{user?.email || "Platform account"}</div>
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
