import { CheckCircle2, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { ErrorBanner, FieldError } from "../components/ui/ErrorBanner";
import { TaxReadyLogo } from "../components/ui/TaxReadyLogo";
import { useLoginMutation } from "../store/api/filingsApi";
import { setCredentials } from "../store/authSlice";
import { pushToast } from "../store/notificationsSlice";
import { parseApiError } from "../utils/errors";

export function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [login, { isLoading }] = useLoginMutation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorBanner, setErrorBanner] = useState<{ code?: string; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setFieldErrors({});

    try {
      const res = await login({ email, password }).unwrap();
      dispatch(setCredentials(res));
      dispatch(
        pushToast({
          type: "success",
          title: `Welcome back, ${res.user.name}`,
          message: `Signed in as ${res.user.role}`,
        })
      );
      navigate("/dashboard");
    } catch (err) {
      const parsed = parseApiError(err, "Unable to sign in.");
      setErrorBanner({ code: parsed.code, message: parsed.message });
      setFieldErrors(parsed.fieldErrors);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-3 py-6 sm:px-4 sm:py-10">
      <div className="surface-card grid w-full max-w-4xl grid-cols-1 overflow-hidden md:grid-cols-12">
        <div className="min-w-0 space-y-6 p-5 sm:p-8 md:col-span-7">
          <div className="space-y-2">
            <TaxReadyLogo size="md" />
            <h1 className="pt-2 text-2xl font-semibold text-ink">Sign in to your account</h1>
            <p className="text-sm text-body">
              Access client filing submissions, preparer reviews, and live status updates.
            </p>
          </div>

          {errorBanner && <ErrorBanner code={errorBanner.code} message={errorBanner.message} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-body">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-input mt-1"
                placeholder="name@company.com"
              />
              <FieldError message={fieldErrors.email} />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-body">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field-input mt-1"
                placeholder="Enter your password"
              />
              <FieldError message={fieldErrors.password} />
            </div>

            <button type="submit" disabled={isLoading} className="btn-primary w-full">
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {isLoading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="rounded-xl border border-line bg-canvas p-3.5 text-xs">
            <p className="font-medium text-body">Seeded test accounts (password: TaxReady123!)</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail("preparer@taxready.demo");
                  setPassword("TaxReady123!");
                }}
                className="btn-secondary btn-compact"
              >
                Fill preparer
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail("client@taxready.demo");
                  setPassword("TaxReady123!");
                }}
                className="btn-secondary btn-compact"
              >
                Fill client
              </button>
            </div>
          </div>

          <p className="text-xs text-body">
            Need an account?{" "}
            <Link to="/register" className="cursor-pointer font-medium text-accent hover:underline">
              Create an account
            </Link>
          </p>
        </div>

        <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand-deep p-8 text-surface md:col-span-5 md:flex">
          <svg
            viewBox="0 0 240 240"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -bottom-12 h-60 w-60 text-surface/10"
          >
            <circle cx="150" cy="150" r="96" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="150" cy="150" r="64" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <div className="space-y-3">
            <span className="inline-flex rounded-full bg-surface/15 px-3 py-1 text-[11px] font-medium text-accent-border">
              Tax & Compliance Portal
            </span>
            <h2 className="text-xl font-semibold text-surface">
              Structured filing reviews with live status sync
            </h2>
            <p className="text-xs leading-relaxed text-surface/80">
              Coordinate multi-stage tax submissions, line-item verification, and audit trails in one workspace.
            </p>
          </div>

          <ul className="space-y-2.5 text-xs text-surface/90">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-border" aria-hidden="true" />
              <span>Role-isolated preparer and client portfolios</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-border" aria-hidden="true" />
              <span>3-step submission wizard with live tax preview</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-border" aria-hidden="true" />
              <span>Real-time WebSocket updates and audit timeline</span>
            </li>
          </ul>
        </aside>
      </div>
    </main>
  );
}
