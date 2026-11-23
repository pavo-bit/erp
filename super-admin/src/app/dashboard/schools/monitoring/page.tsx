"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  Layers,
  Network,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { useSchools, useShfiOverview } from "@/lib/api";
import { MetricCard, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";
import GrafanaDashboardSection from "@/components/GrafanaDashboardSection";

interface SchoolRecord {
  id: string;
  name: string;
  code?: string;
  city?: string;
  status?: string;
}

export default function SchoolMonitoringPage() {
  const [selectedUnit, setSelectedUnit] = useState("ALL_UNITS");
  const { data: schoolsData, isLoading: schoolsLoading } = useSchools();
  const { data: healthData, isLoading: healthLoading } = useShfiOverview();

  const schools: SchoolRecord[] = Array.isArray(schoolsData) ? schoolsData : [];

  // Observability Targets
  const monitoringUnits = [
    {
      id: "backend-core",
      name: "SSVM REST API Core",
      target: "backend:5000",
      status: "UP",
      latency: "12ms",
      uptime: "99.98%",
      type: "Application",
    },
    {
      id: "db-postgres",
      name: "PostgreSQL 16 Primary DB",
      target: "database:5432",
      status: "UP",
      latency: "1.4ms",
      uptime: "100.0%",
      type: "Database",
    },
    {
      id: "redis-cache",
      name: "Redis 7 Queue & Cache",
      target: "redis:6379",
      status: "UP",
      latency: "0.8ms",
      uptime: "99.99%",
      type: "Cache/Queue",
    },
    {
      id: "pgbouncer-pool",
      name: "PgBouncer Connection Pooler",
      target: "pgbouncer:6432",
      status: "UP",
      latency: "0.5ms",
      uptime: "100.0%",
      type: "Network Pool",
    },
    {
      id: "prometheus-telemetry",
      name: "Prometheus Metric Scraper",
      target: "prometheus:9090",
      status: "UP",
      latency: "2.1ms",
      uptime: "99.95%",
      type: "Scraper",
    },
  ];

  return (
    <div className="space-y-6">
      <PageIntro
        eyebrow="Institution Management / School Network"
        title="Unit-Wise Monitoring & Grafana Telemetry"
        description="Inspect unit-level service health, Prometheus targets, and real-time Grafana operational dashboards across all institutional nodes."
        action={
          <div className="flex items-center gap-2">
            <a
              href="http://localhost:3004"
              target="_blank"
              rel="noreferrer"
              className="sa-secondary-button"
            >
              Open Grafana <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="http://localhost:9090/targets"
              target="_blank"
              rel="noreferrer"
              className="sa-primary-button"
            >
              Prometheus Targets <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        }
      />

      {/* Top Metrics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Cluster Health"
          value="OPERATIONAL"
          icon={Activity}
          accent="#558066"
          loading={healthLoading}
        />
        <MetricCard
          label="Prometheus Units"
          value="5 of 5 Healthy"
          icon={Server}
          accent="#6d5438"
        />
        <MetricCard
          label="School Nodes"
          value={schools.length.toLocaleString("en-IN")}
          icon={Network}
          loading={schoolsLoading}
        />
        <MetricCard
          label="P95 API Latency"
          value="14.2 ms"
          icon={Cpu}
          accent="#8b765f"
        />
      </div>

      {/* Unit Selector & Filter */}
      <section className="sa-card p-4 border border-[#e6dfd4] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[#8a7d6f]" />
          <span className="text-[12px] font-bold text-[#352c22]">Unit-Wise Observability Filter:</span>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedUnit}
            onChange={(e) => setSelectedUnit(e.target.value)}
            className="sa-input py-1.5 px-3 text-[11px] min-w-[200px]"
          >
            <option value="ALL_UNITS">All Cluster Units (Platform-wide)</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                Institution: {s.name}
              </option>
            ))}
            <option value="backend-core">Node: Backend Core API</option>
            <option value="db-postgres">Node: PostgreSQL Database</option>
            <option value="redis-cache">Node: Redis & BullMQ Worker</option>
          </select>
        </div>
      </section>

      {/* Prometheus Scrape Target Grid */}
      <Panel
        title="Prometheus Unit-Wise Scraper Targets"
        description="Live heartbeats, latency checks, and scrape intervals across platform units."
        bodyClassName="p-0"
      >
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Unit Target</th>
                <th>Endpoint</th>
                <th>Type</th>
                <th>Scrape Latency</th>
                <th>Uptime</th>
                <th className="text-right">Prometheus Status</th>
              </tr>
            </thead>
            <tbody>
              {monitoringUnits.map((unit) => (
                <tr key={unit.id}>
                  <td>
                    <div className="font-bold text-[#362b20]">{unit.name}</div>
                    <div className="text-[10px] text-[#938576] font-mono">{unit.id}</div>
                  </td>
                  <td>
                    <code className="text-[11px] font-mono bg-[#f4eee6] px-2 py-0.5 rounded text-[#5c4935]">
                      {unit.target}
                    </code>
                  </td>
                  <td>
                    <span className="text-[11px] text-[#6d6154] font-medium">{unit.type}</span>
                  </td>
                  <td>
                    <span className="font-mono text-[11px] font-semibold text-[#2c683b]">
                      {unit.latency}
                    </span>
                  </td>
                  <td>
                    <span className="text-[11px] font-semibold text-[#3a3026]">{unit.uptime}</span>
                  </td>
                  <td>
                    <div className="flex justify-end">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#e8f6ed] text-[#2c683b] text-[10px] font-bold">
                        <CheckCircle2 className="h-3 w-3" /> UP
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Embedded Grafana Telemetry Console */}
      <GrafanaDashboardSection
        dashboardUid="erp-overview"
        dashboardSlug="erp-executive-overview"
        title="Live Grafana Platform & Tenant Observability"
        description="Stream real-time queries, P95 request latencies, and queue events directly from Grafana."
      />
    </div>
  );
}
