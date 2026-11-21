"use client";

import { useSchoolAnalyticsCharts, useSchoolAnalyticsOverview } from "@/lib/api-hooks";
import { PageHeader, StatCard } from "@/components/DashboardLayout";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { AlertTriangle, GraduationCap, IndianRupee, RefreshCw, Users } from "lucide-react";

interface SchoolAnalyticsOverview {
  enrolment?: {
    total: number;
    active: number;
    inactive: number;
  };
  finances?: {
    totalBilled: number;
    totalDue: number;
  };
}

interface SessionEnrollmentPoint {
  sessionId: string;
  session: string;
  startDate: string;
  endDate: string;
  studentCount: number;
}

interface PaymentActivityPoint {
  month: string;
  received: number;
  refunded: number;
  net: number;
  receivedTransactions: number;
  refundedTransactions: number;
}

interface SchoolAnalyticsCharts {
  currency: string;
  timeZone: string;
  studentEnrollmentsBySession: SessionEnrollmentPoint[];
  paymentActivityByMonth: PaymentActivityPoint[];
}

function formatCurrency(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${Math.round(value).toLocaleString("en-IN")}`;
  }
}

function formatMonth(value: string): string {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit" }).format(
    new Date(Date.UTC(year, month - 1, 1))
  );
}

export default function AnalyticsPage() {
  const {
    data: overviewData,
    error: overviewError,
    isLoading: overviewLoading,
    mutate: refreshOverview,
  } = useSchoolAnalyticsOverview();

  const {
    data: chartData,
    error: chartError,
    isLoading: chartsLoading,
    mutate: refreshCharts,
  } = useSchoolAnalyticsCharts();

  const overview: SchoolAnalyticsOverview = overviewData || {};
  const charts: SchoolAnalyticsCharts = chartData || {
    currency: "INR",
    timeZone: "Asia/Kolkata",
    studentEnrollmentsBySession: [],
    paymentActivityByMonth: [],
  };

  const isLoading = overviewLoading || chartsLoading;
  const error = overviewError || chartError;

  const refresh = () => {
    void refreshOverview();
    void refreshCharts();
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="School Analytics" subtitle="Academic-session enrolment and confirmed payment activity" />
        <div className="flex flex-col items-center justify-center py-24 gap-4 bg-white rounded-2xl border border-border">
          <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
          <p className="text-sm text-text-secondary font-medium">Loading school analytics...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader title="School Analytics" subtitle="Academic-session enrolment and confirmed payment activity" />
        <div className="bg-white rounded-2xl border border-danger/30 p-8 text-center max-w-xl mx-auto shadow-sm">
          <AlertTriangle className="w-8 h-8 text-danger mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary mb-2">Unable to Load School Analytics</h2>
          <p className="text-sm text-text-secondary mb-6">{error.message || "An unexpected error occurred."}</p>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primary/90 transition"
          >
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </div>
      </div>
    );
  }

  const enrolment = overview.enrolment || { total: 0, active: 0, inactive: 0 };
  const finances = overview.finances || { totalBilled: 0, totalDue: 0 };
  const sessions = charts.studentEnrollmentsBySession;
  const payments = charts.paymentActivityByMonth;
  const receivedInPeriod = payments.reduce((total, item) => total + item.received, 0);
  const refundedInPeriod = payments.reduce((total, item) => total + item.refunded, 0);
  const hasSessionData = sessions.some((item) => item.studentCount > 0);
  const hasPaymentData = payments.some((item) => item.received > 0 || item.refunded > 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader
          title="School Analytics"
          subtitle="A focused view of student enrolment by academic session and confirmed fee payment activity"
        />
        <button
          type="button"
          onClick={refresh}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-border bg-white hover:bg-surface text-text-secondary hover:text-text-primary text-xs font-medium transition"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Data
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard icon="👨‍🎓" label="Student Records" value={enrolment.total.toLocaleString("en-IN")} color="#3B82F6" />
        <StatCard icon="✅" label="Active Students" value={enrolment.active.toLocaleString("en-IN")} color="#10B981" />
        <StatCard icon="🧾" label="Fees Billed" value={formatCurrency(finances.totalBilled, charts.currency)} color="#8B5CF6" />
        <StatCard icon="⌛" label="Outstanding Fees" value={formatCurrency(finances.totalDue, charts.currency)} color="#D97706" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl border border-border p-5 sm:p-6 shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-blue-600" />
                Student Enrolments by Academic Session
              </h2>
              <p className="text-xs text-text-secondary mt-1">
                Number of student-session enrolment records in each school academic session
              </p>
            </div>
            <span className="text-xs text-text-secondary whitespace-nowrap">{sessions.length} sessions</span>
          </div>

          {hasSessionData ? (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sessions} margin={{ top: 8, right: 8, left: -16, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis dataKey="session" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: "1px solid #E5E7EB", fontSize: 12 }}
                    formatter={(value) => [Number(value || 0).toLocaleString("en-IN"), "Students"]}
                  />
                  <Bar dataKey="studentCount" name="Students" fill="#3B82F6" radius={[6, 6, 0, 0]} maxBarSize={54} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[300px] flex flex-col items-center justify-center text-center px-6">
              <Users className="w-9 h-9 text-slate-300 mb-3" />
              <p className="text-sm font-semibold text-text-primary">No academic-session enrolments yet</p>
              <p className="text-xs text-text-secondary mt-1">Session totals appear after student enrolments are recorded for the school.</p>
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-border p-5 sm:p-6 shadow-sm min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <IndianRupee className="w-5 h-5 text-emerald-600" />
                Payments Received & Refunds
              </h2>
              <p className="text-xs text-text-secondary mt-1">
                Confirmed payment transactions and refunds by payment date, for the last 12 months
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xs text-text-secondary">Net in period</div>
              <div className="text-sm font-bold text-text-primary">
                {formatCurrency(receivedInPeriod - refundedInPeriod, charts.currency)}
              </div>
            </div>
          </div>

          {hasPaymentData ? (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={payments} margin={{ top: 8, right: 8, left: -8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis
                    dataKey="month"
                    tickFormatter={formatMonth}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "#64748B" }}
                    interval={1}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "#64748B" }}
                    tickFormatter={(value) => formatCurrency(Number(value), charts.currency)}
                  />
                  <Tooltip
                    labelFormatter={(label) => formatMonth(String(label))}
                    contentStyle={{ borderRadius: 12, border: "1px solid #E5E7EB", fontSize: 12 }}
                    formatter={(value, name) => [formatCurrency(Number(value || 0), charts.currency), String(name)]}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="received" name="Received" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="refunded" name="Refunded" fill="#E11D48" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[300px] flex flex-col items-center justify-center text-center px-6">
              <IndianRupee className="w-9 h-9 text-slate-300 mb-3" />
              <p className="text-sm font-semibold text-text-primary">No confirmed payment activity in this period</p>
              <p className="text-xs text-text-secondary mt-1">Only successful receipts and recorded refunds appear here. Pending and failed payments are excluded.</p>
            </div>
          )}
        </section>
      </div>

      <p className="text-xs text-text-secondary">
        Payment activity uses the school time zone ({charts.timeZone}) and confirmed payment transaction records. Scholarship credits, pending clearances and unverified gateway orders are not counted as cash received.
      </p>
    </div>
  );
}
