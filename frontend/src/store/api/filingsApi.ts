import type {
  AuthResponse,
  BulkVerifyLineItemsResponse,
  DashboardMetrics,
  FilingCaseDetail,
  FilingComment,
  FilingDocument,
  FilingLineItem,
  FilingStatus,
  LineItemCategory,
  PaginatedFilingsResponse,
  ReminderTaskStatusResponse,
  SendRemindersResponse,
  UserRole,
  UserSummary,
} from "../../types/api";
import { parseApiError } from "../../utils/errors";
import { calculateTaxBreakdown } from "../../utils/tax";
import { updateUserProfile, type AuthState } from "../authSlice";
import { pushToast } from "../notificationsSlice";
import { baseApi } from "./baseApi";

export interface FilingsQueryArgs {
  status?: string;
  tax_year?: string;
  search?: string;
  page?: number;
  page_size?: number;
}

export const filingsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    login: builder.mutation<AuthResponse, { email: string; password: string }>({
      query: (body) => ({ url: "/auth/login", method: "POST", body }),
    }),
    register: builder.mutation<
      AuthResponse,
      { name: string; email: string; password: string; role: UserRole }
    >({
      query: (body) => ({ url: "/auth/register", method: "POST", body }),
    }),
    updateMe: builder.mutation<UserSummary, { name: string }>({
      query: (body) => ({ url: "/auth/me", method: "PATCH", body }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(updateUserProfile(data));
        } catch {
          // Form component handles inline error banner
        }
      },
    }),
    changePassword: builder.mutation<
      { detail: string },
      { current_password: string; new_password: string }
    >({
      query: (body) => ({ url: "/auth/change-password", method: "POST", body }),
    }),
    getClients: builder.query<UserSummary[], void>({
      query: () => "/auth/clients",
      providesTags: ["Clients"],
    }),
    getDashboardMetrics: builder.query<DashboardMetrics, void>({
      query: () => "/dashboard/metrics",
      providesTags: ["DashboardMetrics"],
    }),
    getFilings: builder.query<PaginatedFilingsResponse, FilingsQueryArgs | void>({
      query: (params) => {
        const qs = new URLSearchParams();
        if (params?.status) qs.set("status", params.status);
        if (params?.tax_year) qs.set("tax_year", params.tax_year);
        if (params?.search) qs.set("search", params.search);
        if (params?.page) qs.set("page", String(params.page));
        if (params?.page_size) qs.set("page_size", String(params.page_size));
        const suffix = qs.toString();
        return suffix ? `/filings?${suffix}` : "/filings";
      },
      providesTags: (result) =>
        result
          ? [
              "FilingList",
              ...result.results.map((row) => ({ type: "Filing" as const, id: row.id })),
            ]
          : ["FilingList"],
    }),
    getFilingById: builder.query<FilingCaseDetail, string>({
      query: (id) => `/filings/${id}`,
      providesTags: (_res, _err, id) => [{ type: "Filing", id }],
    }),
    createFiling: builder.mutation<
      FilingCaseDetail,
      { client_id: string; tax_year: number; title: string; reviewer_notes?: string }
    >({
      query: (body) => ({ url: "/filings", method: "POST", body }),
      invalidatesTags: ["FilingList", "DashboardMetrics"],
    }),
    updateFilingMetadata: builder.mutation<
      FilingCaseDetail,
      { caseId: string; title?: string; tax_year?: number; reviewer_notes?: string }
    >({
      query: ({ caseId, ...body }) => ({
        url: `/filings/${caseId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList"] : [],
    }),
    addLineItem: builder.mutation<
      { item: FilingLineItem; estimated_tax: string },
      { caseId: string; category: LineItemCategory; description: string; amount: string }
    >({
      query: ({ caseId, ...body }) => ({
        url: `/filings/${caseId}/items`,
        method: "POST",
        body,
      }),
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList", "DashboardMetrics"] : [],
    }),
    updateLineItem: builder.mutation<
      { item: FilingLineItem; estimated_tax: string },
      {
        caseId: string;
        itemId: string;
        patch: Partial<Pick<FilingLineItem, "category" | "description" | "amount" | "is_verified">>;
      }
    >({
      query: ({ caseId, itemId, patch }) => ({
        url: `/filings/${caseId}/items/${itemId}`,
        method: "PATCH",
        body: patch,
      }),
      async onQueryStarted({ caseId, itemId, patch }, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          filingsApi.util.updateQueryData("getFilingById", caseId, (draft) => {
            const target = draft.line_items.find((row) => row.id === itemId);
            if (target) {
              Object.assign(target, patch);
              draft.estimated_tax = calculateTaxBreakdown(draft.line_items).estimatedTax.toFixed(2);
            }
          })
        );
        try {
          await queryFulfilled;
        } catch (err) {
          patchResult.undo();
          const parsed = parseApiError((err as { error?: unknown })?.error, "Could not update line item.");
          dispatch(
            pushToast({
              type: "error",
              title: "Line item update reverted",
              message: parsed.message,
            })
          );
        }
      },
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList", "DashboardMetrics"] : [],
    }),
    deleteLineItem: builder.mutation<
      { estimated_tax: string },
      { caseId: string; itemId: string }
    >({
      query: ({ caseId, itemId }) => ({
        url: `/filings/${caseId}/items/${itemId}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList", "DashboardMetrics"] : [],
    }),
    updateFilingStatus: builder.mutation<
      FilingCaseDetail,
      { caseId: string; status: FilingStatus; reviewer_notes?: string }
    >({
      query: ({ caseId, ...body }) => ({
        url: `/filings/${caseId}/status`,
        method: "PATCH",
        body,
      }),
      async onQueryStarted({ caseId, status, reviewer_notes }, { dispatch, getState, queryFulfilled }) {
        const undos: Array<{ undo: () => void }> = [];

        undos.push(
          dispatch(
            filingsApi.util.updateQueryData("getFilingById", caseId, (draft) => {
              draft.status = status;
              if (reviewer_notes !== undefined) {
                draft.reviewer_notes = reviewer_notes;
              }
            })
          )
        );

        const cachedListArgs = filingsApi.util.selectCachedArgsForQuery(
          getState() as Parameters<typeof filingsApi.util.selectCachedArgsForQuery>[0],
          "getFilings"
        );
        for (const listArgs of cachedListArgs) {
          undos.push(
            dispatch(
              filingsApi.util.updateQueryData("getFilings", listArgs, (draft) => {
                const row = draft.results.find((item) => item.id === caseId);
                if (row) {
                  row.status = status;
                  if (reviewer_notes !== undefined) {
                    row.reviewer_notes = reviewer_notes;
                  }
                }
              })
            )
          );
        }

        try {
          await queryFulfilled;
        } catch (err) {
          for (const patch of undos) {
            patch.undo();
          }
          const parsed = parseApiError((err as { error?: unknown })?.error, "Status transition failed.");
          dispatch(
            pushToast({
              type: "error",
              title: "Status update reverted",
              message: parsed.message,
            })
          );
        }
      },
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList", "DashboardMetrics"] : [],
    }),
    sendBatchReminders: builder.mutation<SendRemindersResponse, void>({
      query: () => ({ url: "/filings/send-reminders", method: "POST" }),
      invalidatesTags: (result) => (result ? ["FilingList"] : []),
    }),
    getReminderTaskStatus: builder.query<ReminderTaskStatusResponse, string>({
      query: (taskId) => `/filings/reminders/${taskId}`,
    }),
    bulkVerifyLineItems: builder.mutation<BulkVerifyLineItemsResponse, { caseId: string }>({
      query: ({ caseId }) => ({
        url: `/filings/${caseId}/items/bulk-verify`,
        method: "PATCH",
        body: {},
      }),
      async onQueryStarted({ caseId }, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          filingsApi.util.updateQueryData("getFilingById", caseId, (draft) => {
            for (const item of draft.line_items) {
              item.is_verified = true;
            }
          })
        );
        try {
          await queryFulfilled;
        } catch (err) {
          patchResult.undo();
          const parsed = parseApiError(
            (err as { error?: unknown })?.error,
            "Could not verify all line items."
          );
          dispatch(
            pushToast({
              type: "error",
              title: "Bulk verification reverted",
              message: parsed.message,
            })
          );
        }
      },
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList", "DashboardMetrics"] : [],
    }),
    uploadDocument: builder.mutation<
      FilingDocument,
      { caseId: string; file: File; lineItemId?: string | null }
    >({
      query: ({ caseId, file, lineItemId }) => {
        const body = new FormData();
        body.append("file", file);
        if (lineItemId) {
          body.append("line_item_id", lineItemId);
        }
        return {
          url: `/filings/${caseId}/documents`,
          method: "POST",
          body,
        };
      },
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList"] : [],
    }),
    deleteDocument: builder.mutation<{ deleted_id: string }, { caseId: string; docId: string }>({
      query: ({ caseId, docId }) => ({
        url: `/filings/${caseId}/documents/${docId}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList"] : [],
    }),
    addFilingComment: builder.mutation<FilingComment, { caseId: string; body: string }>({
      query: ({ caseId, body }) => ({
        url: `/filings/${caseId}/comments`,
        method: "POST",
        body: { body },
      }),
      async onQueryStarted({ caseId, body }, { dispatch, getState, queryFulfilled }) {
        const currentUser = (getState() as unknown as { auth: AuthState }).auth.user;
        const trimmed = body.trim();
        let patchResult: { undo: () => void } | null = null;

        if (currentUser && trimmed) {
          patchResult = dispatch(
            filingsApi.util.updateQueryData("getFilingById", caseId, (draft) => {
              const list = draft.comments ?? [];
              list.push({
                id: `temp-${Date.now()}`,
                filing_case_id: caseId,
                author: currentUser,
                body: trimmed,
                created_at: new Date().toISOString(),
              });
              draft.comments = list;
            })
          );
        }

        try {
          await queryFulfilled;
        } catch (err) {
          patchResult?.undo();
          const parsed = parseApiError((err as { error?: unknown })?.error, "Could not post comment.");
          dispatch(
            pushToast({
              type: "error",
              title: "Comment not posted",
              message: parsed.message,
            })
          );
        }
      },
      invalidatesTags: (result, _err, { caseId }) =>
        result ? [{ type: "Filing", id: caseId }, "FilingList"] : [],
    }),
  }),
});

export const {
  useLoginMutation,
  useRegisterMutation,
  useUpdateMeMutation,
  useChangePasswordMutation,
  useGetClientsQuery,
  useGetDashboardMetricsQuery,
  useGetFilingsQuery,
  useGetFilingByIdQuery,
  useCreateFilingMutation,
  useUpdateFilingMetadataMutation,
  useAddLineItemMutation,
  useUpdateLineItemMutation,
  useDeleteLineItemMutation,
  useUpdateFilingStatusMutation,
  useSendBatchRemindersMutation,
  useGetReminderTaskStatusQuery,
  useBulkVerifyLineItemsMutation,
  useUploadDocumentMutation,
  useDeleteDocumentMutation,
  useAddFilingCommentMutation,
} = filingsApi;
