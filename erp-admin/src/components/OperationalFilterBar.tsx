"use client";

import React from "react";
import { Search, RotateCcw } from "lucide-react";

export interface FilterOption {
  value: string;
  label: string;
}

export interface OperationalFilterValues {
  search?: string;
  sessionId?: string;
  classId?: string;
  sectionId?: string;
  shiftId?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  page?: number;
}

export interface OperationalFilterBarProps {
  values: OperationalFilterValues;
  onChange: (next: OperationalFilterValues) => void;
  onReset?: () => void;
  searchPlaceholder?: string;
  showSearch?: boolean;
  sessions?: FilterOption[];
  classes?: FilterOption[];
  sections?: FilterOption[];
  shifts?: FilterOption[];
  statuses?: FilterOption[];
  showDateRange?: boolean;
  sortOptions?: FilterOption[];
  pagination?: {
    page: number;
    totalPages: number;
    total: number;
  };
}

export function OperationalFilterBar({
  values,
  onChange,
  onReset,
  searchPlaceholder = "Search...",
  showSearch = true,
  sessions,
  classes,
  sections,
  shifts,
  statuses,
  showDateRange = false,
  sortOptions,
  pagination,
}: OperationalFilterBarProps) {
  const update = (patch: Partial<OperationalFilterValues>) => {
    onChange({
      ...values,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        {showSearch && (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={values.search || ""}
              onChange={(e) => update({ search: e.target.value })}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full rounded-lg border border-border bg-surface pl-8 pr-3 py-1.5 text-text-primary"
            />
          </div>
        )}

        {sessions && (
          <select
            aria-label="Filter by academic session"
            value={values.sessionId || ""}
            onChange={(e) => update({ sessionId: e.target.value || undefined })}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
          >
            <option value="">All Sessions</option>
            {sessions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        {classes && (
          <select
            aria-label="Filter by class"
            value={values.classId || ""}
            onChange={(e) => update({ classId: e.target.value || undefined, sectionId: undefined })}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
          >
            <option value="">All Classes</option>
            {classes.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        {sections && (
          <select
            aria-label="Filter by section"
            value={values.sectionId || ""}
            onChange={(e) => update({ sectionId: e.target.value || undefined })}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
          >
            <option value="">All Sections</option>
            {sections.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        {shifts && (
          <select
            aria-label="Filter by shift"
            value={values.shiftId || ""}
            onChange={(e) => update({ shiftId: e.target.value || undefined })}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
          >
            <option value="">All Shifts</option>
            {shifts.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        {statuses && (
          <select
            aria-label="Filter by status"
            value={values.status || ""}
            onChange={(e) => update({ status: e.target.value || undefined })}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
          >
            <option value="">All Statuses</option>
            {statuses.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        {showDateRange && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Date from"
              value={values.dateFrom || ""}
              onChange={(e) => update({ dateFrom: e.target.value || undefined })}
              className="rounded-lg border border-border bg-surface px-2 py-1.5 text-text-primary"
            />
            <span className="text-text-secondary">–</span>
            <input
              type="date"
              aria-label="Date to"
              value={values.dateTo || ""}
              onChange={(e) => update({ dateTo: e.target.value || undefined })}
              className="rounded-lg border border-border bg-surface px-2 py-1.5 text-text-primary"
            />
          </div>
        )}

        {sortOptions && (
          <div className="flex items-center gap-1">
            <select
              aria-label="Sort by"
              value={values.sortBy || ""}
              onChange={(e) => update({ sortBy: e.target.value || undefined })}
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-text-primary"
            >
              {sortOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  Sort: {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => update({ sortOrder: values.sortOrder === "desc" ? "asc" : "desc" })}
              className="rounded-lg border border-border bg-surface px-2 py-1.5 font-mono text-text-secondary hover:text-text-primary"
              title="Toggle sort direction"
            >
              {values.sortOrder === "desc" ? "↓" : "↑"}
            </button>
          </div>
        )}

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-text-secondary hover:text-text-primary"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        )}
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-2 text-[11px] text-text-secondary">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => update({ page: pagination.page - 1 })}
              className="rounded border border-border px-2 py-1 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => update({ page: pagination.page + 1 })}
              className="rounded border border-border px-2 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
