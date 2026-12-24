"use client";

import React, { useState, useMemo } from "react";
import useSWR from "swr";
import { PageHeader, StatCard, StatusBadge } from "@/components/DashboardLayout";
import { apiCall } from "@/lib/api-hooks";
import { toast } from "@/lib/toast";
import { ArrowRight, CheckCircle2, AlertTriangle, History, Loader2 } from "lucide-react";

type Outcome = "PROMOTED" | "RETAINED" | "GRADUATED" | "TRANSFERRED" | "WITHDRAWN";

interface SessionOption {
  id: string;
  name: string;
  isCurrent: boolean;
}

interface ShiftOption {
  id: string;
  name: string;
  sessionId: string | null;
}

interface ClassOption {
  id: string;
  name: string;
  sessionId: string;
  sections: Array<{ id: string; name: string; shiftId: string | null }>;
}

interface PreviewItem {
  studentId: string;
  admissionNo: string;
  studentName: string;
  previousRollNo: string | null;
  proposedRollNo: string | null;
  overallPercentage: number;
  overallGpa: number;
  hasPublishedResults: boolean;
  attendanceStatus: string;
  eligible: boolean;
  recommendedOutcome: Outcome;
  selectedOutcome: Outcome;
  validationErrors: string[];
}

interface PromotionBatchItem {
  id: string;
  createdAt: string;
  totalRequested: number;
  promotedCount: number;
  retainedCount: number;
  graduatedCount: number;
  transferredCount: number;
  withdrawnCount: number;
  forceOverride: boolean;
  overrideReason: string | null;
  remarks: string | null;
}

const fetcher = async <T,>(url: string): Promise<T[]> => {
  const data = await apiCall(url, "GET");
  return Array.isArray(data) ? (data as T[]) : [];
};

export default function AcademicPromotionPage() {
  const { data: sessions = [] } = useSWR<SessionOption[]>("/api/v1/academic/sessions", fetcher);
  const { data: shifts = [] } = useSWR<ShiftOption[]>("/api/v1/academic/shifts", fetcher);
  const { data: batches = [], mutate: mutateBatches } = useSWR<PromotionBatchItem[]>(
    "/api/v1/academic/promote/batches",
    fetcher
  );

  const [sourceSessionId, setSourceSessionId] = useState("");
  const [sourceClassId, setSourceClassId] = useState("");
  const [sourceSectionId, setSourceSectionId] = useState("");
  const [sourceShiftId, setSourceShiftId] = useState("");

  const [targetSessionId, setTargetSessionId] = useState("");
  const [targetClassId, setTargetClassId] = useState("");
  const [targetSectionId, setTargetSectionId] = useState("");
  const [targetShiftId, setTargetShiftId] = useState("");

  const effectiveSourceSessionId = useMemo(
    () => sourceSessionId || sessions.find((s) => s.isCurrent)?.id || sessions[0]?.id || "",
    [sourceSessionId, sessions]
  );

  const { data: sourceClasses = [] } = useSWR<ClassOption[]>(
    effectiveSourceSessionId ? `/api/v1/academic/classes?sessionId=${effectiveSourceSessionId}` : null,
    fetcher
  );
  const { data: targetClasses = [] } = useSWR<ClassOption[]>(
    targetSessionId ? `/api/v1/academic/classes?sessionId=${targetSessionId}` : null,
    fetcher
  );

  const sourceSections = useMemo(
    () => sourceClasses.find((c) => c.id === sourceClassId)?.sections || [],
    [sourceClasses, sourceClassId]
  );
  const targetSections = useMemo(
    () => targetClasses.find((c) => c.id === targetClassId)?.sections || [],
    [targetClasses, targetClassId]
  );

  const [previewItems, setPreviewItems] = useState<PreviewItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [rollNos, setRollNos] = useState<Record<string, string>>({});
  const [forceOverride, setForceOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [lastBatchResult, setLastBatchResult] = useState<PromotionBatchItem | null>(null);

  const handlePreview = async () => {
    if (!effectiveSourceSessionId || !sourceClassId) {
      toast("Select source academic session and class first");
      return;
    }
    setLoadingPreview(true);
    setLastBatchResult(null);
    try {
      const data = (await apiCall("/api/v1/academic/promote/preview", "POST", {
        sourceSessionId: effectiveSourceSessionId,
        sourceClassId,
        sourceSectionId: sourceSectionId || undefined,
        sourceShiftId: sourceShiftId || undefined,
        targetSessionId: targetSessionId || undefined,
        targetClassId: targetClassId || undefined,
        targetSectionId: targetSectionId || undefined,
        targetShiftId: targetShiftId || undefined,
      })) as { items: PreviewItem[] };

      const items = data?.items || [];
      setPreviewItems(items);
      setSelectedIds(new Set(items.map((i) => i.studentId)));
      const nextOutcomes: Record<string, Outcome> = {};
      const nextRolls: Record<string, string> = {};
      for (const item of items) {
        nextOutcomes[item.studentId] = item.selectedOutcome;
        nextRolls[item.studentId] = item.proposedRollNo || "";
      }
      setOutcomes(nextOutcomes);
      setRollNos(nextRolls);
      if (items.length === 0) {
        toast("No active StudentEnrollment records found for the selected source scope.");
      }
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to generate promotion preview");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleExecute = async () => {
    const chosen = previewItems.filter((i) => selectedIds.has(i.studentId));
    if (chosen.length === 0) {
      toast("Select at least one student to process");
      return;
    }
    if (forceOverride && overrideReason.trim().length < 5) {
      toast("Provide an override reason (minimum 5 characters) for forced promotion");
      return;
    }
    setExecuting(true);
    try {
      const idempotencyKey = `promo-${effectiveSourceSessionId}-${sourceClassId}-${Date.now()}`;
      const batch = (await apiCall("/api/v1/academic/promote/execute", "POST", {
        sourceSessionId: effectiveSourceSessionId,
        sourceClassId,
        sourceSectionId: sourceSectionId || undefined,
        sourceShiftId: sourceShiftId || undefined,
        targetSessionId: targetSessionId || undefined,
        targetClassId: targetClassId || undefined,
        targetSectionId: targetSectionId || undefined,
        targetShiftId: targetShiftId || undefined,
        force: forceOverride,
        overrideReason: forceOverride ? overrideReason.trim() : undefined,
        remarks: remarks.trim() || undefined,
        idempotencyKey,
        items: chosen.map((item) => ({
          studentId: item.studentId,
          outcome: outcomes[item.studentId] || item.selectedOutcome,
          proposedRollNo: rollNos[item.studentId] || undefined,
        })),
      })) as PromotionBatchItem;

      setLastBatchResult(batch);
      toast(
        `Promotion batch completed: ${batch.promotedCount} promoted, ${batch.retainedCount} retained, ${batch.graduatedCount} graduated.`
      );
      await mutateBatches();
      setPreviewItems([]);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Promotion batch failed");
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academic-Year Student Promotion"
        subtitle="Preview, validate, and atomically transition StudentEnrollment records across academic sessions. Attendance is informational only."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-text-primary">1. Source Academic Placement</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="src-session" className="block font-semibold text-text-secondary mb-1">
                Source Session
              </label>
              <select
                id="src-session"
                value={effectiveSourceSessionId}
                onChange={(e) => {
                  setSourceSessionId(e.target.value);
                  setSourceClassId("");
                  setSourceSectionId("");
                }}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">Select session</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.isCurrent ? "(Current)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="src-class" className="block font-semibold text-text-secondary mb-1">
                Source Class
              </label>
              <select
                id="src-class"
                value={sourceClassId}
                onChange={(e) => {
                  setSourceClassId(e.target.value);
                  setSourceSectionId("");
                }}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">Select class</option>
                {sourceClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="src-section" className="block font-semibold text-text-secondary mb-1">
                Source Section (Optional)
              </label>
              <select
                id="src-section"
                value={sourceSectionId}
                onChange={(e) => setSourceSectionId(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">All sections</option>
                {sourceSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    Section {sec.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="src-shift" className="block font-semibold text-text-secondary mb-1">
                Source Shift (Optional)
              </label>
              <select
                id="src-shift"
                value={sourceShiftId}
                onChange={(e) => setSourceShiftId(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">All shifts</option>
                {shifts.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-text-primary">2. Target Academic Placement</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tgt-session" className="block font-semibold text-text-secondary mb-1">
                Target Session
              </label>
              <select
                id="tgt-session"
                value={targetSessionId}
                onChange={(e) => {
                  setTargetSessionId(e.target.value);
                  setTargetClassId("");
                  setTargetSectionId("");
                }}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">Select target session (optional for graduation)</option>
                {sessions
                  .filter((s) => s.id !== effectiveSourceSessionId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="tgt-class" className="block font-semibold text-text-secondary mb-1">
                Target Class
              </label>
              <select
                id="tgt-class"
                value={targetClassId}
                onChange={(e) => {
                  setTargetClassId(e.target.value);
                  setTargetSectionId("");
                }}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">Select target class</option>
                {targetClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tgt-section" className="block font-semibold text-text-secondary mb-1">
                Target Section
              </label>
              <select
                id="tgt-section"
                value={targetSectionId}
                onChange={(e) => setTargetSectionId(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">Select target section</option>
                {targetSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    Section {sec.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tgt-shift" className="block font-semibold text-text-secondary mb-1">
                Target Shift
              </label>
              <select
                id="tgt-shift"
                value={targetShiftId}
                onChange={(e) => setTargetShiftId(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2"
              >
                <option value="">Select shift (optional)</option>
                {shifts.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={handlePreview}
              disabled={loadingPreview || !sourceClassId}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white font-semibold disabled:opacity-50"
            >
              {loadingPreview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
              <span>Preview Promotion Batch</span>
            </button>
          </div>
        </div>
      </div>

      {lastBatchResult && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Batch {lastBatchResult.id} committed: {lastBatchResult.promotedCount} promoted, {lastBatchResult.retainedCount} retained, {lastBatchResult.graduatedCount} graduated.
          </span>
        </div>
      )}

      {previewItems.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-hidden space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-text-primary">
              3. Batch Preview ({previewItems.length} students)
            </h2>
            <span className="text-[11px] text-text-secondary">
              Attendance is shown for context only and never blocks promotion.
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface border-b border-border text-text-secondary text-[11px] uppercase">
                  <th className="p-2.5">Select</th>
                  <th className="p-2.5">Student / Adm No</th>
                  <th className="p-2.5">Published Result</th>
                  <th className="p-2.5">Attendance (Info)</th>
                  <th className="p-2.5">Outcome</th>
                  <th className="p-2.5">New Roll No</th>
                  <th className="p-2.5">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {previewItems.map((item) => (
                  <tr key={item.studentId}>
                    <td className="p-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.studentId)}
                        onChange={(e) => {
                          const next = new Set(selectedIds);
                          if (e.target.checked) next.add(item.studentId);
                          else next.delete(item.studentId);
                          setSelectedIds(next);
                        }}
                      />
                    </td>
                    <td className="p-2.5">
                      <div className="font-semibold text-text-primary">{item.studentName}</div>
                      <div className="text-[11px] text-text-secondary">
                        {item.admissionNo} · Prev Roll: {item.previousRollNo || "—"}
                      </div>
                    </td>
                    <td className="p-2.5">
                      {item.hasPublishedResults ? (
                        <span>
                          {item.overallPercentage}% (GPA {item.overallGpa})
                        </span>
                      ) : (
                        <span className="text-amber-600 font-medium">No published results</span>
                      )}
                    </td>
                    <td className="p-2.5 text-text-secondary">{item.attendanceStatus}</td>
                    <td className="p-2.5">
                      <select
                        value={outcomes[item.studentId] || item.selectedOutcome}
                        onChange={(e) =>
                          setOutcomes((prev) => ({ ...prev, [item.studentId]: e.target.value as Outcome }))
                        }
                        className="rounded border border-border bg-surface px-2 py-1"
                      >
                        <option value="PROMOTED">PROMOTED</option>
                        <option value="RETAINED">RETAINED</option>
                        <option value="GRADUATED">GRADUATED</option>
                        <option value="TRANSFERRED">TRANSFERRED</option>
                        <option value="WITHDRAWN">WITHDRAWN</option>
                      </select>
                    </td>
                    <td className="p-2.5">
                      <input
                        type="text"
                        value={rollNos[item.studentId] ?? ""}
                        onChange={(e) =>
                          setRollNos((prev) => ({ ...prev, [item.studentId]: e.target.value }))
                        }
                        className="w-20 rounded border border-border bg-surface px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="p-2.5">
                      {item.validationErrors.length > 0 ? (
                        <span className="inline-flex items-center gap-1 text-red-600">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {item.validationErrors.join("; ")}
                        </span>
                      ) : (
                        <StatusBadge
                          status={item.eligible ? "ELIGIBLE" : "REVIEW"}
                          color={item.eligible ? "#10B981" : "#F59E0B"}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-border pt-4 flex flex-col gap-3 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={forceOverride}
                onChange={(e) => setForceOverride(e.target.checked)}
              />
              <span className="font-semibold text-text-primary">
                Allow authorized policy override for ineligible students
              </span>
            </label>
            {forceOverride && (
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Mandatory exception override reason (min 5 characters)"
                className="rounded-lg border border-amber-300 bg-amber-50/40 px-3 py-2"
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Batch remarks (optional)"
                className="flex-1 min-w-[220px] rounded-lg border border-border bg-surface px-3 py-2"
              />
              <button
                type="button"
                disabled={executing}
                onClick={handleExecute}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
              >
                {executing ? "Committing Batch..." : "Confirm & Execute Promotion"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-text-secondary" />
          <h2 className="text-sm font-bold text-text-primary">Historical Promotion Batches</h2>
        </div>
        {batches.length === 0 ? (
          <p className="text-text-secondary">No academic-year promotion batches recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface border-b border-border text-text-secondary text-[11px] uppercase">
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Requested</th>
                  <th className="p-2.5">Promoted</th>
                  <th className="p-2.5">Retained</th>
                  <th className="p-2.5">Graduated</th>
                  <th className="p-2.5">Override</th>
                  <th className="p-2.5">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="p-2.5 font-mono">{new Date(b.createdAt).toLocaleString()}</td>
                    <td className="p-2.5">{b.totalRequested}</td>
                    <td className="p-2.5 text-emerald-700 font-semibold">{b.promotedCount}</td>
                    <td className="p-2.5 text-amber-700">{b.retainedCount}</td>
                    <td className="p-2.5 text-blue-700">{b.graduatedCount}</td>
                    <td className="p-2.5">{b.forceOverride ? `Yes (${b.overrideReason || "—"})` : "No"}</td>
                    <td className="p-2.5 text-text-secondary">{b.remarks || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
