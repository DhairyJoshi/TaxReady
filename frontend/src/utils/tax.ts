import type { LineItemCategory } from "../types/api";

export interface TaxCalculationItem {
  category: LineItemCategory;
  amount: string | number;
}

export interface TaxBreakdown {
  totalIncome: number;
  totalDeductions: number;
  totalExpenses: number;
  totalCredits: number;
  netTaxable: number;
  estimatedTax: number;
}

function toCents(raw: string | number): number {
  const num = typeof raw === "number" ? raw : Number.parseFloat(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.round(num * 100);
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Mirrors backend `compute_estimated_tax_from_items` using integer-cent math
 * so client-side live previews never suffer IEEE-754 floating-point drift.
 */
export function calculateTaxBreakdown(items: TaxCalculationItem[]): TaxBreakdown {
  let incomeCents = 0;
  let deductionCents = 0;
  let expenseCents = 0;
  let creditCents = 0;

  for (const item of items) {
    const cents = toCents(item.amount);
    switch (item.category) {
      case "INCOME":
        incomeCents += cents;
        break;
      case "DEDUCTION":
        deductionCents += cents;
        break;
      case "EXPENSE":
        expenseCents += cents;
        break;
      case "CREDIT":
        creditCents += cents;
        break;
    }
  }

  const netTaxableCents = Math.max(0, incomeCents - deductionCents - expenseCents);
  const grossTaxCents = Math.round(netTaxableCents * 0.22);
  const estimatedTaxCents = Math.max(0, grossTaxCents - creditCents);

  return {
    totalIncome: fromCents(incomeCents),
    totalDeductions: fromCents(deductionCents),
    totalExpenses: fromCents(expenseCents),
    totalCredits: fromCents(creditCents),
    netTaxable: fromCents(netTaxableCents),
    estimatedTax: fromCents(estimatedTaxCents),
  };
}

export function formatCurrency(value: string | number): string {
  const num = typeof value === "number" ? value : Number.parseFloat(value);
  const safe = Number.isFinite(num) ? num : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}
