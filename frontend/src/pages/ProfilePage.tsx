import { ArrowLeft, Calendar, CheckCircle2, KeyRound, Mail, Settings, Shield, UserCheck } from "lucide-react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import type { RootState } from "../store";
import { getUserInitials } from "../utils/user";

const ROLE_CAPABILITIES = {
  PREPARER: [
    "Create and assign tax filing cases for client accounts",
    "Verify individual income, deduction, expense, and credit line items",
    "Transition cases through review stages and request client changes",
    "Dispatch batch compliance reminders for pending client cases",
  ],
  CLIENT: [
    "View assigned tax filing cases and historical audit trails",
    "Complete the 3-step filing submission wizard with live tax previews",
    "Edit and resubmit line items when changes are requested",
    "Receive real-time case status and reviewer feedback notifications",
  ],
} as const;

export function ProfilePage() {
  const user = useSelector((state: RootState) => state.auth.user);

  if (!user) return null;

  const capabilities = ROLE_CAPABILITIES[user.role];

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
        <h1 className="mt-1.5 text-2xl font-semibold text-ink">User profile</h1>
        <p className="mt-1 max-w-[65ch] text-sm text-body">
          Account identity, portal role details, and access permissions for your session.
        </p>
      </div>

      <section aria-label="Profile overview" className="space-y-5">
        <div className="hero-blue-card relative overflow-hidden p-4 sm:p-6">
          <svg
            viewBox="0 0 200 160"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -bottom-8 h-40 w-48 text-surface/10"
          >
            <circle cx="140" cy="100" r="78" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="140" cy="100" r="52" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface/15 text-lg font-semibold text-surface">
                {getUserInitials(user.name)}
              </span>
              <div className="min-w-0">
                <h2 className="text-lg font-semibold wrap-break-word text-surface">{user.name}</h2>
                <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-accent-border">
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 wrap-break-word">{user.email}</span>
                </p>
              </div>
            </div>
            <Link
              to="/settings"
              className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded-full bg-surface/15 px-4 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-surface/25 sm:self-center"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Settings</span>
            </Link>
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="surface-card p-5">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Assigned role
            </dt>
            <dd className="mt-2">
              <span className="inline-block rounded-full border border-accent-border bg-accent-subtle px-3 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent">
                {user.role}
              </span>
            </dd>
          </div>
          <div className="surface-card p-5">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Account status
            </dt>
            <dd className="mt-2">
              <span className="inline-block rounded-full bg-success-bg px-3 py-0.5 text-xs font-medium text-success-text">
                Active
              </span>
            </dd>
          </div>
          <div className="surface-card p-5">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Member since
            </dt>
            <dd className="mt-2 text-sm font-semibold text-ink">
              {new Date(user.created_at).toLocaleDateString()}
            </dd>
          </div>
          <div className="surface-card min-w-0 p-5">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Account ID
            </dt>
            <dd
              className="scroll-region mt-2 overflow-x-auto pb-0.5 font-mono text-xs whitespace-nowrap text-ink"
              title={user.id}
            >
              {user.id}
            </dd>
          </div>
        </dl>
      </section>

      <section aria-label="Role capabilities" className="surface-card p-4 sm:p-6">
        <h2 className="border-b border-line pb-3 text-base font-semibold text-ink">
          Role capabilities
        </h2>
        <ul className="scroll-region mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1 text-sm text-body">
          {capabilities.map((item) => (
            <li key={item} className="flex items-start gap-2.5 rounded-xl bg-canvas px-4 py-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span className="text-ink">{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
