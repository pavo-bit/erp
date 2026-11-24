"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import PasswordInput from "@/components/PasswordInput";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    const strongPassword = /^(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!strongPassword.test(newPassword)) {
      setError("Use at least 8 characters, including an uppercase letter, a number and a special character.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/auth/change-password", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": window.sessionStorage.getItem("csrfToken") || "",
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Password change failed.");
      window.sessionStorage.removeItem("csrfToken");
      router.replace("/login");
    } catch (err) {
      setError((err as Error).message || "Unable to change password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0A1628] flex items-center justify-center p-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700">🔐</div>
        <h1 className="text-2xl font-bold text-slate-900">Change your password</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">Your ERP Admin issued a temporary credential. Set a personal password before accessing the dashboard.</p>
        {error && <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-xs font-semibold text-slate-700">Temporary / current password
            <PasswordInput value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required autoComplete="current-password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">New password
            <PasswordInput value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required autoComplete="new-password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">Confirm new password
            <PasswordInput value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required autoComplete="new-password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" />
          </label>
          <p className="text-[11px] leading-relaxed text-slate-500">Minimum 8 characters, with one uppercase letter, one number and one special character. Your current sessions will be signed out after the change.</p>
          <button disabled={submitting} type="submit" className="w-full rounded-lg bg-[#CC5500] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{submitting ? "Updating…" : "Save password and sign in again"}</button>
        </form>
      </section>
    </main>
  );
}
