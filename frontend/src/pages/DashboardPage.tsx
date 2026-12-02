import {
  ArrowUpRight,
  BellRing,
  Plus,
  Search,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CreateCaseModal } from "../components/filings/CreateCaseModal";
import { DataTable, type DataTableColumn } from "../components/ui/DataTable";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import { StatusBadge } from "../components/ui/StatusBadge";
import type { RootState } from "../store";
import {
  useGetDashboardMetricsQuery,
  useGetFilingsQuery,
  useGetReminderTaskStatusQuery,
  useSendBatchRemindersMutation,
} from "../store/api/filingsApi";
import { pushToast } from "../store/notificationsSlice";
import type { FilingCaseListItem, FilingStatus } from "../types/api";
import { parseApiError } from "../utils/errors";
import { formatCurrency } from "../utils/tax";
import { getUserInitials } from "../utils/user";

const STATUS_PILLS: Array<{ label: string; value: string }> = [
  { label: "All", value: "" },
  { label: "Draft", value: "DRAFT" },
  { label: "Submitted", value: "SUBMITTED" },
  { label: "In review", value: "IN_REVIEW" },
  { label: "Changes requested", value: "CHANGES_REQUESTED" },
  { label: "Filed", value: "FILED" },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useSelector((state: RootState) => state.auth.user);
  const isPreparer = user?.role === "PREPARER";

  const urlStatus = searchParams.get("status") ?? "";
  const urlSearch = searchParams.get("search") ?? "";

  const [statusFilter, setStatusFilter] = useState(urlStatus);
  const [taxYearFilter, setTaxYearFilter] = useState("");
  const [searchInput, setSearchInput] = useState(urlSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(urlSearch);
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [reminderTaskId, setReminderTaskId] = useState<string | null>(null);
  const [pollingReminders, setPollingReminders] = useState(false);

  useEffect(() => {
    setStatusFilter(urlStatus);
    setPage(1);
  }, [urlStatus]);

  useEffect(() => {
    setSearchInput(urlSearch);
    setDebouncedSearch(urlSearch);
    setPage(1);
  }, [urlSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const selectStatusFilter = (nextStatus: string) => {
    setStatusFilter(nextStatus);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (nextStatus) {
      next.set("status", nextStatus);
    } else {
      next.delete("status");
    }
    setSearchParams(next, { replace: true });
  };

  const {
    data: metrics,
    isLoading: metricsLoading,
    error: metricsError,
  } = useGetDashboardMetricsQuery();

  const queryArgs = {
    page,
    page_size: 10,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(taxYearFilter ? { tax_year: taxYearFilter } : {}),
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
  };

  const {
    data: filingsPage,
    isLoading: filingsLoading,
    isFetching: filingsFetching,
    error: filingsError,
  } = useGetFilingsQuery(queryArgs);

  const [sendBatchReminders, { isLoading: sendingReminders }] = useSendBatchRemindersMutation();
  const { data: reminderTaskStatus } = useGetReminderTaskStatusQuery(reminderTaskId ?? "", {
    skip: !reminderTaskId || !isPreparer,
    pollingInterval: pollingReminders ? 2000 : 0,
  });

  useEffect(() => {
    if (reminderTaskStatus?.state === "SUCCESS" || reminderTaskStatus?.state === "FAILURE") {
      setPollingReminders(false);
    }
  }, [reminderTaskStatus?.state]);

  const handleSendReminders = async () => {
    try {
      const res = await sendBatchReminders().unwrap();
      setReminderTaskId(res.task_id);
      setPollingReminders(true);
      dispatch(
        pushToast({
          type: "success",
          title: "Batch reminders queued",
          message: `Dispatched reminder task (${res.queued_count} pending case${res.queued_count === 1 ? "" : "s"}).`,
        })
      );
    } catch (err) {
      dispatch(
        pushToast({
          type: "error",
          title: "Reminder dispatch failed",
          message: parseApiError(err).message,
        })
      );
    }
  };

  const columns: DataTableColumn<FilingCaseListItem>[] = [
    {
      key: "title",
      header: "Filing case",
      render: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-xs font-semibold text-accent">
            {getUserInitials(isPreparer ? row.client.name : row.preparer.name)}
          </span>
          <div className="min-w-0 max-w-xs">
            <p className="truncate font-medium text-ink" title={row.title}>
              {row.title}
            </p>
            <p className="text-xs text-muted">Tax year {row.tax_year}</p>
          </div>
        </div>
      ),
    },
    {
      key: "counterparty",
      header: isPreparer ? "Client" : "Preparer",
      render: (row) => (
        <div className="min-w-0 max-w-xs">
          <p className="truncate font-medium text-ink">
            {isPreparer ? row.client.name : row.preparer.name}
          </p>
          <p className="truncate text-xs text-muted">
            {isPreparer ? row.client.email : row.preparer.email}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Stage",
      render: (row) => <StatusBadge status={row.status as FilingStatus} />,
    },
    {
      key: "items",
      header: "Verification",
      render: (row) => (
        <span className="text-xs text-body">
          {row.verified_items_count} of {row.line_items_count} verified
        </span>
      ),
    },
    {
      key: "tax",
      header: "Est. tax",
      render: (row) => (
        <span className="font-semibold tabular-nums text-ink">
          {formatCurrency(row.estimated_tax)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (row) => {
        const clientEditable =
          !isPreparer && (row.status === "DRAFT" || row.status === "CHANGES_REQUESTED");
        return (
          <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            {clientEditable && (
              <Link to={`/filings/${row.id}/wizard`} className="btn-primary btn-compact">
                {row.status === "CHANGES_REQUESTED" ? "Fix & resubmit" : "Open wizard"}
              </Link>
            )}
            <Link to={`/filings/${row.id}`} className="btn-secondary btn-compact">
              {isPreparer ? "Review" : "View"}
            </Link>
          </div>
        );
      },
    },
  ];

  const combinedError = metricsError || filingsError;

  return (
    <div className="space-y-6">
      {/* Header row matching reference summary bar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold text-ink">
            {isPreparer ? "Preparer portfolio" : "My tax filings"}
          </h1>
          <p className="mt-1 text-sm text-body">
            {isPreparer
              ? "Review assigned client submissions, verify line items, and dispatch batch reminders."
              : "Complete filing submissions and monitor live preparer review progress."}
          </p>
        </div>

        {isPreparer && (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <button type="button" onClick={() => setModalOpen(true)} className="btn-primary w-full sm:w-auto">
              <Plus className="h-4 w-4" aria-hidden="true" />
              New filing case
            </button>
            <button
              type="button"
              disabled={sendingReminders}
              onClick={handleSendReminders}
              className="btn-secondary w-full sm:w-auto"
            >
              <BellRing className="h-4 w-4 text-accent" aria-hidden="true" />
              {sendingReminders ? "Queueing..." : "Send batch reminders"}
            </button>
            {reminderTaskId && (
              <span
                role="status"
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  reminderTaskStatus?.state === "SUCCESS"
                    ? "border-success-border bg-success-bg text-success-text"
                    : reminderTaskStatus?.state === "FAILURE"
                      ? "border-danger-border bg-danger-bg text-danger-text"
                      : "border-accent-border bg-accent-subtle text-accent"
                }`}
              >
                {reminderTaskStatus?.state === "SUCCESS"
                  ? `Reminders sent (${reminderTaskStatus.result?.dispatched_count ?? 0})`
                  : reminderTaskStatus?.state === "FAILURE"
                    ? "Reminder batch failed"
                    : "Reminder batch running..."}
              </span>
            )}
          </div>
        )}
      </div>

      {combinedError && (
        <ErrorBanner
          code={parseApiError(combinedError).code}
          message={parseApiError(combinedError).message}
        />
      )}

      {!isPreparer && (metrics?.changes_requested_count ?? 0) > 0 && statusFilter !== "CHANGES_REQUESTED" && (
        <div className="flex flex-col justify-between gap-3 rounded-card border border-warning-border bg-warning-bg px-4 py-3.5 text-xs text-ink sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold text-warning-text">
              {metrics?.changes_requested_count} filing
              {(metrics?.changes_requested_count ?? 0) === 1 ? "" : "s"} need your updates
            </p>
            <p className="mt-0.5 text-body">
              Open the submission wizard to review preparer notes and resubmit updated figures.
            </p>
          </div>
          <button
            type="button"
            onClick={() => selectStatusFilter("CHANGES_REQUESTED")}
            className="btn-secondary btn-compact w-full sm:w-auto"
          >
            View action items
          </button>
        </div>
      )}

      {/* 4 KPI Cards Row (Dark Blue hero card + 3 white cards) */}
      <section aria-label="Portfolio summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metricsLoading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} data-testid="kpi-skeleton" className="surface-card p-5">
              <div className="h-3.5 w-24 rounded-full bg-subtle" />
              <div className="mt-3 h-8 w-16 rounded-full bg-subtle" />
              <div className="mt-4 h-5 w-32 rounded-full bg-subtle" />
            </div>
          ))
        ) : (
          <>
            <div className="hero-blue-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-accent-border">Total filings</p>
                  <p className="mt-2 text-3xl font-semibold tabular-nums text-surface">
                    {metrics?.total_cases ?? 0}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Show all filings"
                  onClick={() => selectStatusFilter("")}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-surface/15 text-surface transition-colors duration-150 hover:bg-surface/25"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-surface/15 px-2.5 py-1 text-[11px] font-medium text-surface">
                  {metrics
                    ? `${formatCurrency(metrics.total_verified_deductions)} verified deductions`
                    : "Across all tax years"}
                </span>
              </div>
            </div>

            <div className="surface-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-muted">Pending review</p>
                  <p className="mt-2 text-3xl font-semibold tabular-nums text-ink">
                    {metrics?.pending_review_count ?? 0}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Filter pending review filings"
                  onClick={() => selectStatusFilter("IN_REVIEW")}
                  className="icon-circle-btn"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-accent-subtle px-2.5 py-1 text-[11px] font-medium text-accent">
                  Submitted or in review
                </span>
              </div>
            </div>

            <div className="surface-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-muted">Changes requested</p>
                  <p className="mt-2 text-3xl font-semibold tabular-nums text-ink">
                    {metrics?.changes_requested_count ?? 0}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Filter changes requested filings"
                  onClick={() => selectStatusFilter("CHANGES_REQUESTED")}
                  className="icon-circle-btn"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-warning-bg px-2.5 py-1 text-[11px] font-medium text-warning-text">
                  Awaiting client updates
                </span>
              </div>
            </div>

            <div className="surface-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-muted">Filed</p>
                  <p className="mt-2 text-3xl font-semibold tabular-nums text-ink">
                    {metrics?.filed_count ?? 0}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Filter filed returns"
                  onClick={() => selectStatusFilter("FILED")}
                  className="icon-circle-btn"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-success-bg px-2.5 py-1 text-[11px] font-medium text-success-text">
                  Completed returns
                </span>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Bottom Filings Data Table Card */}
      <section aria-label="Filter filings" className="surface-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <h2 className="mr-2 text-base font-semibold text-ink">Filing cases</h2>
            <div className="flex flex-wrap items-center gap-1 rounded-2xl bg-canvas p-1 sm:rounded-full">
              {STATUS_PILLS.map((pill) => {
                const active = statusFilter === pill.value;
                return (
                  <button
                    key={pill.label}
                    type="button"
                    onClick={() => selectStatusFilter(pill.value)}
                    className={`min-h-8.5 cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 sm:min-h-0 ${
                      active
                        ? "bg-brand-deep text-surface"
                        : "text-body hover:text-ink"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute top-3 left-3.5 h-3.5 w-3.5 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={isPreparer ? "Search title or client" : "Search filing title"}
                className="field-input rounded-full pl-9"
              />
            </div>

            <select
              aria-label="Filter by tax year"
              value={taxYearFilter}
              onChange={(e) => {
                setTaxYearFilter(e.target.value);
                setPage(1);
              }}
              className="field-input w-full cursor-pointer rounded-full sm:w-auto"
            >
              <option value="">All tax years</option>
              <option value="2026">2026</option>
              <option value="2025">2025</option>
              <option value="2024">2024</option>
              <option value="2023">2023</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={filingsPage?.results ?? []}
          rowKey={(row) => row.id}
          isLoading={filingsLoading || filingsFetching}
          emptyMessage="No filing cases match your current filters."
          page={page}
          pageSize={10}
          totalCount={filingsPage?.count ?? 0}
          onPageChange={setPage}
          onRowClick={(row) => navigate(`/filings/${row.id}`)}
        />
      </section>

      {isPreparer && <CreateCaseModal open={modalOpen} onClose={() => setModalOpen(false)} />}
    </div>
  );
}
