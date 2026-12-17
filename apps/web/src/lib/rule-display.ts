import type { AgeRelaxation } from "@cherry/shared";
import { CANDIDATE_CATEGORY_LABELS } from "@/lib/constants";
import type { RuleVersion } from "@/types";

/** e.g. `OBC-NCL +3`, `PwBD +10`, `OBC-NCL + PwBD +15`. */
export function describeRelaxation(relaxation: AgeRelaxation): string {
  const conditions: string[] = [];
  if (relaxation.category) {
    conditions.push(CANDIDATE_CATEGORY_LABELS[relaxation.category]);
  }
  if (relaxation.pwbd !== undefined) {
    conditions.push(relaxation.pwbd ? "PwBD" : "Non-PwBD");
  }
  return `${conditions.join(" + ")} +${relaxation.years}`;
}

/**
 * One-line summary of a rule version's criteria for the versions list, e.g.
 * `Age 18–32 · OBC-NCL +3, PwBD +10 · Degree: B.Tech · Min 60%`.
 * Returns an empty string when the rule declares no criteria at all.
 */
export function describeRuleSummary(rule: RuleVersion): string {
  const parts: string[] = [];

  if (rule.minAge !== null || rule.maxAge !== null) {
    parts.push(`Age ${rule.minAge ?? "any"}–${rule.maxAge ?? "any"}`);
  }

  const ageRelaxations = Array.isArray(rule.relaxations?.age) ? rule.relaxations.age : [];
  if (ageRelaxations.length > 0) {
    parts.push(ageRelaxations.map(describeRelaxation).join(", "));
  }

  if (rule.allowedDegrees.length > 0) {
    parts.push(`Degree: ${rule.allowedDegrees.join(", ")}`);
  }
  if (rule.allowedBranches.length > 0) {
    parts.push(`Branch: ${rule.allowedBranches.join(", ")}`);
  }
  if (rule.minPercentage !== null) {
    parts.push(`Min ${rule.minPercentage}%`);
  }
  if (rule.maxActiveBacklogs !== null) {
    parts.push(`Active backlogs ≤ ${rule.maxActiveBacklogs}`);
  }
  if (rule.minExperienceMonths !== null) {
    parts.push(`Experience ≥ ${rule.minExperienceMonths} months`);
  }
  if (rule.domicileRequired) {
    parts.push(`Domicile: ${rule.domicileRequired}`);
  }
  if (rule.allowFinalYear) {
    parts.push("Final-year students allowed");
  }
  if (rule.requiresStrictDuration) {
    parts.push("Standard course duration required");
  }

  return parts.join(" · ");
}
