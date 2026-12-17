import { cn } from "@/lib/cn";
import { formatDisplayDate, relativeDeadline, type DeadlineTone } from "@/lib/dates";
import { EstimateBadge } from "@/components/ui/badges";
import type { NextDeadline } from "@/types";

const TONE_CLASSES: Record<DeadlineTone, string> = {
  overdue: "font-medium text-red-600 dark:text-red-400",
  today: "font-medium text-red-600 dark:text-red-400",
  soon: "text-amber-700 dark:text-amber-400",
  upcoming: "text-slate-600 dark:text-slate-400",
};

/**
 * Next deadline with its IST-relative countdown. `expected` dates always show
 * the Estimate badge so estimates are never mistaken for confirmed dates.
 */
export function DeadlineIndicator({
  deadline,
  className,
}: {
  deadline: NextDeadline | null;
  className?: string;
}) {
  if (!deadline) {
    return (
      <span className={cn("text-xs text-slate-500 dark:text-slate-400", className)}>
        No upcoming dates
      </span>
    );
  }

  const relative = relativeDeadline(deadline.dateValue);
  const estimated = deadline.isEstimate || deadline.status === "expected";

  return (
    <span
      className={cn("inline-flex flex-wrap items-center gap-1.5 text-sm", className)}
      title={deadline.label}
    >
      <span className="font-medium text-slate-900 dark:text-slate-100">
        {formatDisplayDate(deadline.dateValue)}
      </span>
      {estimated ? <EstimateBadge /> : null}
      <span className={TONE_CLASSES[relative.tone]}>{relative.text}</span>
    </span>
  );
}
