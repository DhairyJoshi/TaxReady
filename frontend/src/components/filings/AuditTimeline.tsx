import { History } from "lucide-react";
import type { AuditActivityLog, FilingStatus } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

export function AuditTimeline({ logs }: { logs: AuditActivityLog[] }) {
  return (
    <div className="surface-card p-5">
      <div className="flex items-center justify-between gap-2 border-b border-line pb-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-subtle text-accent">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-semibold text-ink">Audit activity timeline</h2>
        </div>
        <span className="rounded-full bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-muted">
          {logs.length} {logs.length === 1 ? "event" : "events"}
        </span>
      </div>

      {logs.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted">No audit events recorded yet.</p>
      ) : (
        <div className="scroll-region mt-4 max-h-112 overflow-y-auto pr-1.5">
          <ol className="space-y-3.5">
            {logs.map((entry) => (
              <li key={entry.id} className="relative border-l-2 border-accent-border pl-4">
                <span className="absolute top-1.5 -left-1.25 h-2 w-2 rounded-full bg-brand-deep" />
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink">
                    {entry.action.replaceAll("_", " ")}
                  </span>
                  <time className="text-[11px] text-muted">
                    {new Date(entry.created_at).toLocaleString()}
                  </time>
                </div>
                <p className="mt-0.5 text-xs wrap-break-word text-body">
                  {entry.actor.name} <span className="text-muted">({entry.actor.role})</span>
                </p>
                {entry.previous_status && entry.previous_status !== entry.new_status && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    <StatusBadge status={entry.previous_status as FilingStatus} />
                    <span className="text-muted">to</span>
                    <StatusBadge status={entry.new_status as FilingStatus} />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
