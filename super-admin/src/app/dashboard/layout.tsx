"use client";

import { SuperAdminShell } from "@/components/SuperAdminShell";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SuperAdminShell>
      {children}
    </SuperAdminShell>
  );
}
