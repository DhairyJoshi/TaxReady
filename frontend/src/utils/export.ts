import type { FilingCaseDetail } from "../types/api";
import { calculateTaxBreakdown, formatCurrency } from "./tax";

/** Escape RFC-4180 CSV fields while neutralizing spreadsheet formula-injection prefixes. */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replaceAll('"', '""')}"`;
  }
  return neutralized;
}

function csvRow(cells: unknown[]): string {
  return cells.map(escapeCsvCell).join(",");
}

export function buildFilingCsv(filing: FilingCaseDetail): string {
  const breakdown = calculateTaxBreakdown(filing.line_items);
  const docs = filing.documents ?? [];
  const rows: string[] = [
    csvRow(["Section", "Field / Category", "Details / Description", "Amount / Actor", "Status / Timestamp"]),
    csvRow(["Filing Summary", "Title", filing.title, formatCurrency(filing.estimated_tax), filing.status]),
    csvRow(["Filing Summary", "Tax Year", filing.tax_year, filing.client.name, filing.preparer.name]),
    csvRow(["Filing Summary", "Reviewer Notes", filing.reviewer_notes || "", "", filing.updated_at]),
    csvRow(["Tax Breakdown", "Total Income", "", formatCurrency(breakdown.totalIncome), ""]),
    csvRow(["Tax Breakdown", "Total Deductions", "", formatCurrency(breakdown.totalDeductions), ""]),
    csvRow(["Tax Breakdown", "Total Expenses", "", formatCurrency(breakdown.totalExpenses), ""]),
    csvRow(["Tax Breakdown", "Net Taxable", "", formatCurrency(breakdown.netTaxable), ""]),
    csvRow(["Tax Breakdown", "Tax Credits", "", formatCurrency(breakdown.totalCredits), ""]),
    csvRow(["Tax Breakdown", "Estimated Tax", "", formatCurrency(filing.estimated_tax), "22% bracket"]),
  ];

  for (const item of filing.line_items) {
    rows.push(
      csvRow([
        "Line Item",
        item.category,
        item.description,
        formatCurrency(item.amount),
        item.is_verified ? "Verified" : "Pending",
      ])
    );
  }

  for (const doc of docs) {
    rows.push(
      csvRow([
        "Document",
        doc.content_type,
        doc.original_name,
        doc.uploaded_by.name,
        doc.created_at,
      ])
    );
  }

  for (const entry of filing.audit_logs) {
    rows.push(
      csvRow([
        "Audit Log",
        entry.action,
        entry.previous_status ? `${entry.previous_status} -> ${entry.new_status}` : entry.new_status,
        entry.actor.name,
        entry.created_at,
      ])
    );
  }

  return rows.join("\r\n");
}

export function downloadFilingCsv(filing: FilingCaseDetail): void {
  const csvContent = `\uFEFF${buildFilingCsv(filing)}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const slug = filing.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug || "filing"}-${filing.tax_year}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
