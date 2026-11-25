import { describe, expect, it } from "vitest";
import {
  calculateOdishaProfessionalTax,
  calculateStatutoryDeductions,
  prorateMonthlyAmount,
  statutoryWageBase,
} from "../../lib/payroll-calculator";

describe("payroll calculation helpers", () => {
  it("uses scheduled calendar units rather than a fixed 22-day divisor", () => {
    expect(prorateMonthlyAmount(30000, 20, 24)).toBe(25000);
    expect(prorateMonthlyAmount(30000, 0, 24)).toBe(0);
  });

  it("adds back the remuneration shortfall when Basic plus DA is below half", () => {
    expect(statutoryWageBase(40000, 16000)).toBe(20000);
    expect(statutoryWageBase(40000, 24000)).toBe(24000);
  });

  it("applies Odisha professional tax tiers and February special amount", () => {
    expect(calculateOdishaProfessionalTax(12000, 1)).toBe(0);
    expect(calculateOdishaProfessionalTax(20000, 1)).toBe(125);
    expect(calculateOdishaProfessionalTax(30000, 1)).toBe(200);
    expect(calculateOdishaProfessionalTax(30000, 2)).toBe(300);
  });

  it("keeps PF and ESI employer contributions out of employee take-home deductions", () => {
    const result = calculateStatutoryDeductions({
      grossRemuneration: 30000,
      basicAndDa: 15000,
      month: 11,
      profile: { pfCovered: true, esiCovered: true },
      settings: {
        PF: { enabled: true },
        ESI: { enabled: true },
      },
    });
    expect(result.employeeDeductions.PF).toBe(1800);
    expect(result.employerContributions.PF).toBe(1800);
    expect(result.employeeDeductions.ESI).toBe(112.5);
    expect(result.employerContributions.ESI).toBe(487.5);
    expect(result.totalEmployerContributions).toBe(2287.5);
  });

  it("tests ESI ceiling and contribution on statutory wage base, not gross pay", () => {
    const result = calculateStatutoryDeductions({
      grossRemuneration: 40000,
      basicAndDa: 15000,
      month: 11,
      profile: { esiCovered: true },
      settings: { ESI: { enabled: true } },
    });
    expect(result.employeeDeductions.ESI).toBe(150);
    expect(result.employerContributions.ESI).toBe(650);

    const aboveCeiling = calculateStatutoryDeductions({
      grossRemuneration: 45000,
      basicAndDa: 30000,
      month: 11,
      profile: { esiCovered: true },
      settings: { ESI: { enabled: true } },
    });
    expect(aboveCeiling.employeeDeductions.ESI).toBeUndefined();
  });

  it("does not infer statutory coverage when employee flags are absent", () => {
    const result = calculateStatutoryDeductions({
      grossRemuneration: 18000,
      basicAndDa: 10000,
      month: 1,
      settings: {
        PF: { enabled: true },
        ESI: { enabled: true },
        PT: { enabled: true, config: { stateCode: "ODISHA" } },
        TDS: { enabled: true },
      },
    });
    expect(result.totalEmployeeDeductions).toBe(0);
  });

  it("uses only an approved monthly TDS instruction", () => {
    const result = calculateStatutoryDeductions({
      grossRemuneration: 50000,
      basicAndDa: 25000,
      month: 11,
      profile: { tdsMonthlyAmount: 2500 },
      settings: { TDS: { enabled: true } },
    });
    expect(result.employeeDeductions.TDS).toBe(2500);
  });
});
