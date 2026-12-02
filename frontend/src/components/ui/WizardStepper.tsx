import { Check } from "lucide-react";

export type WizardStepConfig = string | { title: string; subtitle?: string };

interface WizardStepperProps {
  steps: WizardStepConfig[];
  currentStep: number;
  onStepClick?: (index: number) => void;
}

export function WizardStepper({ steps, currentStep, onStepClick }: WizardStepperProps) {
  const progressPct = Math.min(
    100,
    Math.round(((currentStep + 1) / Math.max(1, steps.length)) * 100)
  );

  return (
    <nav aria-label="Submission progress" className="w-full space-y-3">
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="font-medium text-ink">
          Step {currentStep + 1} of {steps.length}
        </span>
        <span>{progressPct}% through workflow</span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
        <div
          style={{ width: `${progressPct}%` }}
          className="h-full rounded-full bg-accent transition-all duration-200"
        />
      </div>

      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {steps.map((rawStep, index) => {
          const title = typeof rawStep === "string" ? rawStep : rawStep.title;
          const subtitle = typeof rawStep === "string" ? undefined : rawStep.subtitle;
          const isCompleted = index < currentStep;
          const isCurrent = index === currentStep;
          const clickable = Boolean(onStepClick && isCompleted);

          return (
            <li key={title}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onStepClick?.(index)}
                className={`flex min-h-13 w-full items-center gap-3 rounded-card border px-4 py-3 text-left transition-colors duration-150 ${
                  isCurrent
                    ? "border-brand-deep bg-brand-deep text-surface"
                    : isCompleted
                      ? "cursor-pointer border-success-border bg-success-bg text-success-text hover:bg-surface"
                      : "cursor-not-allowed border-line bg-surface text-muted"
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    isCurrent
                      ? "bg-surface text-brand-deep"
                      : isCompleted
                        ? "bg-success-text text-surface"
                        : "bg-subtle text-body"
                  }`}
                >
                  {isCompleted ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{title}</span>
                    {isCompleted && (
                      <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-success-text">
                        Done
                      </span>
                    )}
                  </div>
                  {subtitle && (
                    <p
                      className={`mt-0.5 truncate text-[11px] ${
                        isCurrent
                          ? "text-accent-border"
                          : isCompleted
                            ? "text-success-text/80"
                            : "text-muted"
                      }`}
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
