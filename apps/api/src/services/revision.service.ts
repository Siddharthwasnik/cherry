import { addDaysToDateOnly } from "@cherry/shared";

/**
 * Spaced-repetition ladder for revision reminders. After marking a topic
 * revised, the next revision is scheduled using the next rung of the ladder
 * (1 → 3 → 7 → 14 → 30 days), then stays at 30 days.
 */
export const REVISION_LADDER_DAYS = [1, 3, 7, 14, 30] as const;

/**
 * Given the interval previously assigned to a topic, returns the interval to
 * use for its next revision. Topics with no schedule start at the first rung.
 */
export function nextRevisionIntervalDays(previousIntervalDays: number | null | undefined): number {
  if (previousIntervalDays === null || previousIntervalDays === undefined) {
    return REVISION_LADDER_DAYS[0];
  }

  for (const rung of REVISION_LADDER_DAYS) {
    if (rung > previousIntervalDays) return rung;
  }

  return REVISION_LADDER_DAYS[REVISION_LADDER_DAYS.length - 1];
}

export interface RevisionSchedule {
  revisionIntervalDays: number;
  /** Date-only (`YYYY-MM-DD`, IST) the topic was revised. */
  lastRevisedAt: string;
  /** Date-only the next revision is due. */
  nextRevisionAt: string;
}

/** Computes the stored revision fields for a topic marked revised on `today`. */
export function computeRevisionSchedule(
  previousIntervalDays: number | null | undefined,
  today: string
): RevisionSchedule {
  const interval = nextRevisionIntervalDays(previousIntervalDays);
  return {
    revisionIntervalDays: interval,
    lastRevisedAt: today,
    nextRevisionAt: addDaysToDateOnly(today, interval),
  };
}

/** True when a scheduled revision date falls on or before `today` (IST date-only). */
export function isRevisionDue(
  nextRevisionAt: string | null | undefined,
  today: string
): boolean {
  return typeof nextRevisionAt === "string" && nextRevisionAt <= today;
}
