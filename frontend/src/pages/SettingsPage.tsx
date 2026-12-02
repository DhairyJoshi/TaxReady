import { ArrowLeft, KeyRound, Mail, Radio, Save, Shield, User } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import type { RootState } from "../store";
import {
  useChangePasswordMutation,
  useUpdateMeMutation,
} from "../store/api/filingsApi";
import { pushToast } from "../store/notificationsSlice";
import { parseApiError } from "../utils/errors";

const WS_LABELS = {
  connected: "Connected",
  connecting: "Connecting",
  disconnected: "Disconnected",
} as const;

export function SettingsPage() {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const wsStatus = useSelector((state: RootState) => state.notifications.wsStatus);

  const [updateMe, { isLoading: savingProfile }] = useUpdateMeMutation();
  const [changePassword, { isLoading: savingPassword }] = useChangePasswordMutation();

  const [displayName, setDisplayName] = useState(user?.name ?? "");
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user?.name ?? "");
  }, [user?.name]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setProfileError("Display name cannot be blank.");
      return;
    }
    setProfileError(null);
    try {
      await updateMe({ name: trimmed }).unwrap();
      dispatch(
        pushToast({
          type: "success",
          title: "Profile updated",
          message: "Your display name has been updated across the portal.",
        })
      );
    } catch (err) {
      setProfileError(parseApiError(err, "Unable to update profile.").message);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    setPasswordError(null);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      }).unwrap();
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      dispatch(
        pushToast({
          type: "success",
          title: "Password changed",
          message: "Your password has been updated.",
        })
      );
    } catch (err) {
      const parsed = parseApiError(err, "Unable to update password.");
      setPasswordError(
        parsed.fieldErrors.current_password ||
          parsed.fieldErrors.new_password ||
          parsed.message
      );
    }
  };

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
          Manage your display name, security credentials, assigned portal role, and real-time sync channel.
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

      {user && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section aria-label="Profile details" className="surface-card p-4 sm:p-6">
            <h2 className="flex items-center gap-2 border-b border-line pb-3.5 text-base font-semibold text-ink">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-subtle text-accent">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              Profile details
            </h2>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              {profileError && <ErrorBanner message={profileError} />}
              <div>
                <label htmlFor="settings-display-name" className="block text-xs font-medium text-body">
                  Display name
                </label>
                <input
                  id="settings-display-name"
                  type="text"
                  maxLength={150}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="field-input mt-1"
                />
                <p className="mt-1 text-xs text-muted">
                  Portal role ({user.role}) and login email are managed by your administrator.
                </p>
              </div>
              <div className="flex justify-end">
                <button type="submit" disabled={savingProfile} className="btn-primary w-full sm:w-auto">
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingProfile ? "Saving..." : "Save profile"}</span>
                </button>
              </div>
            </form>
          </section>

          <section aria-label="Change password" className="surface-card p-4 sm:p-6">
            <h2 className="flex items-center gap-2 border-b border-line pb-3.5 text-base font-semibold text-ink">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-subtle text-accent">
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              Change password
            </h2>
            <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5">
              {passwordError && <ErrorBanner message={passwordError} />}
              <div>
                <label htmlFor="settings-current-pw" className="block text-xs font-medium text-body">
                  Current password
                </label>
                <input
                  id="settings-current-pw"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="field-input mt-1"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-new-pw" className="block text-xs font-medium text-body">
                    New password
                  </label>
                  <input
                    id="settings-new-pw"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="field-input mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="settings-confirm-pw" className="block text-xs font-medium text-body">
                    Confirm password
                  </label>
                  <input
                    id="settings-confirm-pw"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="field-input mt-1"
                  />
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <button type="submit" disabled={savingPassword} className="btn-secondary w-full sm:w-auto">
                  <KeyRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span>{savingPassword ? "Updating..." : "Update password"}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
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
