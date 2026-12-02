import { AlertTriangle, CheckCircle2, Clock, FileCheck2, FileEdit } from "lucide-react";
import type { FilingStatus } from "../../types/api";

const STATUS_CONFIG: Record<
  FilingStatus,
  { label: string; classes: string; Icon: typeof Clock }
> = {
  DRAFT: {
    label: "Draft",
    classes: "bg-subtle text-body border-line",
    Icon: FileEdit,
  },
  SUBMITTED: {
    label: "Submitted",
    classes: "bg-info-soft-bg text-info-soft-text border-accent-border",
    Icon: Clock,
  },
  IN_REVIEW: {
    label: "In review",
    classes: "bg-accent-subtle text-accent border-accent-border",
    Icon: Clock,
  },
  CHANGES_REQUESTED: {
    label: "Changes requested",
    classes: "bg-warning-bg text-warning-text border-warning-border",
    Icon: AlertTriangle,
  },
  FILED: {
    label: "Filed",
    classes: "bg-success-bg text-success-text border-success-border",
    Icon: FileCheck2,
  },
};

interface StatusBadgeProps {
  status: FilingStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status] ?? {
    label: status,
    classes: "bg-subtle text-body border-line",
    Icon: CheckCircle2,
  };
  const { Icon } = cfg;

  return (
    <span
      data-testid="status-badge"
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${cfg.classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
