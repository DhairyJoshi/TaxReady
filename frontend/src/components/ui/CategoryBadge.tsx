import type { LineItemCategory } from "../../types/api";

const CATEGORY_STYLES: Record<LineItemCategory, { label: string; classes: string }> = {
  INCOME: {
    label: "Income",
    classes: "border-accent-border bg-accent-subtle text-accent",
  },
  DEDUCTION: {
    label: "Deduction",
    classes: "border-success-border bg-success-bg text-success-text",
  },
  EXPENSE: {
    label: "Expense",
    classes: "border-warning-border bg-warning-bg text-warning-text",
  },
  CREDIT: {
    label: "Credit",
    classes: "border-accent-border bg-info-soft-bg text-info-soft-text",
  },
};

/** Consistent pill badge for INCOME, DEDUCTION, EXPENSE, and CREDIT line items. */
export function CategoryBadge({ category }: { category: LineItemCategory }) {
  const cfg = CATEGORY_STYLES[category] ?? {
    label: category,
    classes: "border-line bg-subtle text-body",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}
