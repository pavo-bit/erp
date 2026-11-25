import { describe, expect, it } from "vitest";
import {
  calculateStatutoryDeductions,
  classifyWageComponents,
  getEsiContributionPeriod,
} from "../../lib/payroll-calculator";

describe("Payroll Component-Aware Wage Classification & Statutory Rules (Block B3 / B4)", () => {
  it("excludes reimbursements and employer contributions from statutory wage base", () => {
    const summary = classifyWageComponents(15000, [
      { code: "HRA", kind: "EARNING", amount: 5000, statutoryClassification: "ALLOWANCE" },
      { code: "FUEL_REIMB", kind: "EARNING", amount: 4000, statutoryClassification: "REIMBURSEMENT" },
      { code: "ER_PF", kind: "EARNING", amount: 1800, statutoryClassification: "EMPLOYER_CONTRIBUTION" },
    ]);

    expect(summary.basicAndDa).toBe(15000);
    expect(summary.reimbursements).toBe(4000);
    expect(summary.employerContributions).toBe(1800);
    // Remuneration for wage base = 15000 + 5000 = 20000; 50% = 10000 <= 15000 -> no add-back
    expect(summary.remunerationForWageBase).toBe(20000);
    expect(summary.allowanceAddBack).toBe(0);
    expect(summary.statutoryWageBase).toBe(15000);
  });

  it("applies 50% Social Security Code allowance add-back when allowances exceed 50%", () => {
    const summary = classifyWageComponents(12000, [
      { code: "HRA", kind: "EARNING", amount: 10000, statutoryClassification: "ALLOWANCE" },
      { code: "SPECIAL", kind: "EARNING", amount: 8000, statutoryClassification: "ALLOWANCE" },
    ]);

    // Total remuneration = 30000; 50% = 15000; Basic = 12000 -> add-back = 3000
    expect(summary.remunerationForWageBase).toBe(30000);
    expect(summary.allowanceAddBack).toBe(3000);
    expect(summary.statutoryWageBase).toBe(15000);
  });

  it("respects PF 25,000 ceiling and ESI 21,000 ceiling boundaries", () => {
    const atCeiling = calculateStatutoryDeductions({
      grossRemuneration: 25000,
      basicAndDa: 25000,
      month: 11,
      profile: { pfCovered: true, esiCovered: true },
      settings: { PF: { enabled: true }, ESI: { enabled: true } },
    });
    expect(atCeiling.employeeDeductions.PF).toBe(3000); // 12% of 25000
    expect(atCeiling.employeeDeductions.ESI).toBeUndefined(); // 25000 > 21000

    const esiAtBoundary = calculateStatutoryDeductions({
      grossRemuneration: 21000,
      basicAndDa: 21000,
      month: 11,
      profile: { esiCovered: true },
      settings: { ESI: { enabled: true } },
    });
    expect(esiAtBoundary.employeeDeductions.ESI).toBe(157.5); // 0.75% of 21000
    expect(esiAtBoundary.employerContributions.ESI).toBe(682.5); // 3.25% of 21000
  });

  it("continues ESI contribution when employee was eligible earlier in same contribution period", () => {
    const period = getEsiContributionPeriod(12, 2026);
    expect(period.periodKey).toBe("OCT_MAR_2026_2027");
    expect(period.monthsInSamePeriodBeforeCurrent).toEqual([
      { month: 10, year: 2026 },
      { month: 11, year: 2026 },
    ]);

    const res = calculateStatutoryDeductions({
      grossRemuneration: 24000,
      basicAndDa: 24000,
      month: 12,
      profile: { esiCovered: true },
      settings: { ESI: { enabled: true } },
      esiPeriodEligible: true,
    });
    expect(res.employeeDeductions.ESI).toBe(180); // 0.75% of 24000
    expect(res.employerContributions.ESI).toBe(780); // 3.25% of 24000
  });

  it("keeps statutory deductions disabled when any component requires manual compliance review", () => {
    const summary = classifyWageComponents(18000, [
      { code: "UNCLASSIFIED_ALLOW", kind: "EARNING", amount: 5000, statutoryClassification: "MANUAL_REVIEW" },
    ]);
    expect(summary.hasManualReviewComponents).toBe(true);

    const res = calculateStatutoryDeductions({
      grossRemuneration: 23000,
      basicAndDa: 18000,
      month: 11,
      profile: { pfCovered: true, esiCovered: true, ptCovered: true },
      settings: {
        PF: { enabled: true },
        ESI: { enabled: true },
        PT: { enabled: true, config: { stateCode: "ODISHA" } },
      },
      wageSummary: summary,
    });
    expect(res.requiresComplianceReview).toBe(true);
    expect(res.totalEmployeeDeductions).toBe(0);
  });
});
