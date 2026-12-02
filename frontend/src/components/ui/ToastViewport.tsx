import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../../store";
import { dismissToast, type ToastItem } from "../../store/notificationsSlice";

const TOAST_STYLES: Record<
  ToastItem["type"],
  { border: string; iconColor: string; Icon: typeof Info }
> = {
  success: {
    border: "border-success-border border-l-4 border-l-success-text",
    iconColor: "text-success-text",
    Icon: CheckCircle2,
  },
  error: {
    border: "border-danger-border border-l-4 border-l-danger-text",
    iconColor: "text-danger-text",
    Icon: AlertCircle,
  },
  info: {
    border: "border-accent-border border-l-4 border-l-accent",
    iconColor: "text-accent",
    Icon: Info,
  },
};

function ToastCard({ toast }: { toast: ToastItem }) {
  const dispatch = useDispatch();
  const { border, iconColor, Icon } = TOAST_STYLES[toast.type];

  useEffect(() => {
    const timer = window.setTimeout(() => {
      dispatch(dismissToast(toast.id));
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [dispatch, toast.id]);

  return (
    <div
      role="status"
      className={`popover-surface pointer-events-auto flex w-full items-start gap-2.5 p-3.5 sm:w-80 ${border}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{toast.title}</p>
        {toast.message && (
          <p className="scroll-region mt-0.5 max-h-32 overflow-y-auto pr-1 text-xs wrap-break-word text-body">
            {toast.message}
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => dispatch(dismissToast(toast.id))}
        className="cursor-pointer rounded-app p-1 text-muted transition-colors duration-150 hover:bg-subtle hover:text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ToastViewport() {
  const toasts = useSelector((state: RootState) => state.notifications.toasts);
  if (toasts.length === 0) return null;

  return (
    <div className="scroll-region pointer-events-none fixed inset-x-3 bottom-3 z-50 flex max-h-[65vh] flex-col gap-2 overflow-y-auto sm:inset-x-auto sm:right-4 sm:bottom-4">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
