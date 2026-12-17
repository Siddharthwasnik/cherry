import { isValidDateOnly, type RecruitmentStatus } from "@cherry/shared";
import { RECRUITMENT_STATUS_LABELS } from "@/lib/constants";
import type { DashboardResponse } from "@/types";

/** Statuses that still need the candidate's attention. */
export const ACTIVE_RECRUITMENT_STATUSES: readonly RecruitmentStatus[] = [
  "upcoming",
  "open",
  "exam_scheduled",
];

/** Display order for the by-status breakdown (live pipeline first). */
export const STATUS_BREAKDOWN_ORDER: readonly RecruitmentStatus[] = [
  "upcoming",
  "open",
  "exam_scheduled",
  "result_awaited",
  "closed",
  "archived",
];

/** Opportunities that are upcoming, open or have an exam scheduled. */
export function countActiveOpportunities(
  byStatus: Partial<Record<RecruitmentStatus, number>>
): number {
  return ACTIVE_RECRUITMENT_STATUSES.reduce(
    (sum, status) => sum + (byStatus[status] ?? 0),
    0
  );
}

export interface StatusBreakdownRow {
  status: RecruitmentStatus;
  label: string;
  count: number;
  percent: number;
}

/**
 * Non-zero status counts in pipeline order with each share of the total
 * rounded to a whole percent. Returns an empty list when there is no data.
 */
export function buildStatusBreakdown(
  byStatus: Partial<Record<RecruitmentStatus, number>>,
  total: number
): StatusBreakdownRow[] {
  if (total <= 0) return [];

  const rows: StatusBreakdownRow[] = [];
  for (const status of STATUS_BREAKDOWN_ORDER) {
    const count = byStatus[status] ?? 0;
    if (count <= 0) continue;
    rows.push({
      status,
      label: RECRUITMENT_STATUS_LABELS[status],
      count,
      percent: Math.round((count / total) * 100),
    });
  }
  return rows;
}

export type EligibilityBreakdownKey =
  | "eligible"
  | "not_eligible"
  | "needs_review"
  | "unchecked";

export interface EligibilityBreakdownRow {
  key: EligibilityBreakdownKey;
  label: string;
  count: number;
  percent: number;
}

type EligibilityCounts = Extract<
  DashboardResponse["eligibility"],
  { available: true }
>["counts"];

/**
 * All four eligibility buckets in display order. `unchecked` covers tracked
 * opportunities that do not have an active rule yet.
 */
export function buildEligibilityBreakdown(
  counts: EligibilityCounts,
  total: number
): EligibilityBreakdownRow[] {
  const percent = (count: number) =>
    total > 0 ? Math.round((count / total) * 100) : 0;

  return [
    {
      key: "eligible",
      label: "Eligible",
      count: counts.eligible,
      percent: percent(counts.eligible),
    },
    {
      key: "not_eligible",
      label: "Not eligible",
      count: counts.notEligible,
      percent: percent(counts.notEligible),
    },
    {
      key: "needs_review",
      label: "Needs review",
      count: counts.needsReview,
      percent: percent(counts.needsReview),
    },
    {
      key: "unchecked",
      label: "Without a rule",
      count: counts.unchecked,
      percent: percent(counts.unchecked),
    },
  ];
}

/** Screen-reader summary for the stacked eligibility distribution bar. */
export function summarizeEligibilityBreakdown(
  rows: EligibilityBreakdownRow[]
): string {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const parts = rows.map((row) => `${row.count} ${row.label.toLowerCase()}`);
  return `Eligibility across ${total} opportunit${total === 1 ? "y" : "ies"}: ${parts.join(", ")}`;
}

/**
 * Countdown label from the API's `daysAway` value (already computed against
 * today's IST date, so client and server never disagree at midnight).
 */
export function describeDaysAway(daysAway: number): string {
  if (daysAway < 0) {
    const overdue = Math.abs(daysAway);
    return `${overdue} day${overdue === 1 ? "" : "s"} ago`;
  }
  if (daysAway === 0) return "Today";
  if (daysAway === 1) return "Tomorrow";
  return `In ${daysAway} days`;
}

export type DaysAwayTone = "urgent" | "soon" | "upcoming";

/** Today/tomorrow is urgent, within a week is soon, later is upcoming. */
export function daysAwayTone(daysAway: number): DaysAwayTone {
  if (daysAway <= 1) return "urgent";
  if (daysAway <= 7) return "soon";
  return "upcoming";
}

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export interface DateChipParts {
  day: string;
  month: string;
  year: string;
}

/** Splits a date-only value into calendar-chip parts, or `null` if invalid. */
export function dateChipParts(dateOnly: string): DateChipParts | null {
  if (!isValidDateOnly(dateOnly)) return null;
  const [year, month, day] = dateOnly.split("-").map(Number);
  return {
    day: String(day),
    month: MONTHS_SHORT[month - 1] ?? "",
    year: String(year),
  };
}
