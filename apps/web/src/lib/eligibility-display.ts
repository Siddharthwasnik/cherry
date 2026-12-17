import type { EligibilityCheck, EligibilityVerdict } from "@/types";

export interface CheckStatusCounts {
  pass: number;
  fail: number;
  unverified: number;
}

export function countCheckStatuses(checks: EligibilityCheck[]): CheckStatusCounts {
  const counts: CheckStatusCounts = { pass: 0, fail: 0, unverified: 0 };
  for (const check of checks) {
    counts[check.status] += 1;
  }
  return counts;
}

/** e.g. `3 passed · 1 failed · 1 unverified` — zero counts are omitted. */
export function describeCheckCounts(counts: CheckStatusCounts): string {
  const parts: string[] = [];
  if (counts.pass > 0) parts.push(`${counts.pass} passed`);
  if (counts.fail > 0) parts.push(`${counts.fail} failed`);
  if (counts.unverified > 0) parts.push(`${counts.unverified} unverified`);
  return parts.length > 0 ? parts.join(" · ") : "no checks";
}

/** Effective age limit after relaxations, e.g. `21–27 years` or `Up to 32 years`. */
export function describeEffectiveAgeLimit(
  limits: { minAge: number | null; maxAge: number | null } | null
): string | null {
  if (!limits) return null;
  const { minAge, maxAge } = limits;
  if (minAge !== null && maxAge !== null) return `${minAge}–${maxAge} years`;
  if (minAge !== null) return `${minAge} years or older`;
  if (maxAge !== null) return `Up to ${maxAge} years`;
  return null;
}

export interface VerdictDescriptionInput {
  verdict: EligibilityVerdict;
  checks: EligibilityCheck[];
  activeRuleVersion: number | null;
}

/** One-sentence explanation shown on the eligibility card under the verdict badge. */
export function describeVerdict({
  verdict,
  checks,
  activeRuleVersion,
}: VerdictDescriptionInput): string {
  if (activeRuleVersion === null) {
    return "No eligibility criteria have been recorded for this opportunity yet, so it cannot be checked automatically.";
  }
  if (verdict === "eligible") {
    return "Your profile meets every verified criterion in the active rule.";
  }
  if (verdict === "not_eligible") {
    return "Your profile does not meet at least one verified criterion in the active rule. Expand the checks to see which one.";
  }

  const unverifiedRule = checks.some(
    (check) => check.rule === "rule_verification" && check.status === "unverified"
  );
  if (unverifiedRule) {
    return "These criteria have not been verified against the official notification yet, so this result is a preview that needs manual review.";
  }

  const unverifiedCount = checks.filter((check) => check.status === "unverified").length;
  if (unverifiedCount > 0) {
    return `${unverifiedCount} check${unverifiedCount === 1 ? "" : "s"} need${
      unverifiedCount === 1 ? "s" : ""
    } manual review before a final result can be shown.`;
  }
  return "This result needs manual review.";
}
