import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { prorateMonthlyAmount, roundMoney, roundMoneyDecimal } from "../../lib/payroll-calculator";
import { safeRound, sumDecimals, toDecimal, toPaise, fromPaise } from "../../lib/money";

describe("Payroll Decimal Monetary Precision (Block B3 / B4)", () => {
  it("performs half-up rounding without IEEE-754 floating point drift", () => {
    // Classic JS float issue: 1.005 * 100 = 100.49999999999999 -> Math.round gives 100 instead of 101
    expect(roundMoney("1.005")).toBe(1.01);
    expect(roundMoney("2.675")).toBe(2.68);
    expect(roundMoney("19.994")).toBe(19.99);
    expect(roundMoneyDecimal("100.555").toFixed(2)).toBe("100.56");
    expect(safeRound("0.1", 2).add(safeRound("0.2", 2)).toFixed(2)).toBe("0.30");
  });

  it("sums Decimal values accurately for ledger balancing", () => {
    const net = toDecimal("28432.17");
    const deductions = toDecimal("3567.83");
    const gross = sumDecimals(net, deductions);
    expect(gross.toFixed(2)).toBe("32000.00");
    expect(toPaise(gross)).toBe(3200000);
    expect(fromPaise(3200000).toFixed(2)).toBe("32000.00");
  });

  it("prorates monthly amounts using exact Decimal division with half-up rounding", () => {
    expect(prorateMonthlyAmount(new Prisma.Decimal("30000.00"), 15, 30)).toBe(15000);
    expect(prorateMonthlyAmount("25000.00", "21.5", "26")).toBe(20673.08);
    expect(prorateMonthlyAmount("10000.00", 0, 26)).toBe(0);
    expect(prorateMonthlyAmount("10000.00", 30, 26)).toBe(10000);
  });
});
