/**
 * Recruitment dates are calendar dates (PostgreSQL DATE), not instants.
 * They are always interpreted in IST (Asia/Kolkata) and stored as UTC
 * midnight so the calendar day survives a round-trip.
 */
export const IST_OFFSET_MINUTES = 330;
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));

  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
}

/** Parses `YYYY-MM-DD` into a UTC-midnight Date. Throws on invalid input. */
export function parseDateOnly(value: string): Date {
  if (!isValidDateOnly(value)) {
    throw new Error(`Invalid date-only value: ${value}`);
  }
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** Formats a Date as `YYYY-MM-DD` using its UTC parts. */
export function formatDateOnly(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Today's calendar date in IST, as `YYYY-MM-DD`. */
export function todayInIST(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Today's calendar date in IST, as a UTC-midnight Date for DATE comparisons. */
export function todayDateOnlyInIST(now: Date = new Date()): Date {
  return parseDateOnly(todayInIST(now));
}

/**
 * Full years completed by `cutoffDate`, i.e. age "as on" the cutoff date.
 * A birthday that falls on the cutoff date counts as completed (inclusive).
 */
export function calculateAgeOn(dateOfBirth: Date, cutoffDate: Date): number {
  let age = cutoffDate.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const cutoffMonth = cutoffDate.getUTCMonth();
  const birthMonth = dateOfBirth.getUTCMonth();
  const cutoffDay = cutoffDate.getUTCDate();
  const birthDay = dateOfBirth.getUTCDate();

  if (cutoffMonth < birthMonth || (cutoffMonth === birthMonth && cutoffDay < birthDay)) {
    age -= 1;
  }

  return age;
}

export function daysBetween(from: Date, to: Date): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}
