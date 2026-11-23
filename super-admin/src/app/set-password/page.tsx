"use client";
import React, { useState } from "react";
import PasswordInput from "@/components/PasswordInput";

export default function SetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const token = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("token") : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setStatus("Passwords do not match"); return; }
    try {
      const res = await fetch("/api/v1/auth/set-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed");
      setStatus("Password set successfully. You may now log in.");
    } catch (err) {
      setStatus((err as Error).message);
    }
  }

  return (
    <main style={{ maxWidth: 400, margin: "4rem auto", padding: "1rem" }}>
      <h1>Set Password</h1>
      <form onSubmit={submit}>
        <label htmlFor="password">New password</label>
        <PasswordInput id="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="new-password" className="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900" buttonClassName="hover:text-black" />
        <label htmlFor="confirm">Confirm password</label>
        <PasswordInput id="confirm" value={confirm} onChange={e=>setConfirm(e.target.value)} required autoComplete="new-password" className="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900" buttonClassName="hover:text-black" />
        <button type="submit">Set password</button>
      </form>
      {status && <p role="status">{status}</p>}
    </main>
  );
}
