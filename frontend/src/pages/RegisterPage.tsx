import { CheckCircle2, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { ErrorBanner, FieldError } from "../components/ui/ErrorBanner";
import { TaxReadyLogo } from "../components/ui/TaxReadyLogo";
import { useRegisterMutation } from "../store/api/filingsApi";
import { setCredentials } from "../store/authSlice";
import type { UserRole } from "../types/api";
import { parseApiError } from "../utils/errors";

export function RegisterPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [register, { isLoading }] = useRegisterMutation();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("CLIENT");
  const [errorBanner, setErrorBanner] = useState<{ code?: string; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setFieldErrors({});

    try {
      const res = await register({ name, email, password, role }).unwrap();
      dispatch(setCredentials(res));
      navigate("/dashboard");
    } catch (err) {
      const parsed = parseApiError(err, "Registration failed.");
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
            <h1 className="pt-2 text-2xl font-semibold text-ink">Create your account</h1>
            <p className="text-sm text-body">Register as a taxpayer client or a tax preparer.</p>
          </div>

          {errorBanner && <ErrorBanner code={errorBanner.code} message={errorBanner.message} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-body">
                Full name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="field-input mt-1"
              />
              <FieldError message={fieldErrors.name} />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-body">
                Email address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-input mt-1"
              />
              <FieldError message={fieldErrors.email} />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-medium text-body">
                Password (minimum 8 characters)
              </label>
              <input
                id="reg-password"
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field-input mt-1"
              />
              <FieldError message={fieldErrors.password} />
            </div>

            <div>
              <label htmlFor="reg-role" className="block text-xs font-medium text-body">
                Portal role
              </label>
              <select
                id="reg-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="field-input mt-1 cursor-pointer"
              >
                <option value="CLIENT">Client (Taxpayer)</option>
                <option value="PREPARER">Tax Preparer (CPA / EA)</option>
              </select>
              <FieldError message={fieldErrors.role} />
            </div>

            <button type="submit" disabled={isLoading} className="btn-primary w-full">
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {isLoading ? "Creating account..." : "Create account"}
            </button>
          </form>

          <p className="text-xs text-body">
            Already have an account?{" "}
            <Link to="/login" className="cursor-pointer font-medium text-accent hover:underline">
              Sign in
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
              Role-Based Access
            </span>
            <h2 className="text-xl font-semibold text-surface">
              Built for tax preparers and clients
            </h2>
            <p className="text-xs leading-relaxed text-surface/80">
              Dedicated workflows keep client submissions organized while preparers verify line items and finalize filings.
            </p>
          </div>

          <ul className="space-y-2.5 text-xs text-surface/90">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-border" aria-hidden="true" />
              <span>Strict case-level access isolation</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-border" aria-hidden="true" />
              <span>Automated tax calculation breakdown</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-border" aria-hidden="true" />
              <span>Batch reminder notifications and audit logs</span>
            </li>
          </ul>
        </aside>
      </div>
    </main>
  );
}
