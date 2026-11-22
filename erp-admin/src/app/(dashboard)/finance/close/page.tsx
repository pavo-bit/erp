import { redirect } from "next/navigation";

/**
 * Financial-period close is an advanced finance-governance capability.
 * Keep the legacy URL safe, but do not expose an uninitialised close screen.
 * The governed backend close service and closed-period posting safeguards remain available.
 */
export default function FinancialCloseRedirect() {
  redirect("/admin/fees/ledger");
}
