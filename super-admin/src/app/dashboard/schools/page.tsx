"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Building2, Clock3, GraduationCap, Search, SlidersHorizontal, Users } from "lucide-react";
import { useSchools } from "@/lib/api";
import { EmptyState, MetricCard, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

interface SchoolRecord {
  id: string; name: string; code?: string; email?: string; domain?: string; city?: string; state?: string;
  status?: string; isActive?: boolean;
  subscription?: { status?: string; planConfig?: { name?: string } } | null;
  _count?: { students?: number; teachers?: number };
}
export default function SchoolsPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const { data: schoolsData, error, isLoading } = useSchools();
  const allSchools: SchoolRecord[] = Array.isArray(schoolsData) ? schoolsData : [];
  const schools = useMemo(() => allSchools.filter((school) => {
    const query = searchTerm.trim().toLowerCase();
    const matchesSearch = !query || [school.name, school.code, school.email, school.city, school.domain].some((value) => value?.toLowerCase().includes(query));
    const status = (school.status || (school.isActive ? "ACTIVE" : "INACTIVE")).toUpperCase();
    return matchesSearch && (statusFilter === "ALL" || (statusFilter === "ACTIVE" ? status === "ACTIVE" : status !== "ACTIVE"));
  }), [allSchools, searchTerm, statusFilter]);
  const activeCount = allSchools.filter((school) => (school.status || (school.isActive ? "ACTIVE" : "INACTIVE")).toUpperCase() === "ACTIVE").length;
  const students = allSchools.reduce((sum, school) => sum + Number(school._count?.students || 0), 0);
  const teachers = allSchools.reduce((sum, school) => sum + Number(school._count?.teachers || 0), 0);

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Institution management" title="School Network" description="Browse school tenants, inspect their operational footprint and manage tenant-specific configuration." />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total schools" value={error ? "—" : allSchools.length.toLocaleString("en-IN")} icon={Building2} loading={isLoading} />
        <MetricCard label="Active schools" value={error ? "—" : activeCount.toLocaleString("en-IN")} icon={Building2} accent="#64816e" loading={isLoading} />
        <MetricCard label="Student records" value={error ? "—" : students.toLocaleString("en-IN")} icon={GraduationCap} accent="#9a7955" loading={isLoading} />
        <MetricCard label="Teacher records" value={error ? "—" : teachers.toLocaleString("en-IN")} icon={Users} accent="#8b765f" loading={isLoading} />
      </div>
      <Panel title="Tenant directory" description="Search and filter registered school environments." action={<span className="text-[10px] font-semibold text-[#95887a]">{error ? "Unavailable" : schools.length + " of " + allSchools.length + " schools"}</span>} bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-[#f0ebe5] p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a09283]" /><input className="sa-input pl-10" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Search by school, code, email or city" /></div>
          <div className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4 text-[#9a8d7e]" /><select className="sa-input min-w-[150px]" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="OTHER">Other statuses</option></select></div>
        </div>
        {error ? <div className="p-6 text-sm text-[#9a5146]">Unable to load school tenants. Check the platform API and retry.</div>
          : isLoading ? <div className="p-10 text-center text-xs text-[#928679]">Loading school directory…</div>
          : schools.length === 0 ? <EmptyState icon={Building2} title="No matching school tenants" description="Try a different search or status filter. Newly approved institutions appear here after provisioning." />
          : <div className="sa-table-wrap"><table className="sa-table">
            <thead><tr><th>Institution</th><th>Location</th><th>Population</th><th>Subscription</th><th>Status</th><th className="text-right">Management</th></tr></thead>
            <tbody>{schools.map((school) => (
              <tr key={school.id}>
                <td><div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f4eee6] text-[#806144]"><Building2 className="h-4 w-4" /></div><div><Link href={"/dashboard/schools/" + school.id} className="font-bold text-[#493a2c] no-underline hover:text-[#876443]">{school.name}</Link><div className="mt-0.5 text-[10px] text-[#9a8e81]">{school.code || school.email || "School tenant"}</div></div></div></td>
                <td>{[school.city, school.state].filter(Boolean).join(", ") || "—"}</td>
                <td><div className="font-semibold">{(school._count?.students ?? 0).toLocaleString("en-IN")} students</div><div className="mt-0.5 text-[10px] text-[#9a8e81]">{(school._count?.teachers ?? 0).toLocaleString("en-IN")} teachers</div></td>
                <td><div className="font-semibold">{school.subscription?.planConfig?.name || "Not assigned"}</div><div className="mt-0.5 text-[10px] text-[#9a8e81]">{school.subscription?.status || "—"}</div></td>
                <td><StatusPill status={school.status || (school.isActive ? "ACTIVE" : "INACTIVE")} /></td>
                <td><div className="flex flex-wrap justify-end gap-2"><Link className="sa-secondary-button" href={"/dashboard/schools/" + school.id}>Overview</Link><Link className="sa-secondary-button" href={"/dashboard/schools/" + school.id + "/modules"}>Modules</Link><Link className="sa-secondary-button" href={"/dashboard/schools/" + school.id + "/shifts"}><Clock3 className="h-3.5 w-3.5" /> Shifts</Link></div></td>
              </tr>
            ))}</tbody>
          </table></div>}
      </Panel>
    </div>
  );
}
