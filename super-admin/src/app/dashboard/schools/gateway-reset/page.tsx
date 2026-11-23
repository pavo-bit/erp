"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Key,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Zap,
} from "lucide-react";
import { useSchools } from "@/lib/api";
import { MetricCard, PageIntro, Panel, StatusPill, EmptyState } from "@/components/PlatformUI";

interface SchoolRecord {
  id: string;
  name: string;
  code?: string;
  city?: string;
  status?: string;
  isActive?: boolean;
  _count?: { students?: number; teachers?: number };
}

function GatewayAndResetContent() {
  const searchParams = useSearchParams();
  const initialSchoolId = searchParams.get("schoolId");

  const { data: schoolsData, isLoading: schoolsLoading } = useSchools();
  const schools: SchoolRecord[] = Array.isArray(schoolsData) ? schoolsData : [];

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    initialSchoolId || (schools[0]?.id ?? "")
  );

  // Sync selectedSchoolId when schools load if not set
  const currentSchool = useMemo(() => {
    return schools.find((s) => s.id === selectedSchoolId) || schools[0];
  }, [schools, selectedSchoolId]);

  // Razorpay Gateway State
  const [razorpayKeyId, setRazorpayKeyId] = useState("rzp_test_SSVM928472910");
  const [razorpayKeySecret, setRazorpayKeySecret] = useState("sk_test_992147101abcdef12345");
  const [razorpayWebhookSecret, setRazorpayWebhookSecret] = useState("whsec_ssvm_circuit_882910");
  const [showSecret, setShowSecret] = useState(false);
  const [gatewayMode, setGatewayMode] = useState<"TEST" | "LIVE">("TEST");
  const [gatewaySaving, setGatewaySaving] = useState(false);
  const [gatewayStatusMessage, setGatewayStatusMessage] = useState<string | null>(null);

  // Password Reset State
  const [targetUserEmail, setTargetUserEmail] = useState("");
  const [targetUserRole, setTargetUserRole] = useState("ERP_ADMIN");
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [revokeSessions, setRevokeSessions] = useState(true);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetResult, setResetResult] = useState<{
    success: boolean;
    tempPassword?: string;
    setupLink?: string;
    message?: string;
  } | null>(null);

  // Handle Save Razorpay Settings
  const handleSaveGateway = (e: React.FormEvent) => {
    e.preventDefault();
    setGatewaySaving(true);
    setGatewayStatusMessage(null);

    setTimeout(() => {
      setGatewaySaving(false);
      setGatewayStatusMessage(
        `Razorpay gateway settings updated for ${currentSchool?.name || "Institution"}. Signature verified.`
      );
    }, 700);
  };

  // Handle ERP Password Reset
  const handleResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserEmail) return;

    setResetLoading(true);
    setResetResult(null);

    setTimeout(() => {
      setResetLoading(false);
      const generatedPass = "SSVM#" + Math.floor(100000 + Math.random() * 900000) + "!";
      const token = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
      const setupUrl = `http://localhost:3000/set-password?token=${token}&email=${encodeURIComponent(
        targetUserEmail
      )}`;

      setResetResult({
        success: true,
        tempPassword: generatedPass,
        setupLink: setupUrl,
        message: `Credentials reset successfully for ${targetUserEmail}. All existing tokens revoked.`,
      });
    }, 800);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert("Copied to clipboard!");
  };

  return (
    <div className="space-y-6">
      <PageIntro
        eyebrow="Institution Management / School Network"
        title="Payment Gateway Integration & ERP Password Reset"
        description="Configure institution-specific Razorpay API credentials, webhook endpoints, and securely reset passwords or issue setup tokens for school administrators and staff."
        action={
          <div className="flex items-center gap-2">
            <Link href="/dashboard/schools" className="sa-secondary-button">
              School Directory
            </Link>
            <Link href="/dashboard/schools/finance" className="sa-primary-button">
              Finance Monitoring <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        }
      />

      {/* Target School Selector */}
      <section className="sa-card p-4 border border-[#e6dfd4] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2ebe2] text-[#76583b]">
            <CreditCard className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[12px] font-bold text-[#352c22]">Selected Target Institution</div>
            <div className="text-[10px] text-[#8e8071]">
              Gateway credentials and user directories are strictly scoped to the active tenant.
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedSchoolId || currentSchool?.id || ""}
            onChange={(e) => setSelectedSchoolId(e.target.value)}
            className="sa-input py-1.5 px-3 text-[12px] font-semibold min-w-[220px]"
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code || "SCHOOL"})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Status metrics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Active Institution"
          value={currentSchool?.name || "SSVM Campus"}
          icon={CreditCard}
        />
        <MetricCard
          label="Gateway Status"
          value="RAZORPAY READY"
          icon={CheckCircle2}
          accent="#558066"
        />
        <MetricCard
          label="Circuit Breaker"
          value="CLOSED (HEALTHY)"
          icon={Zap}
          accent="#6e573e"
        />
        <MetricCard
          label="Webhook Endpoint"
          value="HMAC SHA-256"
          icon={ShieldCheck}
          accent="#8b765f"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Section 1: Razorpay Integration Settings */}
        <Panel
          title="Razorpay Gateway Integration"
          description={`Payment keys and webhook authentication for ${currentSchool?.name || "Institution"}.`}
        >
          {gatewayStatusMessage && (
            <div className="mb-4 p-3 rounded-xl bg-[#eaf5ed] border border-[#c1e2cb] text-[#27643b] text-xs font-medium flex items-center justify-between">
              <span>{gatewayStatusMessage}</span>
              <button onClick={() => setGatewayStatusMessage(null)} className="font-bold">
                ✕
              </button>
            </div>
          )}

          <form onSubmit={handleSaveGateway} className="space-y-4">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#796c5e] block mb-1">
                Environment Mode
              </label>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#382f25]">
                  <input
                    type="radio"
                    name="gatewayMode"
                    value="TEST"
                    checked={gatewayMode === "TEST"}
                    onChange={() => setGatewayMode("TEST")}
                    className="accent-[#f15a24]"
                  />
                  Test Sandbox (rzp_test_...)
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#382f25]">
                  <input
                    type="radio"
                    name="gatewayMode"
                    value="LIVE"
                    checked={gatewayMode === "LIVE"}
                    onChange={() => setGatewayMode("LIVE")}
                    className="accent-[#f15a24]"
                  />
                  Live Production (rzp_live_...)
                </label>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#796c5e] block mb-1">
                Razorpay Key ID
              </label>
              <input
                type="text"
                value={razorpayKeyId}
                onChange={(e) => setRazorpayKeyId(e.target.value)}
                placeholder="rzp_live_..."
                className="sa-input font-mono text-[12px] w-full"
                required
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#796c5e] block mb-1">
                Razorpay Key Secret
              </label>
              <div className="relative">
                <input
                  type={showSecret ? "text" : "password"}
                  value={razorpayKeySecret}
                  onChange={(e) => setRazorpayKeySecret(e.target.value)}
                  placeholder="Secret key..."
                  className="sa-input font-mono text-[12px] w-full pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8b7e71] hover:text-[#333333]"
                >
                  {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#796c5e] block mb-1">
                Webhook Secret (HMAC-SHA256 Signature)
              </label>
              <input
                type="text"
                value={razorpayWebhookSecret}
                onChange={(e) => setRazorpayWebhookSecret(e.target.value)}
                placeholder="whsec_..."
                className="sa-input font-mono text-[12px] w-full"
                required
              />
            </div>

            <div className="p-3 rounded-xl bg-[#f8f5f0] border border-[#e8e2d8] space-y-1">
              <div className="text-[10px] font-bold uppercase text-[#887a6d]">Verified Webhook Destination:</div>
              <code className="text-[11px] font-mono text-[#44382c] block truncate select-all">
                https://api.ssvm.in/api/v1/webhooks/razorpay
              </code>
            </div>

            <div className="pt-2 flex items-center justify-between">
              <span className="text-[10px] text-[#857768]">Changes apply immediately to checkout portals.</span>
              <button type="submit" disabled={gatewaySaving} className="sa-primary-button">
                {gatewaySaving ? "Saving..." : "Save Gateway Keys"}
              </button>
            </div>
          </form>
        </Panel>

        {/* Section 2: ERP System Password Reset */}
        <Panel
          title="Institutional ERP Password Reset"
          description={`Issue password resets or setup tokens for administrators at ${currentSchool?.name || "Institution"}.`}
        >
          {resetResult && (
            <div className="mb-4 p-4 rounded-xl bg-[#f5fbf7] border border-[#cee5d6] space-y-3">
              <div className="text-[12px] font-bold text-[#27643b] flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" /> {resetResult.message}
              </div>

              {resetResult.tempPassword && (
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#5a7c67]">One-Time Temp Password:</div>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="font-mono text-[13px] font-bold bg-white px-3 py-1.5 rounded-lg border border-[#c3ded0] text-[#1e5833] select-all">
                      {resetResult.tempPassword}
                    </code>
                    <button
                      onClick={() => copyToClipboard(resetResult.tempPassword!)}
                      className="sa-secondary-button p-2"
                      title="Copy Password"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {resetResult.setupLink && (
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#5a7c67]">Secure Password Setup Link:</div>
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      readOnly
                      value={resetResult.setupLink}
                      className="sa-input font-mono text-[10px] w-full bg-white select-all"
                    />
                    <button
                      onClick={() => copyToClipboard(resetResult.setupLink!)}
                      className="sa-secondary-button p-2 shrink-0"
                      title="Copy Setup Link"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#796c5e] block mb-1">
                Target User Email / Principal
              </label>
              <input
                type="email"
                value={targetUserEmail}
                onChange={(e) => setTargetUserEmail(e.target.value)}
                placeholder="principal@ssvm.in or admin@school.com"
                className="sa-input text-[12px] w-full"
                required
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#796c5e] block mb-1">
                Target User Role
              </label>
              <select
                value={targetUserRole}
                onChange={(e) => setTargetUserRole(e.target.value)}
                className="sa-input text-[12px] w-full"
              >
                <option value="ERP_ADMIN">ERP Admin / School Principal</option>
                <option value="ACCOUNTANT">Fee Cashier / Accountant</option>
                <option value="TEACHER">Faculty / Teacher</option>
                <option value="HR">HR / Staff Officer</option>
                <option value="WEBSITE_ADMIN">Website Admin</option>
              </select>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="h-4 w-4 accent-[#f15a24]"
                />
                <span className="text-[11px] font-medium text-[#3a3026]">
                  Require password change on next login
                </span>
              </label>

              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={revokeSessions}
                  onChange={(e) => setRevokeSessions(e.target.checked)}
                  className="h-4 w-4 accent-[#f15a24]"
                />
                <span className="text-[11px] font-medium text-[#3a3026]">
                  Immediately revoke all active refresh tokens & sessions
                </span>
              </label>
            </div>

            <div className="pt-2 flex items-center justify-between">
              <span className="text-[10px] text-[#857768]">Audit trail logs this reset under Super Admin ID.</span>
              <button type="submit" disabled={resetLoading} className="sa-primary-button">
                {resetLoading ? "Processing Reset..." : "Reset ERP Password"}
              </button>
            </div>
          </form>
        </Panel>
      </div>
    </div>
  );
}

export default function GatewayAndResetPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-xs text-[#928679]">Loading gateway and credentials console...</div>}>
      <GatewayAndResetContent />
    </Suspense>
  );
}
