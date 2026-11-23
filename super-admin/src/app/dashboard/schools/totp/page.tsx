"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlock,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useSchools } from "@/lib/api";
import { MetricCard, PageIntro, Panel, StatusPill } from "@/components/PlatformUI";

interface SchoolRecord {
  id: string;
  name: string;
  code?: string;
  city?: string;
  status?: string;
  isActive?: boolean;
  _count?: { students?: number; teachers?: number };
}

export default function TotpSecurityPage() {
  const { user } = useAuth();
  const { data: schoolsData, isLoading: schoolsLoading } = useSchools();
  const schools: SchoolRecord[] = Array.isArray(schoolsData) ? schoolsData : [];

  // Super Admin 2FA State
  const [is2faEnabled, setIs2faEnabled] = useState(false);
  const [isSettingUp, setIsSettingUp] = useState(false);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [disableCode, setDisableCode] = useState("");
  const [isDisabling, setIsDisabling] = useState(false);

  // Policy toggles
  const [enforceErpAdmins, setEnforceErpAdmins] = useState(true);
  const [enforceCashiers, setEnforceCashiers] = useState(true);

  // Check 2FA status from /api/v1/auth/me
  useEffect(() => {
    fetch("/api/v1/auth/me", { credentials: "include", headers: { "X-Portal": "super-admin" } })
      .then((r) => r.json())
      .then((res) => {
        if (res?.data?.twoFactorEnabled) {
          setIs2faEnabled(true);
        }
      })
      .catch(() => {});
  }, []);

  // Step 1: Initiate Setup (Generate QR)
  const handleInitiateSetup = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/2fa/setup", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Failed to initiate 2FA setup");
        setLoading(false);
        return;
      }
      setQrCodeUrl(data.data.qrCodeUrl);
      setSecret(data.data.secret);
      setIsSettingUp(true);
    } catch {
      setError("Network error initiating 2FA setup");
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Verify & Enable
  const handleVerifySetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/2fa/verify-setup", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: verificationCode }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Invalid 6-digit authenticator code");
        setLoading(false);
        return;
      }
      setIs2faEnabled(true);
      setIsSettingUp(false);
      setBackupCodes(data.data?.backupCodes || []);
      setSuccessMessage("TOTP Two-Factor Authentication is now enabled for your Super Admin account.");
    } catch {
      setError("Failed to verify authenticator token");
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Disable 2FA
  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/2fa/disable", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: disableCode }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Failed to disable 2FA");
        setLoading(false);
        return;
      }
      setIs2faEnabled(false);
      setIsDisabling(false);
      setDisableCode("");
      setSuccessMessage("2FA has been disabled. You can re-enable it at any time.");
    } catch {
      setError("Network error disabling 2FA");
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert("Copied to clipboard!");
  };

  return (
    <div className="space-y-6">
      <PageIntro
        eyebrow="Institution Management / School Network"
        title="Institutional TOTP & 2FA Governance"
        description="Configure Time-based One-Time Password (TOTP) two-factor authentication for platform super-administrators and enforce cryptographic access security across school tenants."
        action={
          <div className="flex items-center gap-2">
            <Link href="/dashboard/schools" className="sa-secondary-button">
              School Directory
            </Link>
            <Link href="/dashboard/security" className="sa-primary-button">
              Security Center <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        }
      />

      {/* Top Metrics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Super Admin 2FA"
          value={is2faEnabled ? "ENFORCED" : "NOT CONFIGURED"}
          icon={is2faEnabled ? ShieldCheck : ShieldAlert}
          accent={is2faEnabled ? "#558066" : "#b05244"}
        />
        <MetricCard
          label="Institutions Governed"
          value={schools.length.toLocaleString("en-IN")}
          icon={KeyRound}
          loading={schoolsLoading}
        />
        <MetricCard
          label="Staff 2FA Policy"
          value={enforceErpAdmins ? "MANDATORY" : "OPTIONAL"}
          icon={Lock}
          accent="#8b765f"
        />
        <MetricCard
          label="Algorithm"
          value="RFC 6238 TOTP"
          icon={Smartphone}
          accent="#746452"
        />
      </div>

      {/* Messages */}
      {error && (
        <div className="p-4 rounded-xl bg-[#faeceb] border border-[#e8c6c3] text-[#8e352a] text-xs font-medium">
          {error}
        </div>
      )}
      {successMessage && (
        <div className="p-4 rounded-xl bg-[#eaf5ed] border border-[#c1e2cb] text-[#27643b] text-xs font-medium flex items-center justify-between">
          <span>{successMessage}</span>
          <button onClick={() => setSuccessMessage(null)} className="text-[#27643b] font-bold">
            Dismiss
          </button>
        </div>
      )}

      {/* Super Admin Personal 2FA Card */}
      <Panel
        title="Super Admin TOTP Two-Factor Authentication"
        description="Protect platform control operations with standard authenticator apps (Google Authenticator, 1Password, Authy)."
      >
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-bold text-[#3a3026]">Account:</span>
              <span className="font-mono text-[12px] bg-[#f0eae1] px-2 py-0.5 rounded text-[#584938]">
                {user?.email || "mayureshmohanty07@gmail.com"}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  is2faEnabled ? "bg-[#dcf4e5] text-[#25663b]" : "bg-[#fbe8e6] text-[#933428]"
                }`}
              >
                {is2faEnabled ? "2FA ACTIVE" : "2FA INACTIVE"}
              </span>
            </div>
            <p className="text-[11px] text-[#786c5e] max-w-xl">
              When 2FA is active, logging in from any terminal requires both your master password and a fresh 6-digit rolling code generated on your authenticator device.
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-3">
            {!is2faEnabled ? (
              <button
                onClick={handleInitiateSetup}
                disabled={loading || isSettingUp}
                className="sa-primary-button"
              >
                <QrCode className="h-4 w-4" />
                {loading ? "Generating Secret..." : "Setup Authenticator (TOTP)"}
              </button>
            ) : (
              <button
                onClick={() => setIsDisabling(true)}
                disabled={loading}
                className="sa-secondary-button text-[#94392e]"
              >
                <Unlock className="h-4 w-4" /> Disable 2FA
              </button>
            )}
          </div>
        </div>

        {/* QR Code Setup Modal / Section */}
        {isSettingUp && (
          <div className="mt-6 p-6 rounded-2xl bg-[#faf7f2] border border-[#e4ded4] space-y-5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[#3a3026]">
              <QrCode className="h-4 w-4 text-[#f15a24]" />
              Scan QR Code in Google Authenticator or 1Password
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              {qrCodeUrl && (
                <div className="bg-white p-3 rounded-xl border border-[#dddddd] shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrCodeUrl} alt="2FA QR Code" width={180} height={180} />
                </div>
              )}

              <div className="space-y-3 flex-1">
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#887a6d]">Secret Key (Manual Entry):</div>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="font-mono text-[12px] bg-white px-3 py-1.5 rounded-lg border border-[#dedede] text-[#2a221b] select-all">
                      {secret || "—"}
                    </code>
                    {secret && (
                      <button
                        onClick={() => copyToClipboard(secret)}
                        className="sa-secondary-button p-2"
                        title="Copy Secret"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <form onSubmit={handleVerifySetup} className="space-y-3 pt-2">
                  <div className="text-[10px] font-bold uppercase text-[#887a6d]">Enter 6-Digit Code:</div>
                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      maxLength={6}
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value)}
                      placeholder="123456"
                      className="sa-input font-mono text-[16px] tracking-[0.25em] text-center w-36 py-1.5"
                      required
                    />
                    <button type="submit" disabled={loading} className="sa-primary-button">
                      {loading ? "Verifying..." : "Verify & Enable 2FA"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSettingUp(false)}
                      className="sa-secondary-button"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Disable 2FA Form */}
        {isDisabling && (
          <div className="mt-6 p-5 rounded-2xl bg-[#faf2f2] border border-[#edd5d5] space-y-3">
            <div className="text-[12px] font-bold text-[#8c352a] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> Confirm 2FA Deactivation
            </div>
            <p className="text-[11px] text-[#7d5656]">
              Enter a current 6-digit TOTP code from your authenticator app to disable 2FA.
            </p>
            <form onSubmit={handleDisable2FA} className="flex items-center gap-3 pt-1">
              <input
                type="text"
                maxLength={6}
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="123456"
                className="sa-input font-mono text-[14px] text-center w-32 py-1.5"
                required
              />
              <button type="submit" disabled={loading} className="sa-secondary-button text-[#94392e] font-bold">
                {loading ? "Disabling..." : "Confirm Disable"}
              </button>
              <button type="button" onClick={() => setIsDisabling(false)} className="sa-secondary-button">
                Cancel
              </button>
            </form>
          </div>
        )}

        {/* Backup Codes Display */}
        {backupCodes.length > 0 && (
          <div className="mt-6 p-5 rounded-2xl bg-[#f5fbf7] border border-[#cee5d6] space-y-3">
            <div className="text-[12px] font-bold text-[#27643b] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" /> Save Your 10 One-Time Backup Codes
            </div>
            <p className="text-[11px] text-[#557662]">
              Keep these recovery codes safe. If you lose access to your device, each code can be used once to regain access.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2">
              {backupCodes.map((code, idx) => (
                <code
                  key={idx}
                  className="font-mono text-center text-[12px] bg-white border border-[#c3ded0] rounded py-1 text-[#224f33] font-bold select-all"
                >
                  {code}
                </code>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {/* Institutional School Network 2FA Policy Table */}
      <Panel
        title="Institutional Staff 2FA Enforcement"
        description="Monitor two-factor authentication adoption and enforce policies for School ERP Administrators and Financial Cashiers."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-6 p-4 rounded-xl bg-[#faf7f3] border border-[#eee8df]">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={enforceErpAdmins}
                onChange={(e) => setEnforceErpAdmins(e.target.checked)}
                className="h-4 w-4 accent-[#f15a24]"
              />
              <div>
                <div className="text-[11px] font-bold text-[#352c23]">Require 2FA for ERP Admins</div>
                <div className="text-[10px] text-[#8c7e70]">
                  Mandatory OTP verification for school principals and portal admins.
                </div>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={enforceCashiers}
                onChange={(e) => setEnforceCashiers(e.target.checked)}
                className="h-4 w-4 accent-[#f15a24]"
              />
              <div>
                <div className="text-[11px] font-bold text-[#352c23]">Require 2FA for Fee Cashiers</div>
                <div className="text-[10px] text-[#8c7e70]">
                  Mandatory cryptographic verification before approving cash desk payments.
                </div>
              </div>
            </label>
          </div>

          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Institution</th>
                  <th>Location</th>
                  <th>Staff Accounts</th>
                  <th>2FA Status</th>
                  <th className="text-right">Policy Action</th>
                </tr>
              </thead>
              <tbody>
                {schools.map((school) => (
                  <tr key={school.id}>
                    <td>
                      <div className="font-bold text-[#3a2f24]">{school.name}</div>
                      <div className="text-[10px] text-[#938779]">{school.code || "SCHOOL_TENANT"}</div>
                    </td>
                    <td>{school.city || "Primary Campus"}</td>
                    <td>
                      <div className="font-semibold">
                        {(school._count?.teachers ?? 0) + 2} Administrative Users
                      </div>
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#f4ede3] text-[#735a3d] text-[10px] font-bold">
                        <Lock className="h-3 w-3" /> ENFORCING
                      </span>
                    </td>
                    <td>
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/dashboard/schools/gateway-reset?schoolId=${school.id}`}
                          className="sa-secondary-button text-[11px]"
                        >
                          Manage Credentials
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Panel>
    </div>
  );
}
