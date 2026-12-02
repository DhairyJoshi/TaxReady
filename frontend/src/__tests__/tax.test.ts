import { describe, expect, it } from "vitest";
import { calculateTaxBreakdown, formatCurrency } from "../utils/tax";

describe("calculateTaxBreakdown", () => {
  it("computes net taxable and estimated tax using exact integer-cent math", () => {
    const result = calculateTaxBreakdown([
      { category: "INCOME", amount: "100000.10" },
      { category: "INCOME", amount: "200.20" },
      { category: "DEDUCTION", amount: "20000.00" },
      { category: "EXPENSE", amount: "10200.30" },
      { category: "CREDIT", amount: "1500.00" },
    ]);

    expect(result.totalIncome).toBe(100200.3);
    expect(result.totalDeductions).toBe(20000);
    expect(result.totalExpenses).toBe(10200.3);
    expect(result.totalCredits).toBe(1500);
    expect(result.netTaxable).toBe(70000);
    expect(result.estimatedTax).toBe(13900);
  });

  it("floors net taxable and estimated tax at zero when deductions or credits exceed liabilities", () => {
    const result = calculateTaxBreakdown([
      { category: "INCOME", amount: 5000 },
      { category: "DEDUCTION", amount: 12000 },
      { category: "CREDIT", amount: 500 },
    ]);

    expect(result.netTaxable).toBe(0);
    expect(result.estimatedTax).toBe(0);
    expect(formatCurrency(result.estimatedTax)).toBe("$0.00");
  });
});
