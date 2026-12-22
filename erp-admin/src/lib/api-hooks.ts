"use client";

import useSWR, { mutate as globalMutate } from "swr";

async function fetchWithCsrf(input: RequestInfo | URL, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (typeof window !== "undefined") {
    const token = window.sessionStorage.getItem("csrfToken");
    if (token && !["GET", "HEAD", "OPTIONS"].includes((init.method || "GET").toUpperCase())) headers.set("X-CSRF-Token", token);
  }
  const response = await fetch(input, { ...init, headers });
  const token = response.headers.get("X-CSRF-Token");
  if (token && typeof window !== "undefined") window.sessionStorage.setItem("csrfToken", token);
  return response;
}

async function fetchWithAuthRetry(input: RequestInfo | URL, init: RequestInit = {}) {
  let response = await fetchWithCsrf(input, init);
  if (response.status !== 401) return response;

  let refresh: Response;
  try {
    refresh = await fetchWithCsrf("/api/v1/auth/refresh", { method: "POST", credentials: "include" });
  } catch {
    if (typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login");
    return response;
  }

  if (!refresh.ok) {
    if (typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login");
    return response;
  }

  return fetchWithCsrf(input, init);
}

// Fetcher with credentials for cookie-based auth
const fetcher = async (url: string) => {
  const res = await fetchWithAuthRetry(url, { credentials: "include" });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(error.error || "Request failed");
  }
  const data = await res.json();
  if (data && typeof data === "object" && "data" in data && "pagination" in data) {
    return data;
  }
  return data.data ?? data;
};

export async function apiCall(url: string, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "POST", body?: unknown) {
  const opts: RequestInit = {
    method,
    credentials: "include",
    headers: body instanceof FormData ? {} : { "Content-Type": "application/json" },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  };
  let res: Response;
  try {
    res = await fetchWithAuthRetry(url, opts);
  } catch {
    throw new Error("Network error — check your connection and try again");
  }
  let data;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) throw new Error("Server error (" + res.status + ") — please try again");
    return null;
  }
  if (!res.ok || !data.success) throw new Error(data.error || "Request failed (" + res.status + ")");
  return data.data ?? null;
}
export function invalidate(key: string) { globalMutate(key); }
export function invalidateAll(prefix: string) {
  globalMutate((key) => typeof key === "string" && key.startsWith(prefix), undefined, { revalidate: true });
}

// ─── Hooks ───
export function useNotices(params?: string) { return useSWR(`/api/v1/notices${params ? `?${params}` : ""}`, fetcher); }
export function useEvents(params?: string) { return useSWR(`/api/v1/events${params ? `?${params}` : ""}`, fetcher); }
export function useStudents(params?: string) { return useSWR(`/api/v1/students${params ? `?${params}` : ""}`, fetcher); }
export function useStudent(id?: string) { return useSWR(id ? `/api/v1/students/${id}` : null, fetcher); }
export function useStudentPersonal(id?: string) { return useSWR(id ? `/api/v1/students/${id}/personal` : null, fetcher); }
export function useStudentGuardians(id?: string) { return useSWR(id ? `/api/v1/students/${id}/guardians` : null, fetcher); }
export function useStudentAcademics(id?: string) { return useSWR(id ? `/api/v1/students/${id}/academics` : null, fetcher); }
export function useStudentAdmission(id?: string) { return useSWR(id ? `/api/v1/students/${id}/admission` : null, fetcher); }
export function useStudentFees(id?: string) { return useSWR(id ? `/api/v1/students/${id}/fees` : null, fetcher); }
export function useStudentAttendance(id?: string) { return useSWR(id ? `/api/v1/students/${id}/attendance` : null, fetcher); }
export function useStudentDocuments(id?: string) { return useSWR(id ? `/api/v1/students/${id}/documents` : null, fetcher); }
export function useStudentHistory(id?: string) { return useSWR(id ? `/api/v1/students/${id}/history` : null, fetcher); }
export function useTeachers(params?: string) { return useSWR(`/api/v1/teachers${params ? `?${params}` : ""}`, fetcher); }
export function useInvoices(params?: string) { return useSWR(`/api/v1/invoices${params ? `?${params}` : ""}`, fetcher); }
export function useResults(params?: string) { return useSWR(`/api/v1/results${params ? `?${params}` : ""}`, fetcher); }
export function useAttendance(params?: string) { return useSWR(`/api/v1/attendance${params ? `?${params}` : ""}`, fetcher); }
export function useTeacherAttendance(params?: string) { return useSWR(`/api/v1/attendance/teachers${params ? `?${params}` : ""}`, fetcher); }
export function useAssignments(params?: string) { return useSWR(`/api/v1/assignments${params ? `?${params}` : ""}`, fetcher); }
export function useGallery(category?: string) { return useSWR(`/api/v1/gallery${category ? `?category=${category}` : ""}`, fetcher); }
export function useFaculty() { return useSWR("/api/v1/faculty", fetcher); }
export function useAlumni(params?: string) { return useSWR(`/api/v1/alumni${params ? `?${params}` : ""}`, fetcher); }
export function useContributions(alumniId?: string) { return useSWR(`/api/v1/alumni/contributions${alumniId ? `?alumniId=${alumniId}` : ""}`, fetcher); }
export function useTestimonials() { return useSWR("/api/v1/testimonials", fetcher); }
export function useSiteContent(section?: string) { return useSWR(`/api/v1/site-content${section ? `?section=${section}` : ""}`, fetcher); }
export function useExams(params?: string) { return useSWR(`/api/v1/exams${params ? `?${params}` : ""}`, fetcher); }
export function useAdmissions(params?: string) { return useSWR(`/api/v1/admissions${params ? `?${params}` : ""}`, fetcher); }
export function useSalaries(params?: string) { return useSWR(`/api/v1/hr/salaries${params ? `?${params}` : ""}`, fetcher); }
export function useMyPayslips(_teacherId?: string) { return useSWR("/api/v1/hr/payroll/payslips/me", fetcher); }
export function useLeaves(params?: string) { return useSWR(`/api/v1/hr/leaves${params ? `?${params}` : ""}`, fetcher); }
export function useTimetable(params?: string) { return useSWR(`/api/v1/timetable${params ? `?${params}` : ""}`, fetcher); }
export function useNotifications(params?: string) { return useSWR(`/api/v1/notifications${params ? `?${params}` : ""}`, fetcher); }
export function useAnalytics() { return useSWR("/api/v1/stats/detailed", fetcher); }
export function useFinanceStats() { return useSWR("/api/v1/stats/finance", fetcher); }
export function useSchoolAnalyticsOverview() { return useSWR("/api/v1/analytics/school/overview", fetcher); }
export function useSchoolAnalyticsTrends() { return useSWR("/api/v1/analytics/school/trends", fetcher); }
export function useSchoolAnalyticsCharts() { return useSWR("/api/v1/analytics/school/charts", fetcher); }
export function useSchoolSupportSession() { return useSWR("/api/v1/schools/me/support-session", fetcher, { refreshInterval: 5000 }); }
export function usePublicStats() { return useSWR("/api/v1/stats/public", fetcher); }
export function useSearch(query: string) { return useSWR(query.length >= 2 ? `/api/v1/search?q=${query}` : null, fetcher); }

// Phase 11/12 specific
export function useAssets(params?: string) { return useSWR(`/api/v1/assets${params ? `?${params}` : ""}`, fetcher); }
export function useAssetCategories() { return useSWR(`/api/v1/assets/categories`, fetcher); }
export function useVendors() { return useSWR(`/api/v1/assets/vendors`, fetcher); }
export function useEnquiries(params?: string) { return useSWR(`/api/v1/reception/enquiries${params ? `?${params}` : ""}`, fetcher); }
export function useVisitors(params?: string) { return useSWR(`/api/v1/reception/visitors${params ? `?${params}` : ""}`, fetcher); }
export function useLibraryBooks(params?: string) { return useSWR(`/api/v1/library/books${params ? `?${params}` : ""}`, fetcher); }
export function useLibraryTransactions(params?: string) { return useSWR(`/api/v1/library/transactions${params ? `?${params}` : ""}`, fetcher); }

// Phase 4-7 Enterprise 
export function useLedgerAccounts() { return useSWR("/api/v1/finance/governance/accounts", fetcher); }
export function useTransportVehicles(enabled = true) { return useSWR(enabled ? "/api/v1/admin/transport/vehicles" : null, fetcher); }
export function useTransportRoutes(enabled = true) { return useSWR(enabled ? "/api/v1/admin/transport/routes" : null, fetcher); }
export function useTransportStops(params?: string, enabled = true) { return useSWR(enabled ? `/api/v1/admin/transport/stops${params ? `?${params}` : ""}` : null, fetcher); }
export function useTransportAllocations(params?: string, enabled = true) { return useSWR(enabled ? `/api/v1/admin/transport/allocations${params ? `?${params}` : ""}` : null, fetcher); }
export function useTransportFleetOverview(enabled = true) { return useSWR(enabled ? "/api/v1/admin/transport/fleet/overview" : null, fetcher); }
export function useTransportOverview(enabled = true) { return useSWR(enabled ? "/api/v1/admin/transport/overview" : null, fetcher); }
export function useTransportDrivers(enabled = true) { return useSWR(enabled ? "/api/v1/admin/transport/drivers" : null, fetcher); }

// Campus Operations — Hostel
export function useHostelStats(enabled = true) { return useSWR(enabled ? "/api/v1/ancillary/hostel/stats" : null, fetcher); }
export function useHostelRooms(params?: string, enabled = true) { return useSWR(enabled ? `/api/v1/ancillary/hostel/rooms${params ? `?${params}` : ""}` : null, fetcher); }
export function useHostelRoom(id?: string | null, enabled = true) { return useSWR(enabled && id ? `/api/v1/ancillary/hostel/rooms/${id}` : null, fetcher); }
export function useHostelAllocations(params?: string, enabled = true) { return useSWR(enabled ? `/api/v1/ancillary/hostel/allocations${params ? `?${params}` : ""}` : null, fetcher); }

// School Module Entitlements
export function useSchoolModules() {
  return useSWR("/api/v1/schools/me/modules", fetcher, {
    refreshInterval: 5000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    dedupingInterval: 1000,
  });
}
export function useShfiIncidents() { return useSWR("/api/v1/shfi/incidents", fetcher); }
export function useShfiOverview() { return useSWR("/api/v1/shfi/health/overview", fetcher); }

// Admissions & Paper Forms
export function useAdmissionOverview() { return useSWR("/api/v1/admin/admissions/bulk/overview", fetcher); }
export function useAdmissionFee() { return useSWR("/api/v1/admin/admissions/bulk/fee", fetcher); }
export function useAdmissionRegister(params?: string) { return useSWR(`/api/v1/admin/admissions/bulk/register${params ? `?${params}` : ""}`, fetcher); }
export function useReadmissions(params?: string) { return useSWR(`/api/v1/admin/admissions/bulk/readmissions${params ? `?${params}` : ""}`, fetcher); }

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const response = await fetchWithAuthRetry(input, init);
  if (!response.ok) {
    let message = "Request failed (" + response.status + ")";
    try { const data = await response.json(); message = data.error || message; } catch {}
    throw new ApiError(message, response.status);
  }
  return response;
}
