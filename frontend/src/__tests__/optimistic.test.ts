import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { createAppStore } from "../store";
import { logout, setCredentials, updateAccessToken } from "../store/authSlice";
import { filingsApi } from "../store/api/filingsApi";
import type { FilingCaseDetail, PaginatedFilingsResponse } from "../types/api";

const mockCase: FilingCaseDetail = {
  id: "case-1",
  preparer: {
    id: "prep-1",
    name: "Elena Vance",
    email: "prep@example.com",
    role: "PREPARER",
    created_at: "2026-01-01T00:00:00Z",
  },
  client: {
    id: "client-1",
    name: "Jordan Rivera",
    email: "client@example.com",
    role: "CLIENT",
    created_at: "2026-01-01T00:00:00Z",
  },
  tax_year: 2025,
  title: "2025 Individual Return",
  status: "IN_REVIEW",
  estimated_tax: "20000.00",
  reviewer_notes: "",
  line_items: [
    {
      id: "item-1",
      filing_case_id: "case-1",
      category: "DEDUCTION",
      description: "IRA Contribution",
      amount: "7000.00",
      is_verified: false,
      created_at: "2026-01-01T00:00:00Z",
    },
  ],
  audit_logs: [],
  updated_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};

describe("RTK Query optimistic line-item verification and rollback", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("updates is_verified immediately and rolls back with error toast on API failure", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(
      setCredentials({
        user: mockCase.preparer,
        access: "token-123",
        refresh: "refresh-123",
      })
    );

    await store.dispatch(filingsApi.util.upsertQueryData("getFilingById", "case-1", mockCase));

    let rejectFetch!: (err: unknown) => void;
    const pendingFetch = new Promise<Response>((_res, rej) => {
      rejectFetch = rej;
    });

    vi.stubGlobal("fetch", vi.fn(() => pendingFetch));

    const mutationPromise = store.dispatch(
      filingsApi.endpoints.updateLineItem.initiate({
        caseId: "case-1",
        itemId: "item-1",
        patch: { is_verified: true },
      })
    );

    // Immediately optimistic before network promise rejects
    await new Promise((resolve) => setTimeout(resolve, 0));
    const optimisticState = filingsApi.endpoints.getFilingById.select("case-1")(store.getState());
    expect(optimisticState.data?.line_items[0].is_verified).toBe(true);

    // Now simulate server failure
    rejectFetch(new Error("Network failure"));
    await mutationPromise;

    const rolledBackState = filingsApi.endpoints.getFilingById.select("case-1")(store.getState());
    expect(rolledBackState.data?.line_items[0].is_verified).toBe(false);
    expect(store.getState().notifications.toasts.some((t) => t.type === "error")).toBe(true);
  });

  it("updates filing status optimistically across detail and list caches and rolls back on 400 error", async () => {
    const store = createAppStore({ enableWs: false });
    store.dispatch(
      setCredentials({
        user: mockCase.preparer,
        access: "token-123",
        refresh: "refresh-123",
      })
    );

    const listCache: PaginatedFilingsResponse = {
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: "case-1",
          preparer: mockCase.preparer,
          client: mockCase.client,
          tax_year: 2025,
          title: mockCase.title,
          status: "IN_REVIEW",
          estimated_tax: mockCase.estimated_tax,
          reviewer_notes: "",
          line_items_count: 1,
          verified_items_count: 0,
          updated_at: mockCase.updated_at,
          created_at: mockCase.created_at,
        },
      ],
    };

    await store.dispatch(filingsApi.util.upsertQueryData("getFilingById", "case-1", mockCase));
    await store.dispatch(
      filingsApi.util.upsertQueryData("getFilings", { page: 1, page_size: 10 }, listCache)
    );

    let resolveFetch!: (res: Response) => void;
    const pendingFetch = new Promise<Response>((res) => {
      resolveFetch = res;
    });
    vi.stubGlobal("fetch", vi.fn(() => pendingFetch));

    const mutationPromise = store.dispatch(
      filingsApi.endpoints.updateFilingStatus.initiate({
        caseId: "case-1",
        status: "FILED",
      })
    );

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      filingsApi.endpoints.getFilingById.select("case-1")(store.getState()).data?.status
    ).toBe("FILED");
    expect(
      filingsApi.endpoints.getFilings.select({ page: 1, page_size: 10 })(store.getState()).data
        ?.results[0].status
    ).toBe("FILED");

    resolveFetch(
      new Response(
        JSON.stringify({
          code: "INVALID_STATUS_TRANSITION",
          message: "Cannot mark FILED right now.",
          details: {},
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );
    await mutationPromise;

    expect(
      filingsApi.endpoints.getFilingById.select("case-1")(store.getState()).data?.status
    ).toBe("IN_REVIEW");
    expect(
      filingsApi.endpoints.getFilings.select({ page: 1, page_size: 10 })(store.getState()).data
        ?.results[0].status
    ).toBe("IN_REVIEW");
    expect(
      store.getState().notifications.toasts.some((t) => t.title === "Status update reverted")
    ).toBe(true);
  });
});

describe("WebSocket middleware live sync and socket lifecycle", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("delivers remote status updates cleanly and ignores stale onclose on token refresh", () => {
    const sockets: Array<{
      url: string;
      close: ReturnType<typeof vi.fn>;
      onopen: (() => void) | null;
      onmessage: ((e: { data: string }) => void) | null;
      onclose: ((e: { code: number }) => void) | null;
      readyState: number;
    }> = [];

    class FakeWebSocket {
      static OPEN = 1;
      readyState = 1;
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: ((e: { code: number }) => void) | null = null;
      close = vi.fn(() => {
        this.readyState = 3;
      });
      url: string;

      constructor(url: string) {
        this.url = url;
        sockets.push(this);
      }
    }

    vi.stubGlobal("WebSocket", FakeWebSocket);

    const store = createAppStore({ enableWs: true });
    store.dispatch(
      setCredentials({
        user: mockCase.client,
        access: "token-1",
        refresh: "refresh-1",
      })
    );
    expect(sockets).toHaveLength(1);
    const firstSocket = sockets[0];
    firstSocket.onopen?.();
    expect(store.getState().notifications.wsStatus).toBe("connected");

    // Simulate token refresh replacing the active socket while old socket is closing
    const staleOnClose = firstSocket.onclose;
    store.dispatch(updateAccessToken("token-2"));
    expect(sockets).toHaveLength(2);
    expect(firstSocket.close).toHaveBeenCalledTimes(1);

    const secondSocket = sockets[1];
    secondSocket.onopen?.();
    staleOnClose?.({ code: 1000 });
    expect(store.getState().notifications.wsStatus).toBe("connected");

    // Remote preparer updates case status -> client gets unread badge & toast
    secondSocket.onmessage?.({
      data: JSON.stringify({
        type: "FILING_UPDATED",
        event: "STATUS_CHANGED",
        case_id: "case-1",
        title: "2025 Individual Return",
        previous_status: "IN_REVIEW",
        new_status: "CHANGES_REQUESTED",
        reviewer_notes: "Need Schedule C utilities split.",
        actor_id: "prep-1",
        actor_name: "Elena Vance",
        timestamp: "2026-12-02T12:00:00Z",
      }),
    });

    expect(store.getState().notifications.unreadCount).toBe(1);
    expect(store.getState().notifications.liveFeed[0].new_status).toBe("CHANGES_REQUESTED");
    expect(store.getState().notifications.toasts.some((t) => t.title === "Live Status Sync")).toBe(
      true
    );

    store.dispatch(logout());
    expect(secondSocket.close).toHaveBeenCalledTimes(1);
  });

  it("refreshes access token once on WebSocket 4001 and reconnects with new token", async () => {
    const urls: string[] = [];
    const sockets: Array<{
      onopen: (() => void) | null;
      onclose: ((e: { code: number }) => void) | null;
      close: ReturnType<typeof vi.fn>;
      readyState: number;
    }> = [];

    class MockWs4001 {
      static OPEN = 1;
      readyState = 1;
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: ((e: { code: number }) => void) | null = null;
      close = vi.fn(() => {
        this.readyState = 3;
      });

      constructor(url: string) {
        urls.push(url);
        sockets.push(this);
      }
    }

    vi.stubGlobal("WebSocket", MockWs4001);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access: "fresh-access-2" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const store = createAppStore({ enableWs: true });
    store.dispatch(
      setCredentials({
        user: mockCase.client,
        access: "expired-access-1",
        refresh: "refresh-ok",
      })
    );
    expect(sockets).toHaveLength(1);

    sockets[0].onclose?.({ code: 4001 });

    await waitFor(() => expect(sockets).toHaveLength(2));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.getState().auth.accessToken).toBe("fresh-access-2");
    expect(urls[1]).toContain("token=fresh-access-2");

    store.dispatch(logout());
  });
});
