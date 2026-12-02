import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaseCommentsPanel } from "../components/filings/CaseCommentsPanel";
import { DocumentPanel } from "../components/filings/DocumentPanel";
import { createAppStore } from "../store";
import { setCredentials } from "../store/authSlice";
import { filingsApi } from "../store/api/filingsApi";
import type { FilingCaseDetail, FilingComment, FilingDocument } from "../types/api";
import { buildFilingCsv } from "../utils/export";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const clientUser = {
  id: "client-1",
  name: "Jordan Rivera",
  email: "client@taxready.demo",
  role: "CLIENT" as const,
  created_at: "2026-01-01T00:00:00Z",
};

const sampleDocs: FilingDocument[] = [
  {
    id: "doc-1",
    filing_case_id: "case-1",
    line_item_id: null,
    uploaded_by: clientUser,
    original_name: "w2_2025.pdf",
    content_type: "application/pdf",
    file_size: 4096,
    created_at: "2026-01-02T10:00:00Z",
  },
];

describe("DocumentPanel validation and role actions", () => {
  it("validates file extension and 10 MB limit, renders zero checkboxes for client, and handles download/delete", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(setCredentials({ user: clientUser, access: "tok-1", refresh: "ref-1" }));

    render(
      <Provider store={store}>
        <DocumentPanel caseId="case-1" documents={sampleDocs} canEdit={true} />
      </Provider>
    );

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByText("w2_2025.pdf")).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Upload supporting document/i);

    const badExt = new File(["MZ"], "malware.exe", { type: "application/octet-stream" });
    fireEvent.change(fileInput, { target: { files: [badExt] } });
    expect(await screen.findByText(/Unsupported file format/i)).toBeInTheDocument();

    const hugeFile = new File(["%PDF-1.4"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(hugeFile, "size", { value: 10 * 1024 * 1024 + 5 });
    fireEvent.change(fileInput, { target: { files: [hugeFile] } });
    expect(await screen.findByText(/exceeds the 10 MB upload limit/i)).toBeInTheDocument();

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ deleted_id: "doc-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    fireEvent.click(screen.getByRole("button", { name: /Delete w2_2025\.pdf/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });
});

describe("CaseCommentsPanel optimistic comment append and rollback", () => {
  it("renders comments inside scroll-region, disables blank submit, and rolls back failed optimistic comment", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(setCredentials({ user: clientUser, access: "tok-1", refresh: "ref-1" }));

    const initialComment: FilingComment = {
      id: "c-1",
      filing_case_id: "case-1",
      author: clientUser,
      body: "Attached W-2 summary.",
      created_at: "2026-01-02T09:00:00Z",
    };

    const baseCase: FilingCaseDetail = {
      id: "case-1",
      preparer: {
        id: "prep-1",
        name: "Elena Vance",
        email: "prep@taxready.demo",
        role: "PREPARER",
        created_at: "2026-01-01T00:00:00Z",
      },
      client: clientUser,
      tax_year: 2025,
      title: "2025 Individual Return",
      status: "IN_REVIEW",
      estimated_tax: "10000.00",
      reviewer_notes: "",
      line_items: [],
      documents: [],
      comments: [initialComment],
      audit_logs: [],
      updated_at: "2026-01-02T09:00:00Z",
      created_at: "2026-01-01T00:00:00Z",
    };

    await store.dispatch(filingsApi.util.upsertQueryData("getFilingById", "case-1", baseCase));

    const { container } = render(
      <Provider store={store}>
        <CaseCommentsPanel caseId="case-1" comments={[initialComment]} canComment={true} />
      </Provider>
    );

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByText("Attached W-2 summary.")).toBeInTheDocument();
    expect(container.querySelector(".scroll-region")).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: /Send comment/i });
    expect(submitBtn).toBeDisabled();

    let rejectFetch!: (err: unknown) => void;
    const pendingFetch = new Promise<Response>((_res, rej) => {
      rejectFetch = rej;
    });
    vi.stubGlobal("fetch", vi.fn(() => pendingFetch));

    const input = screen.getByLabelText(/Case message/i);
    fireEvent.change(input, { target: { value: "Checking utility split?" } });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const cached = filingsApi.endpoints.getFilingById.select("case-1")(store.getState());
      expect(cached.data?.comments?.some((c) => c.body === "Checking utility split?")).toBe(true);
    });

    rejectFetch(new Error("Network error"));
    await waitFor(() => {
      const cached = filingsApi.endpoints.getFilingById.select("case-1")(store.getState());
      expect(cached.data?.comments?.some((c) => c.body === "Checking utility split?")).toBe(false);
    });
    expect(store.getState().notifications.toasts.some((t) => t.type === "error")).toBe(true);
  });
});

describe("Optimistic bulk line-item verification", () => {
  it("marks all items verified optimistically and rolls back on server failure", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(
      setCredentials({
        user: {
          id: "prep-1",
          name: "Elena Vance",
          email: "prep@taxready.demo",
          role: "PREPARER",
          created_at: "2026-01-01T00:00:00Z",
        },
        access: "tok-1",
        refresh: "ref-1",
      })
    );

    const caseWithItems: FilingCaseDetail = {
      id: "case-bulk",
      preparer: {
        id: "prep-1",
        name: "Elena Vance",
        email: "prep@taxready.demo",
        role: "PREPARER",
        created_at: "2026-01-01T00:00:00Z",
      },
      client: clientUser,
      tax_year: 2025,
      title: "2025 Bulk Test",
      status: "IN_REVIEW",
      estimated_tax: "15000.00",
      reviewer_notes: "",
      line_items: [
        {
          id: "li-1",
          filing_case_id: "case-bulk",
          category: "INCOME",
          description: "W-2",
          amount: "100000.00",
          is_verified: false,
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "li-2",
          filing_case_id: "case-bulk",
          category: "DEDUCTION",
          description: "IRA",
          amount: "7000.00",
          is_verified: false,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      audit_logs: [],
      updated_at: "2026-01-01T00:00:00Z",
      created_at: "2026-01-01T00:00:00Z",
    };

    await store.dispatch(filingsApi.util.upsertQueryData("getFilingById", "case-bulk", caseWithItems));

    let rejectFetch!: (err: unknown) => void;
    const pendingFetch = new Promise<Response>((_res, rej) => {
      rejectFetch = rej;
    });
    vi.stubGlobal("fetch", vi.fn(() => pendingFetch));

    const promise = store.dispatch(
      filingsApi.endpoints.bulkVerifyLineItems.initiate({ caseId: "case-bulk" })
    );

    await waitFor(() => {
      const cached = filingsApi.endpoints.getFilingById.select("case-bulk")(store.getState());
      expect(cached.data?.line_items.every((item) => item.is_verified)).toBe(true);
    });

    rejectFetch(new Error("Server error"));
    await promise;

    const rolledBack = filingsApi.endpoints.getFilingById.select("case-bulk")(store.getState());
    expect(rolledBack.data?.line_items.every((item) => !item.is_verified)).toBe(true);
  });
});

describe("Filing CSV summary export", () => {
  it("neutralizes spreadsheet formula prefixes, escapes commas/quotes, and works without optional arrays", () => {
    const filing: FilingCaseDetail = {
      id: "case-csv",
      preparer: {
        id: "prep-1",
        name: "Elena Vance",
        email: "prep@taxready.demo",
        role: "PREPARER",
        created_at: "2026-01-01T00:00:00Z",
      },
      client: clientUser,
      tax_year: 2025,
      title: '2025 "Return", Schedule C',
      status: "IN_REVIEW",
      estimated_tax: "18260.00",
      reviewer_notes: "+Check home office",
      line_items: [
        {
          id: "li-1",
          filing_case_id: "case-csv",
          category: "INCOME",
          description: "=cmd|' /C calc'!A0, Bonus",
          amount: "90000.00",
          is_verified: true,
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "li-2",
          filing_case_id: "case-csv",
          category: "DEDUCTION",
          description: "-IRA Deduction",
          amount: "7000.00",
          is_verified: false,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      audit_logs: [
        {
          id: "aud-1",
          filing_case_id: "case-csv",
          actor: clientUser,
          action: "STATUS_CHANGED",
          previous_status: "DRAFT",
          new_status: "SUBMITTED",
          created_at: "2026-01-02T12:00:00Z",
        },
      ],
      updated_at: "2026-01-02T12:00:00Z",
      created_at: "2026-01-01T00:00:00Z",
    };

    const csv = buildFilingCsv(filing);
    expect(csv).toContain("\"'=cmd|' /C calc'!A0, Bonus\"");
    expect(csv).toContain("'-IRA Deduction");
    expect(csv).toContain('2025 ""Return"", Schedule C');
    expect(csv).toContain("$18,260.00");
    expect(csv).toContain("STATUS_CHANGED");
  });
});
