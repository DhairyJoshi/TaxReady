import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FilePenLine,
  ListChecks,
  MessageSquare,
  Pencil,
  PlayCircle,
  RotateCcw,
  X,
} from "lucide-react";
import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useParams } from "react-router-dom";
import { AuditTimeline } from "../components/filings/AuditTimeline";
import { CaseCommentsPanel } from "../components/filings/CaseCommentsPanel";
import { DocumentPanel } from "../components/filings/DocumentPanel";
import { CategoryBadge } from "../components/ui/CategoryBadge";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import { StatusBadge } from "../components/ui/StatusBadge";
import type { RootState } from "../store";
import {
  useBulkVerifyLineItemsMutation,
  useGetFilingByIdQuery,
  useUpdateFilingMetadataMutation,
  useUpdateFilingStatusMutation,
  useUpdateLineItemMutation,
} from "../store/api/filingsApi";
import { markCaseRead, pushToast } from "../store/notificationsSlice";
import type { FilingStatus } from "../types/api";
import { parseApiError } from "../utils/errors";
import { downloadFilingCsv } from "../utils/export";
import { calculateTaxBreakdown, formatCurrency } from "../utils/tax";

export function CaseWorkspacePage() {
  const { id: caseId = "" } = useParams<{ id: string }>();
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const isPreparer = user?.role === "PREPARER";

  const { data: filing, isLoading, error } = useGetFilingByIdQuery(caseId, { skip: !caseId });
  const liveFeed = useSelector((state: RootState) => state.notifications.liveFeed);
  const [updateLineItem] = useUpdateLineItemMutation();
  const [bulkVerifyItems, { isLoading: bulkVerifying }] = useBulkVerifyLineItemsMutation();
  const [updateMetadata, { isLoading: savingNotes }] = useUpdateFilingMetadataMutation();
  const [updateStatus, { isLoading: transitioning }] = useUpdateFilingStatusMutation();

  const [mobileTab, setMobileTab] = useState<"details" | "audit">("details");
  const [requestChangesOpen, setRequestChangesOpen] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [actionError, setActionError] = useState<{ code?: string; message: string } | null>(null);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="h-96 rounded-app bg-subtle lg:col-span-8" />
        <div className="h-96 rounded-app bg-subtle lg:col-span-4" />
      </div>
    );
  }

  if (error || !filing) {
    const parsed = parseApiError(error, "Unable to load filing case.");
    return (
      <div className="space-y-4">
        <ErrorBanner code={parsed.code} message={parsed.message} />
        <Link to="/dashboard" className="cursor-pointer text-sm font-medium text-accent hover:underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const breakdown = calculateTaxBreakdown(filing.line_items);
  const unverifiedCount = filing.line_items.filter((item) => !item.is_verified).length;
  const unreadCaseNotice = liveFeed.find((item) => item.case_id === filing.id && !item.read);

  const handleSaveNotes = async () => {
    setActionError(null);
    try {
      await updateMetadata({ caseId: filing.id, reviewer_notes: notesDraft }).unwrap();
      setEditingNotes(false);
      dispatch(
        pushToast({
          type: "success",
          title: "Reviewer notes saved",
          message: "Notes updated on filing case.",
        })
      );
    } catch (err) {
      const parsed = parseApiError(err, "Unable to save reviewer notes.");
      setActionError({ code: parsed.code, message: parsed.message });
    }
  };

  const handleTransition = async (targetStatus: FilingStatus, reviewerNotes?: string) => {
    setActionError(null);
    try {
      await updateStatus({
        caseId: filing.id,
        status: targetStatus,
        ...(reviewerNotes !== undefined ? { reviewer_notes: reviewerNotes } : {}),
      }).unwrap();
      setRequestChangesOpen(false);
      setNotesDraft("");
      dispatch(
        pushToast({
          type: "success",
          title: "Case stage updated",
          message: `Case moved to ${targetStatus.replaceAll("_", " ").toLowerCase()}.`,
        })
      );
    } catch (err) {
      const parsed = parseApiError(err, "Status transition rejected.");
      setActionError({ code: parsed.code, message: parsed.message });
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card flex flex-col justify-between gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <Link
            to="/dashboard"
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-accent hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to dashboard
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="text-xl font-semibold wrap-break-word text-ink">{filing.title}</h1>
            <StatusBadge status={filing.status} />
          </div>
          <p className="mt-1 text-xs text-muted">
            Tax year {filing.tax_year} · Client: <strong className="font-medium text-ink">{filing.client.name}</strong> · Preparer:{" "}
            <strong className="font-medium text-ink">{filing.preparer.name}</strong>
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {isPreparer &&
            (filing.status === "DRAFT" ||
              filing.status === "SUBMITTED" ||
              filing.status === "CHANGES_REQUESTED") && (
              <button
                type="button"
                disabled={transitioning}
                onClick={() => handleTransition("IN_REVIEW")}
                className="btn-primary w-full sm:w-auto"
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                Start review
              </button>
            )}

          {isPreparer && filing.status === "IN_REVIEW" && (
            <>
              <button
                type="button"
                disabled={transitioning}
                onClick={() => {
                  setNotesDraft(filing.reviewer_notes || "");
                  setRequestChangesOpen((v) => !v);
                }}
                className="btn-secondary w-full sm:w-auto"
              >
                <RotateCcw className="h-4 w-4 text-warning-text" aria-hidden="true" />
                Request changes
              </button>
              <button
                type="button"
                disabled={transitioning}
                onClick={() => handleTransition("FILED")}
                className="btn-primary w-full sm:w-auto"
              >
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                Mark as filed
              </button>
            </>
          )}

          {!isPreparer && (filing.status === "DRAFT" || filing.status === "CHANGES_REQUESTED") && (
            <Link to={`/filings/${filing.id}/wizard`} className="btn-primary w-full sm:w-auto">
              <FilePenLine className="h-4 w-4" aria-hidden="true" />
              Open submission wizard
            </Link>
          )}
          {isPreparer && filing.status !== "FILED" && !editingNotes && !filing.reviewer_notes && (
            <button
              type="button"
              onClick={() => {
                setNotesDraft(filing.reviewer_notes || "");
                setEditingNotes(true);
              }}
              className="btn-secondary w-full sm:w-auto"
            >
              <Pencil className="h-3.5 w-3.5 text-body" aria-hidden="true" />
              Add note
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadFilingCsv(filing)}
            className="btn-secondary w-full sm:w-auto"
          >
            <Download className="h-4 w-4 text-accent" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {unreadCaseNotice && (
        <div
          role="status"
          data-testid="case-live-update-banner"
          className="flex items-center justify-between gap-3 rounded-card border border-accent-border bg-accent-subtle px-4 py-3 text-xs text-ink"
        >
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <strong className="font-semibold">{unreadCaseNotice.actor_name}</strong>{" "}
              {unreadCaseNotice.event === "STATUS_CHANGED"
                ? `updated stage to ${unreadCaseNotice.new_status.replaceAll("_", " ")}`
                : unreadCaseNotice.event === "REMINDER_SENT"
                  ? "dispatched a reminder for this filing"
                  : unreadCaseNotice.event === "DOCUMENT_UPDATED"
                    ? "updated supporting documents"
                    : unreadCaseNotice.event === "COMMENT_ADDED"
                      ? "posted a new message"
                      : "updated this filing case"}
              .
            </span>
          </div>
          <button
            type="button"
            aria-label="Dismiss case update"
            onClick={() => dispatch(markCaseRead(filing.id))}
            className="cursor-pointer rounded-full p-1 text-body transition-colors duration-150 hover:bg-surface hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {actionError && <ErrorBanner code={actionError.code} message={actionError.message} />}

      {requestChangesOpen && isPreparer && (
        <div className="space-y-3 rounded-card border border-warning-border bg-warning-bg p-5">
          <label htmlFor="reviewer-notes-input" className="block text-xs font-semibold text-ink">
            Reviewer notes for client
          </label>
          <textarea
            id="reviewer-notes-input"
            rows={3}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder="Describe what figures or clarifications are needed"
            className="field-input"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRequestChangesOpen(false)}
              className="btn-secondary btn-compact"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={transitioning}
              onClick={() => handleTransition("CHANGES_REQUESTED", notesDraft)}
              className="btn-primary btn-compact"
            >
              Confirm request changes
            </button>
          </div>
        </div>
      )}

      {editingNotes && isPreparer && filing.status !== "FILED" && (
        <div className="surface-card space-y-3 p-5">
          <label htmlFor="edit-notes-input" className="block text-xs font-semibold text-ink">
            Reviewer notes
          </label>
          <textarea
            id="edit-notes-input"
            rows={3}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder="Share notes or guidance for the client"
            className="field-input"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingNotes(false)}
              className="btn-secondary btn-compact"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingNotes}
              onClick={handleSaveNotes}
              className="btn-primary btn-compact"
            >
              {savingNotes ? "Saving..." : "Save notes"}
            </button>
          </div>
        </div>
      )}

      {filing.reviewer_notes && !editingNotes && (
        <div
          className={`rounded-card border p-4 text-sm ${
            filing.status === "CHANGES_REQUESTED"
              ? "border-warning-border bg-warning-bg text-ink"
              : "border-accent-border bg-accent-subtle/60 text-body"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reviewer notes</span>
            </p>
            {isPreparer && filing.status !== "FILED" && (
              <button
                type="button"
                onClick={() => {
                  setNotesDraft(filing.reviewer_notes);
                  setEditingNotes(true);
                }}
                className="cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-medium text-accent transition-colors duration-150 hover:bg-surface"
              >
                Edit notes
              </button>
            )}
          </div>
          <div className="scroll-region mt-1.5 max-h-40 overflow-y-auto pr-1">
            <p className="max-w-[65ch] whitespace-pre-line wrap-break-word text-ink">
              {filing.reviewer_notes}
            </p>
          </div>
        </div>
      )}

      {!isPreparer && (filing.status === "SUBMITTED" || filing.status === "IN_REVIEW") && (
        <div className="flex items-center gap-2.5 rounded-card border border-accent-border bg-accent-subtle/60 px-4 py-3 text-xs text-ink">
          <Clock className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <span>
            Under review by <strong className="font-semibold">{filing.preparer.name}</strong> — stage updates and feedback appear here automatically without refreshing.
          </span>
        </div>
      )}

      {/* 4 Summary Cards matching reference dashboard */}
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="hero-blue-card p-5">
          <dt className="text-xs font-medium text-accent-border">Estimated tax</dt>
          <dd className="mt-2 text-2xl font-semibold tabular-nums text-surface">
            {formatCurrency(filing.estimated_tax)}
          </dd>
          <dd className="mt-3">
            <span className="inline-flex rounded-full bg-surface/15 px-2.5 py-0.5 text-[11px] font-medium text-surface">
              22% effective bracket
            </span>
          </dd>
        </div>
        <div className="surface-card p-5">
          <dt className="text-xs font-medium text-muted">Total income</dt>
          <dd className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {formatCurrency(breakdown.totalIncome)}
          </dd>
          <dd className="mt-3">
            <span className="inline-flex rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-body">
              Gross reported
            </span>
          </dd>
        </div>
        <div className="surface-card p-5">
          <dt className="text-xs font-medium text-muted">Deductions and expenses</dt>
          <dd className="mt-2 text-2xl font-semibold tabular-nums text-success-text">
            {formatCurrency(breakdown.totalDeductions + breakdown.totalExpenses)}
          </dd>
          <dd className="mt-3">
            <span className="inline-flex rounded-full bg-success-bg px-2.5 py-0.5 text-[11px] font-medium text-success-text">
              Tax-reducing items
            </span>
          </dd>
        </div>
        <div className="surface-card p-5">
          <dt className="text-xs font-medium text-muted">Net taxable</dt>
          <dd className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {formatCurrency(breakdown.netTaxable)}
          </dd>
          <dd className="mt-3">
            <span className="inline-flex rounded-full bg-accent-subtle px-2.5 py-0.5 text-[11px] font-medium text-accent">
              Taxable base
            </span>
          </dd>
        </div>
      </dl>

      {/* Mobile Tab Switcher */}
      <div className="flex gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("details")}
          className={`flex-1 ${mobileTab === "details" ? "btn-primary" : "btn-secondary"}`}
        >
          Line items and tax
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("audit")}
          className={`flex-1 ${mobileTab === "audit" ? "btn-primary" : "btn-secondary"}`}
        >
          Audit activity ({filing.audit_logs.length})
        </button>
      </div>

      {/* Split-Screen Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className={`min-w-0 space-y-6 lg:col-span-8 ${mobileTab === "audit" ? "hidden lg:block" : ""}`}>
          <div className="surface-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-subtle text-accent">
                  <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>Filing line items</span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {isPreparer && filing.status !== "FILED" && unverifiedCount > 0 && (
                  <button
                    type="button"
                    disabled={bulkVerifying}
                    onClick={async () => {
                      setActionError(null);
                      try {
                        const res = await bulkVerifyItems({ caseId: filing.id }).unwrap();
                        dispatch(
                          pushToast({
                            type: "success",
                            title: "Line items verified",
                            message: `Verified ${res.updated_count} pending item${res.updated_count === 1 ? "" : "s"}.`,
                          })
                        );
                      } catch (err) {
                        const parsed = parseApiError(err, "Unable to bulk verify line items.");
                        setActionError({ code: parsed.code, message: parsed.message });
                      }
                    }}
                    className="btn-secondary btn-compact"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{bulkVerifying ? "Verifying..." : "Verify all pending"}</span>
                  </button>
                )}
                <span className="rounded-full bg-accent-subtle px-2.5 py-1 text-xs font-medium text-accent">
                  {filing.line_items.filter((i) => i.is_verified).length} of {filing.line_items.length} verified
                </span>
              </div>
            </div>
            <div className="scroll-region max-h-112 overflow-y-auto pr-0.5 sm:overflow-x-auto">
              <table className="block min-w-full text-sm sm:table sm:divide-y sm:divide-line">
                <thead className="sticky top-0 z-10 hidden bg-subtle text-xs font-medium text-muted sm:table-header-group">
                  <tr>
                    <th className="rounded-l-lg px-4 py-2.5 text-left">Category</th>
                    <th className="px-4 py-2.5 text-left">Description</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="rounded-r-lg px-4 py-2.5 text-center">Verification</th>
                  </tr>
                </thead>
                <tbody className="block space-y-3 sm:table-row-group sm:space-y-0 sm:divide-y sm:divide-line">
                  {filing.line_items.length === 0 ? (
                    <tr className="block sm:table-row">
                      <td colSpan={4} className="block px-4 py-8 text-center text-muted sm:table-cell">
                        No line items added yet.
                      </td>
                    </tr>
                  ) : (
                    filing.line_items.map((item) => (
                      <tr
                        key={item.id}
                        className="block rounded-card border border-line bg-surface p-3.5 hover:bg-canvas sm:table-row sm:rounded-none sm:border-0 sm:p-0"
                      >
                        <td className="flex items-center justify-between py-1 sm:table-cell sm:px-4 sm:py-3">
                          <span className="text-xs font-medium text-muted sm:hidden">Category</span>
                          <CategoryBadge category={item.category} />
                        </td>
                        <td className="flex items-center justify-between gap-2 py-1 text-ink sm:table-cell sm:px-4 sm:py-3">
                          <span className="shrink-0 text-xs font-medium text-muted sm:hidden">Description</span>
                          <span className="min-w-0 text-right wrap-break-word sm:text-left">{item.description}</span>
                        </td>
                        <td className="flex items-center justify-between py-1 font-semibold tabular-nums text-ink sm:table-cell sm:px-4 sm:py-3 sm:text-right">
                          <span className="text-xs font-medium text-muted sm:hidden">Amount</span>
                          <span>{formatCurrency(item.amount)}</span>
                        </td>
                        <td className="mt-1 flex items-center justify-between border-t border-line pt-2.5 sm:mt-0 sm:table-cell sm:border-t-0 sm:px-4 sm:py-3 sm:text-center">
                          <span className="text-xs font-medium text-muted sm:hidden">Verification</span>
                          {isPreparer ? (
                            <label
                              className={`inline-flex min-h-8 items-center gap-2 sm:min-h-0 ${
                                filing.status === "FILED" ? "cursor-not-allowed" : "cursor-pointer"
                              }`}
                            >
                              <input
                                type="checkbox"
                                aria-label={`Verify ${item.description}`}
                                disabled={filing.status === "FILED"}
                                checked={item.is_verified}
                                onChange={(e) =>
                                  updateLineItem({
                                    caseId: filing.id,
                                    itemId: item.id,
                                    patch: { is_verified: e.target.checked },
                                  })
                                }
                                className={`h-4 w-4 rounded-app border-line accent-accent ${
                                  filing.status === "FILED" ? "cursor-not-allowed" : "cursor-pointer"
                                }`}
                              />
                              <span className="text-xs font-medium text-body">
                                {item.is_verified ? "Verified" : "Unverified"}
                              </span>
                            </label>
                          ) : item.is_verified ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-[11px] font-medium text-success-text">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Verified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-body">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <DocumentPanel
            caseId={filing.id}
            documents={filing.documents ?? []}
            lineItems={filing.line_items}
            canEdit={
              filing.status !== "FILED" &&
              (isPreparer || filing.status === "DRAFT" || filing.status === "CHANGES_REQUESTED")
            }
          />

          <CaseCommentsPanel
            caseId={filing.id}
            comments={filing.comments ?? []}
            canComment={filing.status !== "FILED"}
          />
        </div>

        <aside className={`min-w-0 lg:col-span-4 ${mobileTab === "details" ? "hidden lg:block" : ""}`}>
          <AuditTimeline logs={filing.audit_logs} />
        </aside>
      </div>
    </div>
  );
}
