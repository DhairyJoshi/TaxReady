import { ArrowLeft, Mail, Radio, Shield, User } from "lucide-react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import type { RootState } from "../store";

const WS_LABELS = {
  connected: "Connected",
  connecting: "Connecting",
  disconnected: "Disconnected",
} as const;

export function SettingsPage() {
  const user = useSelector((state: RootState) => state.auth.user);
  const wsStatus = useSelector((state: RootState) => state.notifications.wsStatus);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/dashboard"
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-accent hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to filings
        </Link>
        <h1 className="mt-1.5 text-2xl font-semibold text-ink">Account settings</h1>
        <p className="mt-1 max-w-[65ch] text-sm text-body">
          Manage your assigned portal role, account preferences, and real-time sync channel.
        </p>
      </div>

      {user && (
        <section aria-label="Account role and profile" className="surface-card p-4 sm:p-6">
          <div className="flex flex-col items-start justify-between gap-3 border-b border-line pb-4 sm:flex-row sm:items-center">
            <h2 className="text-base font-semibold text-ink">Account and role</h2>
            <Link to="/profile" className="btn-secondary btn-compact">
              View full profile
            </Link>
          </div>
          <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="min-w-0 rounded-xl bg-canvas p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                Full name
              </dt>
              <dd className="mt-1.5 text-sm font-semibold wrap-break-word text-ink">{user.name}</dd>
            </div>
            <div className="min-w-0 rounded-xl bg-canvas p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                Email address
              </dt>
              <dd className="mt-1.5 text-sm font-semibold wrap-break-word text-ink">{user.email}</dd>
            </div>
            <div className="hero-blue-card p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-accent-border">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Portal role
              </dt>
              <dd className="mt-1.5">
                <span className="inline-block rounded-full bg-surface/15 px-3 py-0.5 text-xs font-semibold uppercase tracking-wide text-surface">
                  {user.role}
                </span>
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section aria-label="Live sync connection" className="surface-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-subtle text-accent">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              Real-time updates channel
            </h2>
            <p className="text-xs text-body">
              WebSocket connection automatically refreshes case status changes and audit logs.
            </p>
          </div>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              wsStatus === "connected"
                ? "border-success-border bg-success-bg text-success-text"
                : "border-accent-border bg-accent-subtle text-accent"
            }`}
          >
            {WS_LABELS[wsStatus]}
          </span>
        </div>
      </section>
    </div>
  );
}
