import handlebars from "handlebars";
import puppeteer from "puppeteer";
import logger from "../lib/logger";

export interface PayslipPdfInput {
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

const PAYSLIP_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Payslip - {{monthLabel}}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 13px; }
  .card { max-width: 780px; margin: auto; border: 1px solid #cbd5e1; border-radius: 8px; padding: 24px; }
  .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
  .header h1 { margin: 0 0 4px; font-size: 20px; text-transform: uppercase; }
  .header p { margin: 0; color: #475569; font-size: 12px; }
  .meta { display: flex; justify-content: space-between; margin-bottom: 16px; background: #f8fafc; padding: 12px; border-radius: 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
  th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; color: #475569; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .net { background: #0f172a; color: #ffffff; font-weight: 700; font-size: 15px; }
  .footer { margin-top: 18px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1>{{schoolName}}</h1>
      <p>{{schoolAddress}}</p>
    </div>
    <div class="meta">
      <div>
        <strong>Employee:</strong> {{employeeName}}<br>
        <strong>Employee ID:</strong> {{employeeId}}<br>
        <strong>Role:</strong> {{employeeRole}}
      </div>
      <div style="text-align:right">
        <strong>Pay Period:</strong> {{monthLabel}}<br>
        <strong>Status:</strong> {{runStatus}}<br>
        <strong>Ref:</strong> {{paymentReference}}
      </div>
    </div>
    <table>
      <thead><tr><th>Earnings</th><th class="num">Amount (INR)</th></tr></thead>
      <tbody>
        <tr><td>Basic Pay</td><td class="num">{{basicPay}}</td></tr>
        {{#each earnings}}
        <tr><td>{{this.name}}</td><td class="num">{{this.amount}}</td></tr>
        {{/each}}
        <tr><th>Total Gross Earnings</th><th class="num">{{grossEarnings}}</th></tr>
      </tbody>
    </table>
    <table>
      <thead><tr><th>Deductions &amp; Statutory Withholdings</th><th class="num">Amount (INR)</th></tr></thead>
      <tbody>
        {{#each deductions}}
        <tr><td>{{this.name}}</td><td class="num">{{this.amount}}</td></tr>
        {{/each}}
        {{#each statutory}}
        <tr><td>{{this.name}}</td><td class="num">{{this.amount}}</td></tr>
        {{/each}}
        <tr><td>Total Statutory Deductions</td><td class="num">{{statutoryDeductions}}</td></tr>
        <tr><td>Total Other Deductions</td><td class="num">{{otherDeductions}}</td></tr>
      </tbody>
    </table>
    {{#if employerContributions.length}}
    <table>
      <thead><tr><th>Employer Contributions (Informational)</th><th class="num">Amount (INR)</th></tr></thead>
      <tbody>
        {{#each employerContributions}}
        <tr><td>{{this.name}}</td><td class="num">{{this.amount}}</td></tr>
        {{/each}}
      </tbody>
    </table>
    {{/if}}
    <table>
      <tbody>
        <tr class="net"><td>Net Payable</td><td class="num">INR {{netPay}}</td></tr>
      </tbody>
    </table>
    <div class="footer">
      <span>System-generated payslip from SSVM ERP Payroll</span>
      <span>Confidential — For employee use only</span>
    </div>
  </div>
</body>
</html>`;

/**
 * Generates a minimal valid PDF-1.4 binary buffer when headless Chromium is unavailable in CI/sandbox.
 */
function buildMinimalPdfBuffer(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const contentOps = [
    "BT",
    "/F1 11 Tf",
    "50 760 Td",
    "16 TL",
    ...lines.map((line, i) => (i === 0 ? `(${esc(line)}) Tj` : `T* (${esc(line)}) Tj`)),
    "ET",
  ].join("\n");

  const objects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(contentOps, "utf8")} >> stream\n${contentOps}\nendstream\nendobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

export class PayslipPdfService {
  static renderHtml(data: PayslipPdfInput): string {
    const compiled = handlebars.compile(PAYSLIP_TEMPLATE);
    return compiled(data);
  }

  static async generatePdfBuffer(data: PayslipPdfInput): Promise<Buffer> {
    const html = this.renderHtml(data);
    try {
      const browser = await puppeteer.launch({
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      });
      try {
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: "load" });
        const pdfBytes = await page.pdf({
          format: "A4",
          printBackground: true,
          margin: { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" },
        });
        return Buffer.from(pdfBytes);
      } finally {
        await browser.close();
      }
    } catch (error) {
      logger.warn({ err: error }, "Puppeteer unavailable for payslip PDF; using deterministic PDF-1.4 generator");
      const summaryLines = [
        `${data.schoolName} — Payslip (${data.monthLabel})`,
        `Employee: ${data.employeeName} (${data.employeeId}) | Role: ${data.employeeRole}`,
        `Status: ${data.runStatus} | Ref: ${data.paymentReference}`,
        `Basic Pay: INR ${data.basicPay}`,
        `Gross Earnings: INR ${data.grossEarnings}`,
        `Statutory Deductions: INR ${data.statutoryDeductions}`,
        `Other Deductions: INR ${data.otherDeductions}`,
        `Net Payable: INR ${data.netPay}`,
      ];
      return buildMinimalPdfBuffer(summaryLines);
    }
  }
}
