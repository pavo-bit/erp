import PDFDocument from "pdfkit";
import handlebars from "handlebars";
import logger from "../lib/logger";
import { payslipPdfFailuresTotal } from "../middleware/metrics";
import { DiagnosticEventService } from "./diagnostic-event.service";

export interface PayslipPdfInput {
  schoolId?: string;
  payslipId?: string;
  schoolName: string;
  schoolAddress: string;
  monthLabel: string;
  employeeName: string;
  employeeId: string;
  employeeRole: string;
  basicPay: string;
  grossEarnings: string;
  statutoryDeductions: string;
  otherDeductions: string;
  netPay: string;
  runStatus: string;
  paymentReference: string;
  earnings: Array<{ name: string; amount: string }>;
  deductions: Array<{ name: string; amount: string }>;
  statutory: Array<{ name: string; amount: string }>;
  employerContributions: Array<{ name: string; amount: string }>;
}

export class PayslipPdfError extends Error {
  public readonly code = "PAYSLIP_PDF_GENERATION_FAILED";
  constructor(message = "Unable to generate PDF payslip.") {
    super(message);
    this.name = "PayslipPdfError";
  }
}

const PAYSLIP_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Payslip - {{monthLabel}}</title>
</head>
<body>
  <h1>{{schoolName}}</h1>
  <p>{{schoolAddress}}</p>
  <p>Employee: {{employeeName}} ({{employeeId}}) | Role: {{employeeRole}}</p>
  <p>Pay Period: {{monthLabel}} | Status: {{runStatus}} | Ref: {{paymentReference}}</p>
  <p>Net Payable: INR {{netPay}}</p>
</body>
</html>`;

const MAX_CONCURRENT_PDF_RENDERS = 8;
const PDF_RENDER_TIMEOUT_MS = 10_000;
let activeRenders = 0;

function formatInr(value: string | number): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return `INR ${String(value ?? "0.00")}`;
  return `INR ${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export class PayslipPdfService {
  static renderHtml(data: PayslipPdfInput): string {
    const compiled = handlebars.compile(PAYSLIP_TEMPLATE);
    return compiled(data);
  }

  static async generatePdfBuffer(data: PayslipPdfInput): Promise<Buffer> {
    if (activeRenders >= MAX_CONCURRENT_PDF_RENDERS) {
      payslipPdfFailuresTotal.inc();
      throw new PayslipPdfError("Payslip PDF renderer is temporarily busy. Please retry.");
    }

    activeRenders += 1;
    try {
      return await this.renderWithPdfKit(data);
    } catch (error) {
      payslipPdfFailuresTotal.inc();
      logger.error({ err: error, payslipId: data.payslipId }, "Payslip PDF generation failed");
      void DiagnosticEventService.ingest({
        schemaVersion: "1.0",
        eventType: "PAYSLIP_PDF_FAILURE",
        schoolId: data.schoolId ?? null,
        module: "PAYROLL",
        service: "PayslipPdfService",
        environment: process.env.NODE_ENV || "development",
        severity: "HIGH",
        errorCode: "PAYSLIP_PDF_GENERATION_FAILED",
        sanitizedDescription: `PDF generation failed for payslip ${data.payslipId ?? "unknown"}`,
        relatedOperationRef: data.payslipId ?? null,
        sourceSystem: "ssvm-backend",
        evidence: {
          monthLabel: data.monthLabel,
          runStatus: data.runStatus,
          errorMessage: error instanceof Error ? error.message : "Unknown error",
        },
      }).catch(() => undefined);

      if (error instanceof PayslipPdfError) throw error;
      throw new PayslipPdfError("Unable to generate PDF payslip.");
    } finally {
      activeRenders -= 1;
    }
  }

  private static renderWithPdfKit(data: PayslipPdfInput): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      if (!data.schoolName || !data.employeeName || !data.monthLabel) {
        reject(new PayslipPdfError("Missing required payslip metadata."));
        return;
      }

      const timer = setTimeout(() => {
        reject(new PayslipPdfError("Payslip PDF rendering timed out."));
      }, PDF_RENDER_TIMEOUT_MS);

      try {
        const doc = new PDFDocument({
          size: "A4",
          margin: 42,
          info: {
            Title: `Payslip - ${data.monthLabel} - ${data.employeeName}`,
            Author: data.schoolName,
            Creator: "SSVM ERP Payroll",
          },
        });

        const chunks: Buffer[] = [];
        doc.on("data", (chunk: Buffer) => chunks.push(chunk));
        doc.on("end", () => {
          clearTimeout(timer);
          resolve(Buffer.concat(chunks));
        });
        doc.on("error", (err: Error) => {
          clearTimeout(timer);
          reject(err);
        });

        const pageWidth = doc.page.width - 84;
        const left = 42;

        // School Header
        doc.font("Helvetica-Bold").fontSize(16).fillColor("#0f172a").text(data.schoolName.toUpperCase(), left, 42);
        if (data.schoolAddress) {
          doc.font("Helvetica").fontSize(9.5).fillColor("#475569").text(data.schoolAddress, left, doc.y + 2);
        }
        doc.moveDown(0.5);
        doc.moveTo(left, doc.y).lineTo(left + pageWidth, doc.y).lineWidth(1.5).strokeColor("#0f172a").stroke();
        doc.moveDown(0.8);

        // Payslip Title & Meta Box
        doc.font("Helvetica-Bold").fontSize(12).fillColor("#0f172a").text(`SALARY PAYSLIP — ${data.monthLabel}`, left);
        doc.moveDown(0.4);

        const metaTop = doc.y;
        doc.rect(left, metaTop, pageWidth, 62).fillAndStroke("#f8fafc", "#cbd5e1");
        doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9.5);
        doc.text("Employee:", left + 10, metaTop + 10);
        doc.font("Helvetica").text(data.employeeName, left + 75, metaTop + 10, { width: 200 });
        doc.font("Helvetica-Bold").text("Employee ID:", left + 10, metaTop + 26);
        doc.font("Helvetica").text(data.employeeId || "-", left + 75, metaTop + 26);
        doc.font("Helvetica-Bold").text("Role:", left + 10, metaTop + 42);
        doc.font("Helvetica").text(data.employeeRole, left + 75, metaTop + 42);

        const rightCol = left + pageWidth - 210;
        doc.font("Helvetica-Bold").text("Pay Period:", rightCol, metaTop + 10);
        doc.font("Helvetica").text(data.monthLabel, rightCol + 70, metaTop + 10);
        doc.font("Helvetica-Bold").text("Run Status:", rightCol, metaTop + 26);
        doc.font("Helvetica").text(data.runStatus, rightCol + 70, metaTop + 26);
        doc.font("Helvetica-Bold").text("Reference:", rightCol, metaTop + 42);
        doc.font("Helvetica").text(data.paymentReference || "-", rightCol + 70, metaTop + 42, { width: 135 });

        doc.y = metaTop + 76;

        const drawSection = (title: string, rows: Array<{ label: string; value: string; bold?: boolean }>) => {
          const headerY = doc.y;
          doc.rect(left, headerY, pageWidth, 20).fillAndStroke("#f1f5f9", "#cbd5e1");
          doc.fillColor("#334155").font("Helvetica-Bold").fontSize(9);
          doc.text(title.toUpperCase(), left + 8, headerY + 6);
          doc.text("AMOUNT", left + pageWidth - 130, headerY + 6, { width: 120, align: "right" });
          doc.y = headerY + 20;

          for (const row of rows) {
            const rowY = doc.y;
            doc.rect(left, rowY, pageWidth, 19).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
            doc.fillColor("#0f172a").font(row.bold ? "Helvetica-Bold" : "Helvetica").fontSize(9.5);
            doc.text(row.label, left + 8, rowY + 5, { width: pageWidth - 150 });
            doc.text(row.value, left + pageWidth - 130, rowY + 5, { width: 120, align: "right" });
            doc.y = rowY + 19;
          }
          doc.moveDown(0.7);
        };

        drawSection("Earnings", [
          { label: "Basic Pay", value: formatInr(data.basicPay) },
          ...data.earnings.map((e) => ({ label: e.name, value: formatInr(e.amount) })),
          { label: "Total Gross Earnings", value: formatInr(data.grossEarnings), bold: true },
        ]);

        drawSection("Deductions & Statutory Withholdings", [
          ...data.deductions.map((d) => ({ label: d.name, value: formatInr(d.amount) })),
          ...data.statutory.map((s) => ({ label: s.name, value: formatInr(s.amount) })),
          { label: "Total Statutory Deductions", value: formatInr(data.statutoryDeductions), bold: true },
          { label: "Total Other Deductions", value: formatInr(data.otherDeductions), bold: true },
        ]);

        if (data.employerContributions.length > 0) {
          drawSection(
            "Employer Contributions (Informational)",
            data.employerContributions.map((c) => ({ label: c.name, value: formatInr(c.amount) })),
          );
        }

        // Net Payable Box
        const netY = doc.y + 4;
        doc.rect(left, netY, pageWidth, 28).fill("#0f172a");
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(12);
        doc.text("NET PAYABLE", left + 12, netY + 8);
        doc.text(formatInr(data.netPay), left + pageWidth - 180, netY + 8, { width: 168, align: "right" });

        // Footer
        const generatedAt = new Date().toISOString();
        doc.fillColor("#64748b").font("Helvetica").fontSize(8);
        doc.text(`System-generated payslip from SSVM ERP Payroll • Generated ${generatedAt}`, left, netY + 42);
        doc.text("Confidential — For employee use only. Bank account numbers are omitted for security.", left, netY + 54);

        doc.end();
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
  }
}
