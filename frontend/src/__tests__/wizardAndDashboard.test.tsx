import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "../pages/DashboardPage";
import { SubmissionWizardPage } from "../pages/SubmissionWizardPage";
import { createAppStore } from "../store";
import { setCredentials } from "../store/authSlice";
import { filingsApi } from "../store/api/filingsApi";
import type { DashboardMetrics, FilingCaseDetail, PaginatedFilingsResponse } from "../types/api";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const clientUser = {
  id: "client-1",
  name: "Jordan Rivera",
  email: "client@taxready.demo",
  role: "CLIENT" as const,
  created_at: "2026-01-01T00:00:00Z",
};

const preparerUser = {
  id: "prep-1",
  name: "Elena Vance",
  email: "preparer@taxready.demo",
  role: "PREPARER" as const,
  created_at: "2026-01-01T00:00:00Z",
};

const sampleCase: FilingCaseDetail = {
  id: "case-1",
  preparer: preparerUser,
  client: clientUser,
  tax_year: 2025,
  title: "2025 Personal Return",
  status: "DRAFT",
  estimated_tax: "17600.00",
  reviewer_notes: "",
  line_items: [
    {
      id: "item-1",
      filing_case_id: "case-1",
      category: "INCOME",
      description: "W-2 Salary",
      amount: "100000.00",
      is_verified: false,
      created_at: "2026-01-01T00:00:00Z",
    },
    {
      id: "item-2",
      filing_case_id: "case-1",
      category: "DEDUCTION",
      description: "IRA",
      amount: "20000.00",
      is_verified: false,
      created_at: "2026-01-01T00:00:00Z",
    },
  ],
  audit_logs: [],
  updated_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};

describe("DashboardPage role-adaptive rendering", () => {
  it("shows preparer batch reminder & create actions only for PREPARER role", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(setCredentials({ user: preparerUser, access: "t", refresh: "r" }));

    const metrics: DashboardMetrics = {
      total_cases: 3,
      counts_by_status: {
        DRAFT: 1,
        SUBMITTED: 1,
        IN_REVIEW: 0,
        CHANGES_REQUESTED: 1,
        FILED: 0,
      },
      pending_review_count: 1,
      changes_requested_count: 1,
      filed_count: 0,
      total_verified_deductions: "7000.00",
      cached_at: "2026-01-01T00:00:00Z",
    };
    const filings: PaginatedFilingsResponse = {
      count: 0,
      next: null,
      previous: null,
      results: [],
    };
    await store.dispatch(filingsApi.util.upsertQueryData("getDashboardMetrics", undefined, metrics));
    await store.dispatch(filingsApi.util.upsertQueryData("getFilings", { page: 1, page_size: 10 }, filings));
    await store.dispatch(filingsApi.util.upsertQueryData("getClients", undefined, [clientUser]));

    const { rerender } = render(
      <Provider store={store}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByRole("button", { name: /Send Batch Reminders/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New Filing Case/i })).toBeInTheDocument();

    store.dispatch(setCredentials({ user: clientUser, access: "t", refresh: "r" }));
    rerender(
      <Provider store={store}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </Provider>
    );

    expect(screen.queryByRole("button", { name: /Send Batch Reminders/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New Filing Case/i })).not.toBeInTheDocument();
  });
});

describe("SubmissionWizardPage multi-step validation and live math", () => {
  it("validates Step 1 title and displays live tax breakdown on Step 2", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(setCredentials({ user: clientUser, access: "t", refresh: "r" }));
    await store.dispatch(filingsApi.util.upsertQueryData("getFilingById", "case-1", sampleCase));

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/filings/case-1/wizard"]}>
          <Routes>
            <Route path="/filings/:id/wizard" element={<SubmissionWizardPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    const titleInput = screen.getByLabelText(/Filing Title/i);
    fireEvent.change(titleInput, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /Continue to Line Items/i }));
    expect(screen.getByText(/Please enter a filing title/i)).toBeInTheDocument();

    fireEvent.change(titleInput, { target: { value: "2025 Personal Return" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue to Line Items/i }));

    expect(screen.getByText(/Live Tax Calculation/i)).toBeInTheDocument();
    expect(screen.getByText("$80,000.00")).toBeInTheDocument();
    expect(screen.getByText("$17,600.00")).toBeInTheDocument();

    // Category pill selector and inline edit controls render cleanly in Step 2
    expect(screen.getByRole("radiogroup", { name: /Line item category/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Edit W-2 Salary/i }));
    expect(screen.getByLabelText(/Edit description/i)).toHaveValue("W-2 Salary");
    fireEvent.click(screen.getByRole("button", { name: /Cancel item edit/i }));

    fireEvent.click(screen.getByRole("button", { name: /Review summary/i }));
    expect(screen.getByRole("heading", { name: /Step 3: Review summary and submit/i })).toBeInTheDocument();
    expect(screen.getByText("W-2 Salary")).toBeInTheDocument();
    expect(screen.getByText("IRA")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit filing for review/i })).toBeEnabled();
  });
});
