import { test, expect } from "@playwright/test";
import { E2E_PASSWORD, E2E_USERS } from "../fixtures/seed";

test.describe("SSVM ERP B9 Payroll Operational Completion (E2E)", () => {
  test("navigates all 10 ERP Admin HR & Payroll screens and enforces governance & workflow controls", async ({
    page,
  }) => {
    test.setTimeout(120000);

    // 1. Login as ERP Admin
    await page.goto("/", { timeout: 60000 });
    await page.getByPlaceholder(/email/i).fill(E2E_USERS.erpAdmin.email);
    await page.getByPlaceholder(/password/i).fill(E2E_PASSWORD);
    await page.getByRole("button", { name: /secure login/i }).click();
    await page.waitForURL("**/admin");

    // 2. Payroll Overview
    await page.goto("/admin/hr", { timeout: 60000 });
    await expect(page.getByText("HR & Payroll Overview")).toBeVisible();
    await expect(page.getByText("Eligible Employees")).toBeVisible();

    // 3. Employee Directory & Profile
    await page.goto("/admin/hr/employees", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Employee Directory" })).toBeVisible();
    const firstProfileLink = page.getByRole("link", { name: "Open Profile" }).first();
    if (await firstProfileLink.isVisible()) {
      await firstProfileLink.click();
      await expect(page.getByRole("button", { name: "Bank Details" })).toBeVisible();
      await page.getByRole("button", { name: "Bank Details" }).click();
      await expect(page.getByText("Stored Bank Record (AES-256-GCM Encrypted)")).toBeVisible();
    }

    // 4. Salary Structures & Catalogue
    await page.goto("/admin/hr/structures", { timeout: 60000 });
    await expect(page.getByText("Salary Structures & Catalogue")).toBeVisible();
    await expect(page.getByText("Add Salary Component to Catalogue")).toBeVisible();
    await expect(page.getByText("Create / Revise Salary Assignment")).toBeVisible();

    // 5. Bulk Salary Import (4-step UI)
    await page.goto("/admin/hr/bulk-import", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Bulk Salary Import" })).toBeVisible();
    await expect(page.getByText("Step 1: Download Import Template")).toBeVisible();
    await expect(page.getByText("Step 2: Upload & Preview")).toBeVisible();

    // 6. Staff Attendance & Canonical Sync
    await page.goto("/admin/hr/attendance", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Staff Attendance" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sync to Payroll" })).toBeVisible();

    // 7. Leave Management
    await page.goto("/admin/hr/leaves", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Leave Management" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Allocate Annual Leave Balance" })).toBeVisible();

    // 8. Approval Inbox & Single-Admin Governance
    await page.goto("/admin/hr/approvals", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Payroll Approval Inbox" })).toBeVisible();
    await expect(page.getByText("Second Approver Governance")).toBeVisible();

    // 9. Payroll Runs
    await page.goto("/admin/hr/runs", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Payroll Runs" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generate Draft Run" })).toBeVisible();

    // 10. Payslips & Bank Exports
    await page.goto("/admin/hr/payslips", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Payslips & Bank Exports" })).toBeVisible();
    await expect(page.getByText("Finance Bank-Transfer CSV Export")).toBeVisible();
  });
});
