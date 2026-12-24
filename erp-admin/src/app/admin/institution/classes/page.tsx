"use client";

import React, { useState, useMemo } from "react";
import useSWR from "swr";
import { PageHeader, StatCard, StatusBadge } from "@/components/DashboardLayout";
import { apiCall } from "@/lib/api-hooks";
import { toast } from "@/lib/toast";
import { Plus, Edit2, Archive, Users, Loader2, X } from "lucide-react";

interface SessionOption {
  id: string;
  name: string;
  isCurrent: boolean;
}

interface ShiftOption {
  id: string;
  name: string;
  type: string;
  startTime: string;
  endTime: string;
  sessionId: string | null;
}

interface SectionItem {
  id: string;
  name: string;
  capacity: number | null;
  isActive: boolean;
  shiftId: string | null;
  shift?: ShiftOption | null;
  _count?: { students: number; studentEnrollments: number };
}

interface ClassItem {
  id: string;
  name: string;
  sortOrder: number;
  sessionId: string;
  isActive: boolean;
  session?: { id: string; name: string; isCurrent: boolean };
  sections: SectionItem[];
  _count?: { exams: number; assignments: number; studentEnrollments: number };
}

interface SectionStudent {
  id: string;
  admissionNo: string;
  rollNo: string | null;
  name: string;
  gender: string | null;
}

const fetcher = async <T,>(url: string): Promise<T[]> => {
  const data = await apiCall(url, "GET");
  return Array.isArray(data) ? (data as T[]) : [];
};

export default function ClassesSectionsPage() {
  const { data: sessions = [] } = useSWR<SessionOption[]>("/api/v1/academic/sessions", fetcher);
  const { data: shifts = [] } = useSWR<ShiftOption[]>("/api/v1/academic/shifts", fetcher);

  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [selectedShiftId, setSelectedShiftId] = useState<string>("");
  const [includeInactive, setIncludeInactive] = useState<boolean>(false);

  const effectiveSessionId = useMemo(() => {
    if (selectedSessionId) return selectedSessionId;
    return sessions.find((s) => s.isCurrent)?.id || sessions[0]?.id || "";
  }, [selectedSessionId, sessions]);

  const classesUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (effectiveSessionId) params.set("sessionId", effectiveSessionId);
    if (selectedShiftId) params.set("shiftId", selectedShiftId);
    if (includeInactive) params.set("includeInactive", "true");
    return `/api/v1/academic/classes?${params.toString()}`;
  }, [effectiveSessionId, selectedShiftId, includeInactive]);

  const { data: classes = [], error, isLoading, mutate } = useSWR<ClassItem[]>(classesUrl, fetcher);

  // Class Modal State
  const [classModal, setClassModal] = useState<{ mode: "create" | "edit"; item?: ClassItem } | null>(null);
  const [className, setClassName] = useState("");
  const [classSortOrder, setClassSortOrder] = useState("0");

  // Section Modal State
  const [sectionModal, setSectionModal] = useState<{ mode: "create" | "edit"; classId: string; className: string; item?: SectionItem } | null>(null);
  const [sectionName, setSectionName] = useState("");
  const [sectionCapacity, setSectionCapacity] = useState("");
  const [sectionShiftId, setSectionShiftId] = useState("");

  // Enrolled Students Drawer State
  const [viewingSection, setViewingSection] = useState<{ className: string; section: SectionItem; students: SectionStudent[]; loading: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const openCreateClass = () => {
    setClassName("");
    setClassSortOrder(String(classes.length + 1));
    setClassModal({ mode: "create" });
  };

  const openEditClass = (item: ClassItem) => {
    setClassName(item.name);
    setClassSortOrder(String(item.sortOrder));
    setClassModal({ mode: "edit", item });
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) {
      toast("Class name is required");
      return;
    }
    setSaving(true);
    try {
      if (classModal?.mode === "create") {
        if (!effectiveSessionId) {
          toast("Select or create an academic session first");
          return;
        }
        await apiCall("/api/v1/academic/classes", "POST", {
          sessionId: effectiveSessionId,
          name: className.trim(),
          sortOrder: Number(classSortOrder) || 0,
        });
        toast("Class created");
      } else if (classModal?.mode === "edit" && classModal.item) {
        await apiCall(`/api/v1/academic/classes/${classModal.item.id}`, "PATCH", {
          name: className.trim(),
          sortOrder: Number(classSortOrder) || 0,
        });
        toast("Class updated");
      }
      setClassModal(null);
      await mutate();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to save class");
    } finally {
      setSaving(false);
    }
  };

  const toggleClassActive = async (item: ClassItem) => {
    try {
      await apiCall(`/api/v1/academic/classes/${item.id}`, "PATCH", { isActive: !item.isActive });
      toast(item.isActive ? `${item.name} archived` : `${item.name} reactivated`);
      await mutate();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to update class status");
    }
  };

  const openCreateSection = (cls: ClassItem) => {
    setSectionName("");
    setSectionCapacity("40");
    setSectionShiftId("");
    setSectionModal({ mode: "create", classId: cls.id, className: cls.name });
  };

  const openEditSection = (cls: ClassItem, sec: SectionItem) => {
    setSectionName(sec.name);
    setSectionCapacity(sec.capacity !== null ? String(sec.capacity) : "");
    setSectionShiftId(sec.shiftId || "");
    setSectionModal({ mode: "edit", classId: cls.id, className: cls.name, item: sec });
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionName.trim() || !sectionModal) {
      toast("Section name is required");
      return;
    }
    setSaving(true);
    try {
      const cap = sectionCapacity.trim() ? Number(sectionCapacity) : null;
      if (sectionModal.mode === "create") {
        await apiCall("/api/v1/academic/sections", "POST", {
          classId: sectionModal.classId,
          name: sectionName.trim(),
          capacity: cap,
          shiftId: sectionShiftId || null,
        });
        toast("Section created");
      } else if (sectionModal.item) {
        await apiCall(`/api/v1/academic/sections/${sectionModal.item.id}`, "PATCH", {
          name: sectionName.trim(),
          capacity: cap,
          shiftId: sectionShiftId || null,
        });
        toast("Section updated");
      }
      setSectionModal(null);
      await mutate();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to save section");
    } finally {
      setSaving(false);
    }
  };

  const openSectionStudents = async (cls: ClassItem, sec: SectionItem) => {
    setViewingSection({ className: cls.name, section: sec, students: [], loading: true });
    try {
      const res = (await apiCall(`/api/v1/academic/sections/${sec.id}/students`, "GET")) as {
        students: SectionStudent[];
      };
      setViewingSection({
        className: cls.name,
        section: sec,
        students: res?.students ?? [],
        loading: false,
      });
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to load enrolled students");
      setViewingSection(null);
    }
  };

  const totalSections = classes.reduce((acc, c) => acc + c.sections.length, 0);
  const totalCapacity = classes.reduce(
    (acc, c) => acc + c.sections.reduce((a, s) => a + (s.capacity ?? 0), 0),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Classes, Sections & Shifts"
          subtitle="Manage academic standards, section capacities, shift assignments, and enrolled students."
        />
        <button
          type="button"
          onClick={openCreateClass}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-semibold shadow-sm transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Class</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 text-xs">
        <div className="flex items-center gap-2">
          <label htmlFor="filter-session" className="font-semibold text-text-secondary">
            Session:
          </label>
          <select
            id="filter-session"
            value={effectiveSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.isCurrent ? "(Current)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="filter-shift" className="font-semibold text-text-secondary">
            Shift:
          </label>
          <select
            id="filter-shift"
            value={selectedShiftId}
            onChange={(e) => setSelectedShiftId(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
          >
            <option value="">All Shifts</option>
            {shifts.map((sh) => (
              <option key={sh.id} value={sh.id}>
                {sh.name} ({sh.startTime}–{sh.endTime})
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-1.5 ml-auto cursor-pointer text-text-secondary">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="rounded border-border"
          />
          <span>Show archived</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Classes" value={String(classes.length)} change="Filtered standards" trend="neutral" icon="🏷️" color="#3B82F6" />
        <StatCard title="Sections" value={String(totalSections)} change="Classrooms" trend="neutral" icon="📐" color="#10B981" />
        <StatCard title="Total Capacity" value={String(totalCapacity)} change="Configured seats" trend="up" icon="🪑" color="#F59E0B" />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          Failed to load classes: {error instanceof Error ? error.message : "Unknown error"}
        </div>
      )}

      <div className="border border-border rounded-xl overflow-hidden bg-card">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-text-secondary flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading classes and sections...
          </div>
        ) : classes.length === 0 ? (
          <div className="p-8 text-center text-xs text-text-secondary">
            No classes found for the selected session and filters.
          </div>
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface border-b border-border text-text-secondary uppercase tracking-wider text-[11px] font-bold">
                <th className="p-3">Class</th>
                <th className="p-3">Sections, Shifts & Capacity</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {classes.map((cls) => (
                <tr key={cls.id} className="hover:bg-surface/50 transition align-top">
                  <td className="p-3">
                    <div className="font-bold text-text-primary text-sm">{cls.name}</div>
                    <div className="text-[11px] text-text-secondary">Order: {cls.sortOrder}</div>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-2">
                      {cls.sections.map((sec) => (
                        <div
                          key={sec.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5"
                        >
                          <span className="font-semibold text-text-primary">Sec {sec.name}</span>
                          {sec.shift && (
                            <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600">
                              {sec.shift.name}
                            </span>
                          )}
                          <span className="text-[11px] text-text-secondary">
                            {sec._count?.students ?? 0}/{sec.capacity ?? "∞"}
                          </span>
                          <button
                            type="button"
                            onClick={() => openSectionStudents(cls, sec)}
                            title="View enrolled students"
                            className="text-primary hover:underline font-medium"
                          >
                            <Users className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditSection(cls, sec)}
                            title="Edit section"
                            className="text-text-secondary hover:text-text-primary"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => openCreateSection(cls)}
                        className="inline-flex items-center gap-1 rounded-lg border border-dashed border-border px-2.5 py-1.5 text-[11px] font-semibold text-primary hover:bg-surface"
                      >
                        <Plus className="w-3 h-3" />
                        Add Section
                      </button>
                    </div>
                  </td>
                  <td className="p-3">
                    <StatusBadge
                      status={cls.isActive ? "ACTIVE" : "ARCHIVED"}
                      color={cls.isActive ? "#10B981" : "#6B7280"}
                    />
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditClass(cls)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border hover:bg-surface text-text-primary font-semibold"
                      >
                        <Edit2 className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleClassActive(cls)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border hover:bg-surface text-text-secondary font-semibold"
                      >
                        <Archive className="w-3 h-3" />
                        {cls.isActive ? "Archive" : "Restore"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {classModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-card border border-border p-6 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-text-primary">
              {classModal.mode === "create" ? "Create Class" : "Edit Class"}
            </h2>
            <form onSubmit={handleSaveClass} className="space-y-3 text-xs">
              <div>
                <label htmlFor="class-name" className="block font-semibold text-text-secondary mb-1">
                  Class Name
                </label>
                <input
                  id="class-name"
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="e.g. Class 10"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                  required
                />
              </div>
              <div>
                <label htmlFor="class-order" className="block font-semibold text-text-secondary mb-1">
                  Sort Order
                </label>
                <input
                  id="class-order"
                  type="number"
                  value={classSortOrder}
                  onChange={(e) => setClassSortOrder(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setClassModal(null)} className="px-3 py-1.5 rounded-lg border border-border">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-lg bg-primary text-white font-semibold">
                  {saving ? "Saving..." : "Save Class"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {sectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-card border border-border p-6 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-text-primary">
              {sectionModal.mode === "create" ? `Add Section to ${sectionModal.className}` : `Edit Section (${sectionModal.className})`}
            </h2>
            <form onSubmit={handleSaveSection} className="space-y-3 text-xs">
              <div>
                <label htmlFor="sec-name" className="block font-semibold text-text-secondary mb-1">
                  Section Name
                </label>
                <input
                  id="sec-name"
                  type="text"
                  value={sectionName}
                  onChange={(e) => setSectionName(e.target.value)}
                  placeholder="e.g. A"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                  required
                />
              </div>
              <div>
                <label htmlFor="sec-cap" className="block font-semibold text-text-secondary mb-1">
                  Capacity
                </label>
                <input
                  id="sec-cap"
                  type="number"
                  min={1}
                  value={sectionCapacity}
                  onChange={(e) => setSectionCapacity(e.target.value)}
                  placeholder="40"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="sec-shift" className="block font-semibold text-text-secondary mb-1">
                  Assigned Shift
                </label>
                <select
                  id="sec-shift"
                  value={sectionShiftId}
                  onChange={(e) => setSectionShiftId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                >
                  <option value="">No specific shift</option>
                  {shifts.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.name} ({sh.startTime}–{sh.endTime})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setSectionModal(null)} className="px-3 py-1.5 rounded-lg border border-border">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-lg bg-primary text-white font-semibold">
                  {saving ? "Saving..." : "Save Section"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewingSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-card border border-border p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-text-primary">
                Enrolled Students — {viewingSection.className} / Section {viewingSection.section.name}
              </h2>
              <button type="button" onClick={() => setViewingSection(null)} className="text-text-secondary hover:text-text-primary">
                <X className="w-4 h-4" />
              </button>
            </div>
            {viewingSection.loading ? (
              <div className="py-6 text-center text-xs text-text-secondary">Loading students...</div>
            ) : viewingSection.students.length === 0 ? (
              <div className="py-6 text-center text-xs text-text-secondary">No active students enrolled in this section.</div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-border text-xs">
                {viewingSection.students.map((st) => (
                  <div key={st.id} className="py-2 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-text-primary">{st.name}</div>
                      <div className="text-[11px] text-text-secondary">Adm: {st.admissionNo}</div>
                    </div>
                    <div className="font-mono text-text-secondary">Roll: {st.rollNo ?? "—"}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
