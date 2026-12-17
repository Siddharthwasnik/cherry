import { isValidDateOnly } from "@cherry/shared";

/**
 * Date-only helpers for the browser. Calendar dates (`YYYY-MM-DD`) are treated
 * as plain strings / UTC midnights, never as local instants, so the day cannot
 * shift when the user's machine sits in another timezone. "Today" is always the
 * IST (Asia/Kolkata) calendar day.
 */
const IST_OFFSET_MS = 330 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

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

/** Today's calendar date in IST, as `YYYY-MM-DD`. */
export function todayInIST(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function dateOnlyToUtcMs(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Formats `YYYY-MM-DD` as e.g. `10 Jan 2027` without any timezone parsing. */
export function formatDisplayDate(value: string | null | undefined): string {
  if (!value || !isValidDateOnly(value)) return "Not announced";
  const [year, month, day] = value.split("-").map(Number);
  return `${day} ${MONTHS_SHORT[month - 1]} ${year}`;
}

export function daysBetweenDateOnly(from: string, to: string): number {
  return Math.round((dateOnlyToUtcMs(to) - dateOnlyToUtcMs(from)) / MS_PER_DAY);
}

export function daysUntil(dateOnly: string, today: string = todayInIST()): number {
  return daysBetweenDateOnly(today, dateOnly);
}

export type DeadlineTone = "overdue" | "today" | "soon" | "upcoming";

export interface RelativeDeadline {
  days: number;
  text: string;
  tone: DeadlineTone;
}

/** Human-friendly countdown from today's IST date to a date-only deadline. */
export function relativeDeadline(
  dateOnly: string,
  today: string = todayInIST()
): RelativeDeadline {
  const days = daysUntil(dateOnly, today);

  if (days < 0) {
    const overdue = Math.abs(days);
    return {
      days,
      text: `${overdue} day${overdue === 1 ? "" : "s"} overdue`,
      tone: "overdue",
    };
  }
  if (days === 0) return { days, text: "Today", tone: "today" };
  if (days === 1) return { days, text: "Tomorrow", tone: "soon" };

  return {
    days,
    text: `In ${days} days`,
    tone: days <= 7 ? "soon" : "upcoming",
  };
}

/** Formats an instant (ISO timestamp) in IST, e.g. `17 Dec 2026, 10:30 IST`. */
export function formatTimestampInIST(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";

  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const hours = String(ist.getUTCHours()).padStart(2, "0");
  const minutes = String(ist.getUTCMinutes()).padStart(2, "0");

  return `${ist.getUTCDate()} ${MONTHS_SHORT[ist.getUTCMonth()]} ${ist.getUTCFullYear()}, ${hours}:${minutes} IST`;
}
