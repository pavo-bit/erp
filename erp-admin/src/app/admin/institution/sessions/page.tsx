"use client";

import React, { useState } from "react";
import useSWR from "swr";
import { PageHeader, StatCard, StatusBadge } from "@/components/DashboardLayout";
import { apiCall } from "@/lib/api-hooks";
import { toast } from "@/lib/toast";
import { Plus, CheckCircle2, Edit2, Archive, Loader2 } from "lucide-react";

interface SessionItem {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: string;
  closedAt?: string | null;
  _count?: { classes: number; studentEnrollments?: number };
}

const fetchSessions = async (url: string): Promise<SessionItem[]> => {
  const data = await apiCall(url, "GET");
  return Array.isArray(data) ? data : [];
};

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 10);
}

export default function AcademicSessionsPage() {
  const { data: sessions = [], error, isLoading, mutate } = useSWR("/api/v1/academic/sessions", fetchSessions);

  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isCurrent, setIsCurrent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const currentSession = sessions.find((s) => s.isCurrent);

  const openCreate = () => {
    setModalMode("create");
    setEditingId(null);
    setName("");
    setStartDate("");
    setEndDate("");
    setIsCurrent(sessions.length === 0);
  };

  const openEdit = (session: SessionItem) => {
    setModalMode("edit");
    setEditingId(session.id);
    setName(session.name);
    setStartDate(formatDate(session.startDate));
    setEndDate(formatDate(session.endDate));
    setIsCurrent(session.isCurrent);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !startDate || !endDate) {
      toast("Session name, start date, and end date are required");
      return;
    }
    setSubmitting(true);
    try {
      if (modalMode === "create") {
        await apiCall("/api/v1/academic/sessions", "POST", {
          name: name.trim(),
          startDate,
          endDate,
          isCurrent,
        });
        toast("Academic session created");
      } else if (modalMode === "edit" && editingId) {
        await apiCall(`/api/v1/academic/sessions/${editingId}`, "PATCH", {
          name: name.trim(),
          startDate,
          endDate,
        });
        toast("Academic session updated");
      }
      setModalMode(null);
      await mutate();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to save academic session");
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivate = async (session: SessionItem) => {
    setBusyId(session.id);
    try {
      await apiCall(`/api/v1/academic/sessions/${session.id}/activate`, "POST");
      toast(`${session.name} is now the active academic session`);
      await mutate();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to activate session");
    } finally {
      setBusyId(null);
    }
  };

  const handleClose = async (session: SessionItem) => {
    setBusyId(session.id);
    try {
      await apiCall(`/api/v1/academic/sessions/${session.id}/close`, "POST");
      toast(`${session.name} closed`);
      await mutate();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to close session");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <PageHeader
          title="Academic Sessions & Term Calendar"
          subtitle="Manage institutional academic years, term dates, and atomic active session transitions."
        />
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-semibold shadow-sm transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Academic Session</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Current Session"
          value={currentSession ? currentSession.name : "None Active"}
          change={currentSession ? currentSession.status : "Set active session"}
          trend={currentSession ? "up" : "neutral"}
          icon="📅"
          color="#10B981"
        />
        <StatCard
          title="Session Start"
          value={currentSession ? formatDate(currentSession.startDate) : "—"}
          change="Academic start"
          trend="neutral"
          icon="🏁"
          color="#3B82F6"
        />
        <StatCard
          title="Session End"
          value={currentSession ? formatDate(currentSession.endDate) : "—"}
          change={`${sessions.length} total session(s)`}
          trend="neutral"
          icon="🎯"
          color="#F59E0B"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          Failed to load academic sessions: {error instanceof Error ? error.message : "Unknown error"}
        </div>
      )}

      <div className="border border-border rounded-xl overflow-hidden bg-card">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-text-secondary flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading academic sessions...
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-8 text-center text-xs text-text-secondary">
            No academic sessions configured yet. Create your first academic session to get started.
          </div>
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface border-b border-border text-text-secondary uppercase tracking-wider text-[11px] font-bold">
                <th className="p-3">Session Name</th>
                <th className="p-3">Start Date</th>
                <th className="p-3">End Date</th>
                <th className="p-3">Classes / Enrollments</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sessions.map((s) => {
                const isClosed = s.status === "CLOSED" || s.status === "ARCHIVED";
                return (
                  <tr key={s.id} className="hover:bg-surface/50 transition">
                    <td className="p-3 font-bold text-text-primary text-sm">{s.name}</td>
                    <td className="p-3 text-text-secondary font-mono">{formatDate(s.startDate)}</td>
                    <td className="p-3 text-text-secondary font-mono">{formatDate(s.endDate)}</td>
                    <td className="p-3 text-text-secondary">
                      {s._count?.classes ?? 0} classes · {s._count?.studentEnrollments ?? 0} enrollments
                    </td>
                    <td className="p-3">
                      <StatusBadge
                        status={s.isCurrent ? "ACTIVE CURRENT" : s.status || "PLANNED"}
                        color={s.isCurrent ? "#10B981" : isClosed ? "#6B7280" : "#3B82F6"}
                      />
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {!isClosed && (
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border hover:bg-surface text-text-primary font-semibold transition"
                          >
                            <Edit2 className="w-3 h-3" />
                            Edit
                          </button>
                        )}
                        {!s.isCurrent && !isClosed && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleActivate(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Make Active
                          </button>
                        )}
                        {!s.isCurrent && !isClosed && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleClose(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border hover:bg-surface text-text-secondary font-semibold transition disabled:opacity-50"
                          >
                            <Archive className="w-3 h-3" />
                            Close
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-card border border-border p-6 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-text-primary">
              {modalMode === "create" ? "New Academic Session" : "Edit Academic Session"}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label htmlFor="session-name" className="block font-semibold text-text-secondary mb-1">
                  Session Name
                </label>
                <input
                  id="session-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. 2027-2028"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="session-start" className="block font-semibold text-text-secondary mb-1">
                    Start Date
                  </label>
                  <input
                    id="session-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="session-end" className="block font-semibold text-text-secondary mb-1">
                    End Date
                  </label>
                  <input
                    id="session-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary"
                    required
                  />
                </div>
              </div>
              {modalMode === "create" && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCurrent}
                    onChange={(e) => setIsCurrent(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span className="text-text-primary font-medium">Set as active current session immediately</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-3 py-1.5 rounded-lg border border-border text-text-secondary font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 rounded-lg bg-primary text-white font-semibold disabled:opacity-50"
                >
                  {submitting ? "Saving..." : modalMode === "create" ? "Create Session" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
