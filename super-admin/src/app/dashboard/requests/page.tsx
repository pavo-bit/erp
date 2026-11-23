"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2, Clock3, Inbox, Mail, MapPin, Phone, RefreshCw, User, XCircle } from "lucide-react";
import { apiCall, useSaasRegistrationRequests } from "@/lib/api";
import { toast } from "@/lib/toast";
import { EmptyState, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

interface RegistrationRequest {
  id: string; schoolName: string; principalName: string; email: string;
  phone: string; address: string; expectedStudents: number; status: string; createdAt: string;
}
export default function RegistrationRequestsPage() {
  const { data, error, isLoading, mutate } = useSaasRegistrationRequests();
  const requests: RegistrationRequest[] = Array.isArray(data) ? data : [];
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const handleApprove = async (id: string) => {
    if (!window.confirm("Approve this registration request?\n\nThe current endpoint marks the request approved and creates a basic school and ERP Admin record. It does NOT complete the full tenant provisioning checklist or send an administrator invitation. Those steps must be verified separately.")) return;
    setLoadingId(id);
    try {
      await apiCall("/api/v1/saas/approve/" + id, "POST");
      toast("Request marked approved. Verify the full tenant setup and administrator invitation separately.");
      await mutate();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Approval failed");
    } finally { setLoadingId(null); }
  };
  const handleReject = async (id: string) => {
    if (!window.confirm("Reject this school registration request?")) return;
    setLoadingId(id);
    try {
      await apiCall("/api/v1/saas/reject/" + id, "POST");
      toast("Registration request rejected.");
      await mutate();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Rejection failed");
    } finally { setLoadingId(null); }
  };

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="School ecosystem" title="Registrations & Onboarding" description="Review institutional applications and manage the transition from registration request to school tenant."
        action={<><Link href="/dashboard/schools" className="sa-secondary-button">School network</Link><button type="button" onClick={() => mutate()} className="sa-secondary-button"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button></>} />
      <div className="rounded-xl border border-[#eadfce] bg-[#fbf7f0] p-4 text-[10px] leading-5 text-[#887a69]">
        Approval currently records the application and creates a basic school/admin record only. Full tenant provisioning and secure administrator invitation remain separate required steps; do not treat the approval response as completed onboarding.
      </div>
      <Panel title="Registration queue" description="Applications received through the public SaaS registration workflow."
        action={<span className="text-[10px] font-semibold text-[#928679]">{error ? "Unavailable" : requests.length + " requests"}</span>} bodyClassName="p-0">
        {isLoading ? <div className="p-10 text-center text-xs text-[#928679]">Loading registration requests…</div>
          : error ? <div className="p-6 text-[12px] text-[#9a5146]">Unable to load registration requests. Check the platform API and retry.</div>
          : requests.length === 0 ? <EmptyState icon={Inbox} title="No registration requests" description="New institutional applications from the SaaS website will appear in this queue." />
          : <div className="divide-y divide-[#f0ebe5]">{requests.map((request) => (
            <article key={request.id} className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f3ede5] text-[#806144]"><Building2 className="h-5 w-5" /></div>
                  <div className="min-w-0"><h3 className="text-[14px] font-bold text-[#40362d]">{request.schoolName}</h3><div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#928679]"><span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{new Date(request.createdAt).toLocaleDateString("en-IN")}</span><StatusPill status={request.status} /></div></div></div>
                <div className="mt-4 grid grid-cols-1 gap-2 text-[11px] text-[#716558] sm:grid-cols-2 xl:grid-cols-3">
                  <div className="flex items-center gap-2"><User className="h-3.5 w-3.5 text-[#a18d77]" />{request.principalName}</div>
                  <div className="flex min-w-0 items-center gap-2"><Mail className="h-3.5 w-3.5 shrink-0 text-[#a18d77]" /><span className="truncate">{request.email}</span></div>
                  <div className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-[#a18d77]" />{request.phone}</div>
                  <div className="flex min-w-0 items-center gap-2 sm:col-span-2"><MapPin className="h-3.5 w-3.5 shrink-0 text-[#a18d77]" /><span className="truncate">{request.address}</span></div>
                  <div className="text-[#8b7f72]">Expected students: <strong className="text-[#594a3a]">{request.expectedStudents || "Not specified"}</strong></div>
                </div>
              </div>
              {request.status === "PENDING" ? <div className="flex shrink-0 items-center gap-2">
                <button type="button" disabled={loadingId === request.id} onClick={() => handleReject(request.id)} className="sa-secondary-button !text-[#a65349] disabled:opacity-50"><XCircle className="h-3.5 w-3.5" /> Reject</button>
                <button type="button" disabled={loadingId === request.id} onClick={() => handleApprove(request.id)} className="sa-primary-button disabled:opacity-50">
                  {loadingId === request.id ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Approve request
                </button>
              </div> : null}
            </article>
          ))}</div>}
      </Panel>
    </div>
  );
}
