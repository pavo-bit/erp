import { Prisma } from "@prisma/client";
import { DecimalValue, safeRound, sumDecimals, toDecimal } from "./money";

export type StatutorySetting = {
  enabled: boolean;
  config?: Record<string, unknown>;
  version?: number;
  effectiveFrom?: string;
};

export type EmployeeStatutoryProfile = {
  pfCovered?: boolean;
  pfVoluntaryAboveCeiling?: boolean;
  esiCovered?: boolean;
  esiContinueForContributionPeriod?: boolean;
  ptCovered?: boolean;
  tdsMonthlyAmount?: number | string;
};

export type WageClassification =
  | "BASIC_OR_DA"
  | "STATUTORY_INCLUDED"
  | "STATUTORY_EXCLUDED"
  | "ALLOWANCE"
  | "REIMBURSEMENT"
  | "VARIABLE"
  | "EMPLOYER_CONTRIBUTION"
  | "MANUAL_REVIEW";

export const VALID_WAGE_CLASSIFICATIONS: readonly WageClassification[] = [
  "BASIC_OR_DA",
  "STATUTORY_INCLUDED",
  "STATUTORY_EXCLUDED",
  "ALLOWANCE",
  "REIMBURSEMENT",
  "VARIABLE",
  "EMPLOYER_CONTRIBUTION",
  "MANUAL_REVIEW",
] as const;

export type ClassifiedComponentInput = {
  code: string;
  kind: "EARNING" | "DEDUCTION" | string;
  amount: DecimalValue;
  statutoryClassification?: WageClassification | string | null;
};

export type WageClassificationSummary = {
  basicAndDa: number;
  statutoryIncluded: number;
  allowances: number;
  reimbursements: number;
  variablePay: number;
  statutoryExcluded: number;
  employerContributions: number;
  remunerationForWageBase: number;
  allowanceAddBack: number;
  statutoryWageBase: number;
  hasManualReviewComponents: boolean;
};

export type StatutoryResult = {
  employeeDeductions: Record<string, number>;
  employerContributions: Record<string, number>;
  totalEmployeeDeductions: number;
  totalEmployerContributions: number;
  wageBaseUsed: number;
  requiresComplianceReview: boolean;
};

export function roundMoneyDecimal(value: DecimalValue): Prisma.Decimal {
  return safeRound(value, 2);
}

export function roundMoney(value: DecimalValue): number {
  if (typeof value === "number" && !Number.isFinite(value)) return 0;
  return roundMoneyDecimal(value).toNumber();
}

export function prorateMonthlyAmount(
  monthlyAmount: DecimalValue,
  payableUnits: DecimalValue,
  scheduledUnits: DecimalValue,
): number {
  const scheduled = toDecimal(scheduledUnits);
  const payable = toDecimal(payableUnits);
  if (scheduled.lte(0) || payable.lte(0)) return 0;
  const effectiveUnits = Prisma.Decimal.min(payable, scheduled);
  return roundMoneyDecimal(toDecimal(monthlyAmount).mul(effectiveUnits).div(scheduled)).toNumber();
}

/**
 * Social Security Code 50% allowance rule:
 * Where Basic + DA + statutory included wages are below 50% of remuneration,
 * the excess allowance beyond 50% is added back to the statutory wage base.
 */
export function statutoryWageBase(
  grossRemuneration: DecimalValue,
  basicAndDa: DecimalValue,
): number {
  const halfGross = toDecimal(grossRemuneration).mul(new Prisma.Decimal("0.5"));
  const base = Prisma.Decimal.max(new Prisma.Decimal(0), toDecimal(basicAndDa), halfGross);
  return roundMoneyDecimal(base).toNumber();
}

export function inferWageClassification(
  code: string,
  explicit?: string | null,
): WageClassification {
  const normalizedExplicit = String(explicit ?? "").trim().toUpperCase();
  if ((VALID_WAGE_CLASSIFICATIONS as readonly string[]).includes(normalizedExplicit)) {
    return normalizedExplicit as WageClassification;
  }
  const upperCode = String(code ?? "").trim().toUpperCase();
  if (upperCode === "BASIC" || upperCode === "DA") return "BASIC_OR_DA";
  if (upperCode.includes("REIMB")) return "REIMBURSEMENT";
  if (upperCode === "BONUS" || upperCode === "INCENTIVE" || upperCode === "VARIABLE") return "VARIABLE";
  return "ALLOWANCE";
}

/**
 * Component-aware wage classification engine.
 * Separates statutory wages, allowances, reimbursements, variable pay, and employer contributions,
 * and computes the exact 50% Social Security Code allowance add-back using Decimal arithmetic.
 */
export function classifyWageComponents(
  earnedBasicPay: DecimalValue,
  components: ClassifiedComponentInput[],
): WageClassificationSummary {
  let basicAndDa = toDecimal(earnedBasicPay);
  let statutoryIncluded = new Prisma.Decimal(0);
  let allowances = new Prisma.Decimal(0);
  let reimbursements = new Prisma.Decimal(0);
  let variablePay = new Prisma.Decimal(0);
  let statutoryExcluded = new Prisma.Decimal(0);
  let employerContributions = new Prisma.Decimal(0);
  let hasManualReviewComponents = false;

  for (const component of components) {
    if (String(component.kind).toUpperCase() !== "EARNING") continue;
    const amt = toDecimal(component.amount);
    if (amt.lte(0)) continue;

    const classification = inferWageClassification(component.code, component.statutoryClassification);
    switch (classification) {
      case "BASIC_OR_DA":
        basicAndDa = basicAndDa.add(amt);
        break;
      case "STATUTORY_INCLUDED":
        statutoryIncluded = statutoryIncluded.add(amt);
        break;
      case "STATUTORY_EXCLUDED":
        statutoryExcluded = statutoryExcluded.add(amt);
        break;
      case "REIMBURSEMENT":
        reimbursements = reimbursements.add(amt);
        break;
      case "VARIABLE":
        variablePay = variablePay.add(amt);
        break;
      case "EMPLOYER_CONTRIBUTION":
        employerContributions = employerContributions.add(amt);
        break;
      case "MANUAL_REVIEW":
        hasManualReviewComponents = true;
        allowances = allowances.add(amt);
        break;
      case "ALLOWANCE":
      default:
        allowances = allowances.add(amt);
        break;
    }
  }

  const includedCore = basicAndDa.add(statutoryIncluded);
  const remunerationForWageBase = includedCore.add(allowances).add(variablePay);
  const halfRemuneration = remunerationForWageBase.mul(new Prisma.Decimal("0.5"));
  const allowanceAddBack = halfRemuneration.gt(includedCore)
    ? halfRemuneration.sub(includedCore)
    : new Prisma.Decimal(0);
  const wageBase = Prisma.Decimal.max(new Prisma.Decimal(0), includedCore.add(allowanceAddBack));

  return {
    basicAndDa: roundMoneyDecimal(basicAndDa).toNumber(),
    statutoryIncluded: roundMoneyDecimal(statutoryIncluded).toNumber(),
    allowances: roundMoneyDecimal(allowances).toNumber(),
    reimbursements: roundMoneyDecimal(reimbursements).toNumber(),
    variablePay: roundMoneyDecimal(variablePay).toNumber(),
    statutoryExcluded: roundMoneyDecimal(statutoryExcluded).toNumber(),
    employerContributions: roundMoneyDecimal(employerContributions).toNumber(),
    remunerationForWageBase: roundMoneyDecimal(remunerationForWageBase).toNumber(),
    allowanceAddBack: roundMoneyDecimal(allowanceAddBack).toNumber(),
    statutoryWageBase: roundMoneyDecimal(wageBase).toNumber(),
    hasManualReviewComponents,
  };
}

/**
 * ESIC Contribution Period resolver:
 * - April 1 to September 30 (months 4..9)
 * - October 1 to March 31 (months 10..12 and 1..3)
 */
export function getEsiContributionPeriod(
  month: number,
  year: number,
): { periodKey: string; monthsInSamePeriodBeforeCurrent: Array<{ month: number; year: number }> } {
  if (month >= 4 && month <= 9) {
    const prior: Array<{ month: number; year: number }> = [];
    for (let m = 4; m < month; m += 1) prior.push({ month: m, year });
    return { periodKey: `APR_SEP_${year}`, monthsInSamePeriodBeforeCurrent: prior };
  }
  const startYear = month >= 10 ? year : year - 1;
  const endYear = startYear + 1;
  const sequence = [
    { month: 10, year: startYear },
    { month: 11, year: startYear },
    { month: 12, year: startYear },
    { month: 1, year: endYear },
    { month: 2, year: endYear },
    { month: 3, year: endYear },
  ];
  const currentIdx = sequence.findIndex((entry) => entry.month === month && entry.year === year);
  return {
    periodKey: `OCT_MAR_${startYear}_${endYear}`,
    monthsInSamePeriodBeforeCurrent: currentIdx > 0 ? sequence.slice(0, currentIdx) : [],
  };
}

function settingDecimal(setting: StatutorySetting | undefined, key: string, fallback: string): Prisma.Decimal {
  const raw = setting?.config?.[key];
  if (raw === undefined || raw === null || raw === "") return new Prisma.Decimal(fallback);
  try {
    const dec = new Prisma.Decimal(String(raw));
    return dec.gte(0) ? dec : new Prisma.Decimal(fallback);
  } catch {
    return new Prisma.Decimal(fallback);
  }
}

export function calculateOdishaProfessionalTax(monthlyGross: DecimalValue, month: number): number {
  const projectedAnnualSalary = toDecimal(monthlyGross).mul(12);
  if (projectedAnnualSalary.lt(160000)) return 0;
  if (projectedAnnualSalary.lt(300000)) return 125;
  return month === 2 ? 300 : 200;
}

export function calculateStatutoryDeductions(input: {
  grossRemuneration: DecimalValue;
  basicAndDa: DecimalValue;
  month: number;
  profile?: EmployeeStatutoryProfile;
  settings: Record<string, StatutorySetting>;
  wageSummary?: WageClassificationSummary;
  esiPeriodEligible?: boolean;
}): StatutoryResult {
  const profile = input.profile ?? {};
  const deductions: Record<string, number> = {};
  const employer: Record<string, number> = {};
  const requiresComplianceReview = Boolean(input.wageSummary?.hasManualReviewComponents);

  const wageBase = input.wageSummary
    ? toDecimal(input.wageSummary.statutoryWageBase)
    : toDecimal(statutoryWageBase(input.grossRemuneration, input.basicAndDa));

  const pf = input.settings.PF;
  if (!requiresComplianceReview && pf?.enabled && profile.pfCovered === true) {
    const wageCeiling = settingDecimal(pf, "wageCeiling", "25000");
    const pfBase = profile.pfVoluntaryAboveCeiling === true
      ? wageBase
      : Prisma.Decimal.min(wageBase, wageCeiling);
    const employeeRate = settingDecimal(pf, "employeeRatePercent", "12");
    const employerRate = settingDecimal(pf, "employerRatePercent", "12");
    deductions.PF = roundMoneyDecimal(pfBase.mul(employeeRate).div(100)).toNumber();
    employer.PF = roundMoneyDecimal(pfBase.mul(employerRate).div(100)).toNumber();
  }

  const esi = input.settings.ESI;
  if (!requiresComplianceReview && esi?.enabled && profile.esiCovered === true) {
    const wageCeiling = settingDecimal(esi, "wageCeiling", "21000");
    const continues = input.esiPeriodEligible === true || profile.esiContinueForContributionPeriod === true;
    if (wageBase.lte(wageCeiling) || continues) {
      const employeeRate = settingDecimal(esi, "employeeRatePercent", "0.75");
      const employerRate = settingDecimal(esi, "employerRatePercent", "3.25");
      deductions.ESI = roundMoneyDecimal(wageBase.mul(employeeRate).div(100)).toNumber();
      employer.ESI = roundMoneyDecimal(wageBase.mul(employerRate).div(100)).toNumber();
    }
  }

  const pt = input.settings.PT;
  if (!requiresComplianceReview && pt?.enabled && profile.ptCovered === true && String(pt.config?.stateCode ?? "").toUpperCase() === "ODISHA") {
    deductions.PT = calculateOdishaProfessionalTax(input.grossRemuneration, input.month);
  }

  const tds = input.settings.TDS;
  const declaredTds = toDecimal(profile.tdsMonthlyAmount ?? 0);
  if (tds?.enabled && declaredTds.gt(0)) {
    deductions.TDS = roundMoneyDecimal(declaredTds).toNumber();
  }

  const totalEmpDed = roundMoneyDecimal(sumDecimals(...Object.values(deductions))).toNumber();
  const totalErContrib = roundMoneyDecimal(sumDecimals(...Object.values(employer))).toNumber();

  return {
    employeeDeductions: deductions,
    employerContributions: employer,
    totalEmployeeDeductions: totalEmpDed,
    totalEmployerContributions: totalErContrib,
    wageBaseUsed: roundMoneyDecimal(wageBase).toNumber(),
    requiresComplianceReview,
  };
}
