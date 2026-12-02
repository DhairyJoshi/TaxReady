import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { CaseWorkspacePage } from "../pages/CaseWorkspacePage";
import { createAppStore } from "../store";
import { setCredentials } from "../store/authSlice";
import { filingsApi } from "../store/api/filingsApi";
import { pushLiveNotification } from "../store/notificationsSlice";
import type { FilingCaseDetail } from "../types/api";

afterEach(() => {
  cleanup();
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

const workspaceCase: FilingCaseDetail = {
  id: "case-1",
  preparer: preparerUser,
  client: clientUser,
  tax_year: 2025,
  title: "2025 Schedule C Filing",
  status: "IN_REVIEW",
  estimated_tax: "15400.00",
  reviewer_notes: "Checking home office utility allocation.",
  line_items: [
    {
      id: "item-1",
      filing_case_id: "case-1",
      category: "INCOME",
      description: "Consulting Revenue",
      amount: "90000.00",
      is_verified: true,
      created_at: "2026-01-01T00:00:00Z",
    },
  ],
  audit_logs: [
    {
      id: "log-1",
      filing_case_id: "case-1",
      actor: preparerUser,
      action: "STATUS_CHANGED",
      previous_status: "SUBMITTED",
      new_status: "IN_REVIEW",
      created_at: "2026-01-02T10:00:00Z",
    },
  ],
  updated_at: "2026-01-02T10:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};

describe("CaseWorkspacePage role controls and audit drawer", () => {
  it("renders verification checkboxes and review actions for PREPARER and read-only view for CLIENT", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(setCredentials({ user: preparerUser, access: "t", refresh: "r" }));
    await store.dispatch(filingsApi.util.upsertQueryData("getFilingById", "case-1", workspaceCase));

    const { rerender } = render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/filings/case-1"]}>
          <Routes>
            <Route path="/filings/:id" element={<CaseWorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByRole("checkbox", { name: /Verify Consulting Revenue/i })).toBeChecked();
    expect(screen.getByRole("button", { name: /Request Changes/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mark as Filed/i })).toBeInTheDocument();
    expect(screen.getByText(/Audit Activity Timeline/i)).toBeInTheDocument();

    store.dispatch(setCredentials({ user: clientUser, access: "t", refresh: "r" }));
    rerender(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/filings/case-1"]}>
          <Routes>
            <Route path="/filings/:id" element={<CaseWorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mark as Filed/i })).not.toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();

    // Live WebSocket notification banner displays for client viewing this case and dismisses cleanly
    act(() => {
      store.dispatch(
        pushLiveNotification({
          type: "FILING_UPDATED",
          event: "STATUS_CHANGED",
          case_id: "case-1",
          title: "2025 Schedule C Filing",
          previous_status: "IN_REVIEW",
          new_status: "CHANGES_REQUESTED",
          reviewer_notes: "Attach receipts",
          actor_id: preparerUser.id,
          actor_name: preparerUser.name,
          timestamp: "2026-01-02T10:05:00Z",
        })
      );
    });
    expect(await screen.findByTestId("case-live-update-banner")).toHaveTextContent(
      /updated stage to CHANGES REQUESTED/i
    );
    fireEvent.click(screen.getByRole("button", { name: /Dismiss case update/i }));
    expect(screen.queryByTestId("case-live-update-banner")).not.toBeInTheDocument();
    expect(store.getState().notifications.unreadCount).toBe(0);
  });
});
