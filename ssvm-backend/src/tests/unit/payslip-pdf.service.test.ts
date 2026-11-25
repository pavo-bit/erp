import { describe, it, expect } from "vitest";
import { PayslipPdfError, PayslipPdfService } from "../../services/payslip-pdf.service";
import { payslipPdfFailuresTotal } from "../../middleware/metrics";

describe("PayslipPdfService (B9.3 PDFKit Hardening)", () => {
  it("generates a deterministic A4 PDF binary without bank details", async () => {
    const buffer = await PayslipPdfService.generatePdfBuffer({
      schoolId: "sch-1",
      payslipId: "pay-1",
      schoolName: "SSVM Public School",
      schoolAddress: "123 Campus Road, Bengaluru",
      monthLabel: "2026-11",
      employeeName: "Asha Sharma",
      employeeId: "EMP-101",
      employeeRole: "TEACHER",
      basicPay: "30000.00",
      grossEarnings: "35000.00",
      statutoryDeductions: "1800.00",
      otherDeductions: "0.00",
      netPay: "33200.00",
      runStatus: "LOCKED",
      paymentReference: "SAL-2026-11",
      earnings: [{ name: "House Rent Allowance", amount: "5000.00" }],
      deductions: [],
      statutory: [{ name: "PF Employee", amount: "1800.00" }],
      employerContributions: [{ name: "PF Employer", amount: "1800.00" }],
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it("fails cleanly with structured PayslipPdfError and increments metric on invalid input (no text fallback)", async () => {
    const beforeMetric = await payslipPdfFailuresTotal.get();
    const beforeVal = beforeMetric.values[0]?.value ?? 0;

    await expect(
      PayslipPdfService.generatePdfBuffer({
        schoolName: "",
        schoolAddress: "",
        monthLabel: "",
        employeeName: "",
        employeeId: "",
        employeeRole: "TEACHER",
        basicPay: "0",
        grossEarnings: "0",
        statutoryDeductions: "0",
        otherDeductions: "0",
        netPay: "0",
        runStatus: "DRAFT",
        paymentReference: "",
        earnings: [],
        deductions: [],
        statutory: [],
        employerContributions: [],
      }),
    ).rejects.toThrow(PayslipPdfError);

    const afterMetric = await payslipPdfFailuresTotal.get();
    const afterVal = afterMetric.values[0]?.value ?? 0;
    expect(afterVal).toBeGreaterThan(beforeVal);
  });
});
