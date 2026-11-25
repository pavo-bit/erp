export type StatutorySetting = {
  enabled: boolean;
  config?: Record<string, unknown>;
};

export type EmployeeStatutoryProfile = {
  pfCovered?: boolean;
  pfVoluntaryAboveCeiling?: boolean;
  esiCovered?: boolean;
  esiContinueForContributionPeriod?: boolean;
  tdsMonthlyAmount?: number;
};

export type StatutoryResult = {
  employeeDeductions: Record<string, number>;
  employerContributions: Record<string, number>;
  totalEmployeeDeductions: number;
  totalEmployerContributions: number;
};

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function prorateMonthlyAmount(
  monthlyAmount: number,
  payableUnits: number,
  scheduledUnits: number,
): number {
  if (scheduledUnits <= 0 || payableUnits <= 0) return 0;
  return roundMoney(monthlyAmount * Math.min(payableUnits, scheduledUnits) / scheduledUnits);
}

/**
 * Labour-code wage base: where Basic + DA is below half of remuneration,
 * the difference is added back for statutory wage calculations.
 * This helper does not decide which individual allowance is legally excludable;
 * schools must configure the employee's wage components and statutory coverage.
 */
export function statutoryWageBase(grossRemuneration: number, basicAndDa: number): number {
  return roundMoney(Math.max(0, basicAndDa, grossRemuneration * 0.5));
}

function settingNumber(setting: StatutorySetting | undefined, key: string, fallback: number): number {
  const value = Number(setting?.config?.[key]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function calculateOdishaProfessionalTax(monthlyGross: number, month: number): number {
  const projectedAnnualSalary = monthlyGross * 12;
  if (projectedAnnualSalary < 160000) return 0;
  if (projectedAnnualSalary < 300000) return 125;
  return month === 2 ? 300 : 200;
}

export function calculateStatutoryDeductions(input: {
  grossRemuneration: number;
  basicAndDa: number;
  month: number;
  profile?: EmployeeStatutoryProfile;
  settings: Record<string, StatutorySetting>;
}): StatutoryResult {
  const profile = input.profile ?? {};
  const deductions: Record<string, number> = {};
  const employer: Record<string, number> = {};

  const pf = input.settings.PF;
  if (pf?.enabled && profile.pfCovered === true) {
    const wageCeiling = settingNumber(pf, "wageCeiling", 25000);
    const wageBase = statutoryWageBase(input.grossRemuneration, input.basicAndDa);
    const pfBase = profile.pfVoluntaryAboveCeiling === true ? wageBase : Math.min(wageBase, wageCeiling);
    const employeeRate = settingNumber(pf, "employeeRatePercent", 12);
    const employerRate = settingNumber(pf, "employerRatePercent", 12);
    deductions.PF = roundMoney(pfBase * employeeRate / 100);
    employer.PF = roundMoney(pfBase * employerRate / 100);
  }

  const esi = input.settings.ESI;
  if (esi?.enabled && profile.esiCovered === true) {
    const wageCeiling = settingNumber(esi, "wageCeiling", 21000);
    const esiWageBase = statutoryWageBase(input.grossRemuneration, input.basicAndDa);
    const continues = profile.esiContinueForContributionPeriod === true;
    if (esiWageBase <= wageCeiling || continues) {
      const employeeRate = settingNumber(esi, "employeeRatePercent", 0.75);
      const employerRate = settingNumber(esi, "employerRatePercent", 3.25);
      deductions.ESI = roundMoney(esiWageBase * employeeRate / 100);
      employer.ESI = roundMoney(esiWageBase * employerRate / 100);
    }
  }

  const pt = input.settings.PT;
  if (pt?.enabled && String(pt.config?.stateCode ?? "").toUpperCase() === "ODISHA") {
    deductions.PT = calculateOdishaProfessionalTax(input.grossRemuneration, input.month);
  }

  const tds = input.settings.TDS;
  const declaredTds = Number(profile.tdsMonthlyAmount ?? 0);
  if (tds?.enabled && Number.isFinite(declaredTds) && declaredTds > 0) {
    // TDS is a reviewed monthly withholding instruction, not a guessed flat rate.
    deductions.TDS = roundMoney(declaredTds);
  }

  return {
    employeeDeductions: deductions,
    employerContributions: employer,
    totalEmployeeDeductions: roundMoney(Object.values(deductions).reduce((sum, value) => sum + value, 0)),
    totalEmployerContributions: roundMoney(Object.values(employer).reduce((sum, value) => sum + value, 0)),
  };
}
