"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";

export function PageIntro({ eyebrow, title, description, action }: {
  eyebrow: string; title: string; description: string; action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="sa-eyebrow mb-2">{eyebrow}</div>
        <h1 className="text-[27px] font-bold tracking-[-.04em] text-[#302a24] sm:text-[31px]">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-6 text-[#82776b]">{description}</p>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function MetricCard({ label, value, helper, icon: Icon, accent = "#76583b", loading = false }: {
  label: string; value: string | number; helper?: string; icon: LucideIcon; accent?: string; loading?: boolean;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -2 }}
      transition={{ duration: .22 }} className="sa-card min-w-0 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#887c70]">{label}</div>
          <div className="mt-2 text-[27px] font-bold tracking-[-.04em] text-[#302a24]">
            {loading ? <span className="inline-block h-8 w-20 animate-pulse rounded-md bg-[#eee8df]" /> : value}
          </div>
          {helper ? <div className="mt-1 text-[10px] leading-4 text-[#998d80]">{helper}</div> : null}
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: accent + "16", color: accent }}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </div>
      </div>
    </motion.div>
  );
}

export function Panel({ title, description, action, children, className = "", bodyClassName = "" }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string;
}) {
  return (
    <section className={"sa-card min-w-0 overflow-hidden " + className}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f0ebe5] px-5 py-4">
        <div><h2 className="text-[13px] font-bold text-[#3a3129]">{title}</h2>
          {description ? <p className="mt-1 text-[11px] text-[#928679]">{description}</p> : null}</div>
        {action}
      </div>
      <div className={bodyClassName || "p-5"}>{children}</div>
    </section>
  );
}

export function StatusPill({ status }: { status?: string | null }) {
  const value = (status || "UNKNOWN").toUpperCase();
  const good = ["ACTIVE", "APPROVED", "HEALTHY", "ENABLED", "PUBLISHED", "SUCCESS", "PAID", "RECORDED"].includes(value);
  const warning = ["PENDING", "TRIAL", "DEGRADED", "UNDER_REVIEW", "INVESTIGATING", "HIGH", "ATTENTION_REQUIRED", "LOADING"].includes(value);
  const danger = ["SUSPENDED", "REJECTED", "FAILED", "CRITICAL", "UNHEALTHY", "CANCELLED", "EXPIRED", "DISABLED", "BLOCKED"].includes(value);
  const tone = good ? "sa-status--good" : warning ? "sa-status--warning" : danger ? "sa-status--danger" : "sa-status--neutral";
  return <span className={"sa-status " + tone}><span className="sa-status-dot" />{value.replace(/_/g, " ")}</span>;
}

export function HorizontalBarList({ items, emptyMessage = "No records available.", valueSuffix = "", accent = "#806144" }: {
  items: Array<{ label: string; value: number }>; emptyMessage?: string; valueSuffix?: string; accent?: string;
}) {
  const maxValue = Math.max(1, ...items.map((item) => item.value));
  if (items.length === 0) return <div className="py-8 text-center text-xs text-[#9a8e81]">{emptyMessage}</div>;
  return (
    <div className="space-y-4">
      {items.map((item, index) => {
        const width = Math.max(item.value > 0 ? 2 : 0, (item.value / maxValue) * 100);
        return (
          <div key={item.label}>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <span className="truncate text-[11px] font-semibold text-[#5b5044]">{item.label}</span>
              <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#6f5a43]">{item.value.toLocaleString("en-IN")}{valueSuffix}</span>
            </div>
            <div className="h-[7px] overflow-hidden rounded-full bg-[#f0ebe4]">
              <motion.div initial={{ width: 0 }} animate={{ width: String(width) + "%" }}
                transition={{ duration: .65, delay: index * .04, ease: "easeOut" }}
                className="h-full rounded-full" style={{ background: accent }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon }: { title: string; description: string; icon: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#f5efe7] text-[#806144]"><Icon className="h-5 w-5" /></div>
      <h3 className="text-[13px] font-bold text-[#40372f]">{title}</h3>
      <p className="mt-1 max-w-sm text-[11px] leading-5 text-[#95897d]">{description}</p>
    </div>
  );
}

export function InlineLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#795b3c] no-underline hover:text-[#4f3927]">{children}<ArrowUpRight className="h-3 w-3" /></a>;
}
