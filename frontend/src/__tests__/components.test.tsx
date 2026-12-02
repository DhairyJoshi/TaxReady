import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataTable, type DataTableColumn } from "../components/ui/DataTable";
import { StatusBadge } from "../components/ui/StatusBadge";
import { TaxReadyLogo } from "../components/ui/TaxReadyLogo";
import { WizardStepper } from "../components/ui/WizardStepper";
import type { FilingStatus } from "../types/api";

afterEach(() => {
  cleanup();
});

describe("StatusBadge", () => {
  it("renders human-readable labels for all filing statuses", () => {
    const statuses: FilingStatus[] = [
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "CHANGES_REQUESTED",
      "FILED",
    ];
    for (const status of statuses) {
      const { unmount } = render(<StatusBadge status={status} />);
      expect(screen.getByTestId("status-badge")).toBeInTheDocument();
      unmount();
    }
  });
});

describe("WizardStepper", () => {
  it("highlights active step and triggers click only on completed steps", () => {
    const onSelect = vi.fn();
    render(
      <WizardStepper
        steps={["Filing Details", "Line Items", "Review & Submit"]}
        currentStep={1}
        onStepClick={onSelect}
      />
    );

    const step1 = screen.getByRole("button", { name: /Filing Details/i });
    const step3 = screen.getByRole("button", { name: /Review & Submit/i });
    expect(step3).toBeDisabled();
    fireEvent.click(step1);
    expect(onSelect).toHaveBeenCalledWith(0);
  });
});

describe("DataTable", () => {
  interface Row {
    id: string;
    name: string;
  }
  const columns: DataTableColumn<Row>[] = [
    { key: "name", header: "Name", render: (row) => row.name },
  ];

  it("renders skeleton rows while loading and pagination boundaries cleanly", () => {
    const { rerender } = render(
      <DataTable
        columns={columns}
        data={[]}
        rowKey={(r) => r.id}
        isLoading
        page={1}
        totalCount={0}
        pageSize={10}
        onPageChange={vi.fn()}
      />
    );
    expect(screen.getAllByTestId("table-skeleton-row").length).toBeGreaterThan(0);

    const onPageChange = vi.fn();
    rerender(
      <DataTable
        columns={columns}
        data={[{ id: "1", name: "2025 Return" }]}
        rowKey={(r) => r.id}
        isLoading={false}
        page={1}
        totalCount={15}
        pageSize={10}
        onPageChange={onPageChange}
      />
    );
    expect(screen.getByText("2025 Return")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Previous/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

describe("TaxReadyLogo", () => {
  it("renders brand wordmark and supports icon-only mode", () => {
    const { rerender } = render(<TaxReadyLogo />);
    expect(screen.getByTestId("taxready-logo")).toHaveTextContent("TaxReady");

    rerender(<TaxReadyLogo showWordmark={false} />);
    expect(screen.getByTestId("taxready-logo")).not.toHaveTextContent("TaxReady");
  });
});
