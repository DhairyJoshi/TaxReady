import { AlertCircle } from "lucide-react";

interface ErrorBannerProps {
  code?: string;
  message: string;
}

export function ErrorBanner({ code, message }: ErrorBannerProps) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-card border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-text"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-text" aria-hidden="true" />
      <div className="scroll-region max-h-36 min-w-0 flex-1 overflow-y-auto pr-1 wrap-break-word">
        {code && <span className="mr-2 font-mono text-xs font-semibold uppercase">[{code}]</span>}
        <span>{message}</span>
      </div>
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs font-medium text-danger-text">{message}</p>;
}
