"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  History,
  LockKeyhole,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  apiCall,
  usePlatformSettings,
  usePlatformSettingsHistory,
} from "@/lib/api";
import { PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

type SettingCategory = "BRANDING" | "FEATURES" | "SECURITY";
type SettingType = "STRING" | "BOOLEAN" | "NUMBER";

interface PlatformSettingItem {
  key: string;
  label: string;
  description: string;
  category: SettingCategory;
  type: SettingType;
  value: string | boolean | number;
  defaultValue: string | boolean | number;
  isOverridden: boolean;
  editable: boolean;
  sensitivity: string;
  updatedAt: string | null;
  updatedBy: string | null;
  rowVersion: number;
}

interface PlatformSettingsSnapshot {
  version: number;
  settings: PlatformSettingItem[];
  lastUpdatedAt: string | null;
  lastUpdatedBy: string | null;
}

interface HistoryEntry {
  id: string;
  key: string;
  oldValue: string | null;
  newValue: string;
  changedAt: string;
  changedBy: string | null;
  reason: string | null;
}

interface ApiErrorShape extends Error {
  status?: number;
  code?: string;
  details?: Array<{ key: string; message: string }>;
}

export default function GlobalSettingsPage() {
  const {
    data: snapshotData,
    error: loadError,
    isLoading,
    mutate: mutateSettings,
  } = usePlatformSettings();
  const { data: historyData, mutate: mutateHistory } = usePlatformSettingsHistory();

  const snapshot = snapshotData as PlatformSettingsSnapshot | undefined;
  const history: HistoryEntry[] = Array.isArray(historyData) ? historyData : [];

  const [draft, setDraft] = useState<Record<string, string | boolean | number>>({});
  const [reason, setReason] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!snapshot?.settings) return;
    const next: Record<string, string | boolean | number> = {};
    for (const item of snapshot.settings) {
      next[item.key] = item.value;
    }
    setDraft(next);
  }, [snapshot]);

  const dirtyKeys = useMemo(() => {
    if (!snapshot?.settings) return [] as string[];
    return snapshot.settings
      .filter((s) => s.editable && draft[s.key] !== undefined && draft[s.key] !== s.value)
      .map((s) => s.key);
  }, [snapshot, draft]);

  const brandingSettings = useMemo(
    () => (snapshot?.settings || []).filter((s) => s.category === "BRANDING"),
    [snapshot]
  );
  const featureSettings = useMemo(
    () => (snapshot?.settings || []).filter((s) => s.category === "FEATURES"),
    [snapshot]
  );
  const securitySettings = useMemo(
    () => (snapshot?.settings || []).filter((s) => s.category === "SECURITY"),
    [snapshot]
  );

  const setFieldValue = (key: string, value: string | boolean | number) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    setStatusMessage(null);
    setErrorMessage(null);
    setConflictError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || dirtyKeys.length === 0 || isSaving) return;

    setIsSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    setConflictError(null);
    setFieldErrors({});

    try {
      const updates: Record<string, unknown> = {};
      for (const key of dirtyKeys) {
        updates[key] = draft[key];
      }

      const updated = (await apiCall("/api/v1/platform/settings", "PUT", {
        settings: updates,
        expectedVersion: snapshot.version,
        reason: reason.trim() || undefined,
        mfaCode: mfaCode.trim() || undefined,
      })) as PlatformSettingsSnapshot & { changedKeys?: string[] };

      await Promise.all([mutateSettings(updated, false), mutateHistory()]);
      setReason("");
      setMfaCode("");
      setMfaRequired(false);
      setStatusMessage(
        `Saved ${updated.changedKeys?.length ?? dirtyKeys.length} setting(s) at version v${updated.version}.`
      );
    } catch (err) {
      const apiErr = err as ApiErrorShape;
      if (apiErr.code === "MFA_REQUIRED") {
        setMfaRequired(true);
      }
      if (apiErr.status === 409 || apiErr.code === "VERSION_CONFLICT") {
        setConflictError(
          apiErr.message || "Configuration was updated elsewhere. Reload the latest version before saving."
        );
      } else {
        setErrorMessage(apiErr.message || "Failed to save platform settings.");
      }
      if (Array.isArray(apiErr.details)) {
        const nextFieldErrors: Record<string, string> = {};
        for (const item of apiErr.details) {
          if (item.key) nextFieldErrors[item.key] = item.message;
        }
        setFieldErrors(nextFieldErrors);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetAll = async () => {
    if (!snapshot || isResetting || isSaving) return;
    setIsResetting(true);
    setStatusMessage(null);
    setErrorMessage(null);
    setConflictError(null);
    setFieldErrors({});

    try {
      const updated = (await apiCall("/api/v1/platform/settings/reset", "POST", {
        expectedVersion: snapshot.version,
        reason: reason.trim() || "Reset platform settings to defaults from Super Admin",
        mfaCode: mfaCode.trim() || undefined,
      })) as PlatformSettingsSnapshot & { changedKeys?: string[] };

      await Promise.all([mutateSettings(updated, false), mutateHistory()]);
      setReason("");
      setMfaCode("");
      setMfaRequired(false);
      setStatusMessage(`Reset editable settings to defaults (version v${updated.version}).`);
    } catch (err) {
      const apiErr = err as ApiErrorShape;
      if (apiErr.code === "MFA_REQUIRED") {
        setMfaRequired(true);
      }
      if (apiErr.status === 409 || apiErr.code === "VERSION_CONFLICT") {
        setConflictError(apiErr.message || "Version conflict while resetting settings.");
      } else {
        setErrorMessage(apiErr.message || "Failed to reset platform settings.");
      }
    } finally {
      setIsResetting(false);
    }
  };

  const renderEditableControl = (item: PlatformSettingItem) => {
    const val = draft[item.key] ?? item.value;
    const fieldError = fieldErrors[item.key];
    const inputId = `setting-${item.key}`;

    if (item.type === "BOOLEAN") {
      return (
        <div key={item.key} className="rounded-xl border border-[#eee7de] bg-[#fcfaf7] p-4">
          <div className="flex items-start justify-between gap-4">
            <label htmlFor={inputId} className="cursor-pointer">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-bold text-[#40362d]">{item.label}</span>
                {item.isOverridden && <StatusPill status="OVERRIDDEN" />}
              </div>
              <p className="mt-1 text-[10px] leading-5 text-[#827568]">{item.description}</p>
            </label>
            <input
              id={inputId}
              type="checkbox"
              checked={Boolean(val)}
              onChange={(e) => setFieldValue(item.key, e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-[#cbbba8] accent-[#154C3A]"
            />
          </div>
          {fieldError && <p className="mt-2 text-[11px] font-semibold text-[#9a5146]">{fieldError}</p>}
        </div>
      );
    }

    if (item.type === "NUMBER") {
      return (
        <div key={item.key} className="rounded-xl border border-[#eee7de] bg-[#fcfaf7] p-4">
          <label htmlFor={inputId} className="block">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-bold text-[#40362d]">{item.label}</span>
              {item.isOverridden && <StatusPill status="OVERRIDDEN" />}
            </div>
            <p className="mt-1 text-[10px] leading-5 text-[#827568]">{item.description}</p>
          </label>
          <input
            id={inputId}
            type="number"
            value={Number(val)}
            onChange={(e) => setFieldValue(item.key, e.target.value === "" ? NaN : Number(e.target.value))}
            className="sa-input mt-2.5"
          />
          {fieldError && <p className="mt-1.5 text-[11px] font-semibold text-[#9a5146]">{fieldError}</p>}
        </div>
      );
    }

    return (
      <div key={item.key} className="rounded-xl border border-[#eee7de] bg-[#fcfaf7] p-4">
        <label htmlFor={inputId} className="block">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-bold text-[#40362d]">{item.label}</span>
            {item.isOverridden && <StatusPill status="OVERRIDDEN" />}
          </div>
          <p className="mt-1 text-[10px] leading-5 text-[#827568]">{item.description}</p>
        </label>
        <input
          id={inputId}
          type="text"
          value={String(val)}
          onChange={(e) => setFieldValue(item.key, e.target.value)}
          className="sa-input mt-2.5"
        />
        {fieldError && <p className="mt-1.5 text-[11px] font-semibold text-[#9a5146]">{fieldError}</p>}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageIntro
        eyebrow="Platform operations"
        title="Platform Configuration"
        description="Persistent, allowlisted global platform branding and feature defaults. Security invariants remain read-only."
        action={
          snapshot ? (
            <div className="flex items-center gap-2 text-[11px] font-semibold text-[#6f6254]">
              <span>Version v{snapshot.version}</span>
              {snapshot.lastUpdatedAt && (
                <span className="text-[#998c7d]">
                  • Updated {new Date(snapshot.lastUpdatedAt).toLocaleString()}
                </span>
              )}
            </div>
          ) : null
        }
      />

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-[#ead4cd] bg-[#fff7f5] p-4 text-[12px] text-[#9a5146]"
        >
          Unable to load platform configuration: {loadError.message}
        </div>
      )}

      {conflictError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6c9a8] bg-[#fff9f0] p-4 text-[12px] text-[#8a561e]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{conflictError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setConflictError(null);
              void mutateSettings();
            }}
            className="sa-secondary-button"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Reload latest
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#ead4cd] bg-[#fff7f5] p-4 text-[12px] text-[#9a5146]"
        >
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[#cde2d2] bg-[#f4fbf6] p-4 text-[12px] font-semibold text-[#2d6341]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {isLoading && !snapshot ? (
        <div className="sa-card p-8 text-center text-[12px] text-[#8e8276]">
          Loading persisted platform configuration…
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Panel
              title="Platform branding"
              description="Global Super Admin display name, colours, logo URL and sign-in presentation. Separate from per-school BrandSettings."
              action={<Sparkles className="h-4 w-4 text-[#806144]" />}
            >
              <div className="space-y-3">{brandingSettings.map(renderEditableControl)}</div>
            </Panel>

            <Panel
              title="Global feature controls"
              description="Platform-wide operational defaults. Does not override per-school SchoolFeature entitlements or module billing."
              action={<SlidersHorizontal className="h-4 w-4 text-[#806144]" />}
            >
              <div className="space-y-3">{featureSettings.map(renderEditableControl)}</div>
            </Panel>
          </div>

          <Panel
            title="Save or reset editable configuration"
            description={
              dirtyKeys.length > 0
                ? `${dirtyKeys.length} unsaved change(s): ${dirtyKeys.join(", ")}`
                : "All editable settings match persisted database state."
            }
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="settings-change-reason"
                  className="mb-1.5 block text-[11px] font-semibold text-[#594731]"
                >
                  Change reason (recorded in ConfigHistory & AuditLog)
                </label>
                <input
                  id="settings-change-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional reason for audit trail"
                  maxLength={240}
                  className="sa-input"
                />
              </div>
              {mfaRequired && (
                <div className="w-full sm:w-48">
                  <label
                    htmlFor="settings-mfa-code"
                    className="mb-1.5 block text-[11px] font-semibold text-[#9a5146]"
                  >
                    Step-up MFA Code (TOTP)
                  </label>
                  <input
                    id="settings-mfa-code"
                    type="text"
                    inputMode="numeric"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="6-digit TOTP"
                    maxLength={12}
                    className="sa-input font-mono"
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!snapshot || isResetting || isSaving}
                  onClick={handleResetAll}
                  className="sa-secondary-button disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isResetting ? "Resetting…" : "Reset to defaults"}
                </button>
                <button
                  type="submit"
                  disabled={!snapshot || dirtyKeys.length === 0 || isSaving || isResetting}
                  className="sa-primary-button disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {isSaving ? "Saving…" : "Save changes"}
                </button>
              </div>
            </div>
          </Panel>
        </form>
      )}

      <Panel
        title="Platform security configuration"
        description="Read-only security invariants enforced at database, auth and middleware layers. These cannot be weakened through UI settings."
        action={<LockKeyhole className="h-4 w-4 text-[#806144]" />}
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {securitySettings.map((item) => (
            <div key={item.key} className="rounded-xl border border-[#eee7de] bg-[#faf8f5] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold text-[#40362d]">{item.label}</span>
                <StatusPill status="READ_ONLY" />
              </div>
              <p className="mt-1 text-[10px] leading-5 text-[#827568]">{item.description}</p>
              <div className="mt-2 text-[10px] font-semibold text-[#2d6341]">
                State: {Boolean(item.value) ? "ENFORCED" : "DISABLED"}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Configuration audit history"
        description="Recent persisted global setting changes from ConfigHistory."
        action={<History className="h-4 w-4 text-[#806144]" />}
      >
        {history.length === 0 ? (
          <p className="text-[11px] text-[#8e8276]">No configuration changes recorded yet.</p>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Key</th>
                  <th>Previous</th>
                  <th>New</th>
                  <th>Actor</th>
                  <th>Reason</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {history.map((entry) => (
                  <tr key={entry.id}>
                    <td className="font-mono text-[11px]">{entry.key}</td>
                    <td className="text-[11px] text-[#827568]">{entry.oldValue ?? "—"}</td>
                    <td className="text-[11px] font-semibold text-[#40362d]">{entry.newValue}</td>
                    <td className="text-[11px]">{entry.changedBy ?? "SYSTEM"}</td>
                    <td className="text-[11px]">{entry.reason ?? "—"}</td>
                    <td className="text-[11px] tabular-nums">
                      {new Date(entry.changedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Platform administration" description="Related API-backed workspaces.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Link href="/dashboard/schools" className="sa-secondary-button justify-start">
            <Building2 className="h-4 w-4" /> Manage school tenants
          </Link>
          <Link href="/dashboard/security" className="sa-secondary-button justify-start">
            <ShieldCheck className="h-4 w-4" /> Open security center
          </Link>
        </div>
      </Panel>
    </div>
  );
}
