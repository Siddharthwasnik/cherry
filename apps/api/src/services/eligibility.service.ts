import { z } from "zod";
import { calculateAgeOn } from "../utils/dates";
import { CANDIDATE_CATEGORIES } from "../validators/enums";

/**
 * Pure, data-driven eligibility evaluator.
 *
 * Rules are supplied by the caller (versioned `EligibilityRuleVersion` rows),
 * never hard-coded, so a new notification only requires new data.
 * The evaluator performs no I/O and never throws on malformed rule data:
 * unusable criteria degrade to `unverified` (needs manual review).
 */

export type CandidateCategoryValue = (typeof CANDIDATE_CATEGORIES)[number];
export type CheckStatus = "pass" | "fail" | "unverified";
export type EligibilityVerdict = "eligible" | "not_eligible" | "needs_review";

/**
 * An age relaxation applies when every condition it declares matches.
 * Matching relaxations stack additively (e.g. OBC-NCL +3 and PwBD +10 => +13).
 */
export const ageRelaxationSchema = z
  .object({
    category: z.enum(CANDIDATE_CATEGORIES).optional(),
    pwbd: z.boolean().optional(),
    years: z.number().int().min(0).max(30),
  })
  .refine((value) => value.category !== undefined || value.pwbd !== undefined, {
    message: "A relaxation must target a category, PwBD status, or both",
  });

export const relaxationsSchema = z.object({
  age: z.array(ageRelaxationSchema).default([]),
  notes: z.string().max(500).optional(),
});

export type AgeRelaxation = z.infer<typeof ageRelaxationSchema>;
export type Relaxations = z.infer<typeof relaxationsSchema>;

export interface EligibilityCheck {
  rule: string;
  label: string;
  status: CheckStatus;
  message: string;
  details?: Record<string, unknown>;
}

export interface EligibilityRuleInput {
  ageCutoffDate: Date | null;
  minAge: number | null;
  maxAge: number | null;
  relaxationsJson: unknown;
  allowedDegrees: string[];
  allowedBranches: string[];
  minPercentage: number | null;
  allowFinalYear: boolean;
  maxActiveBacklogs: number | null;
  minExperienceMonths: number | null;
  domicileRequired: string | null;
  requiresStrictDuration: boolean;
  /**
   * Name of the person who verified the criteria against the official
   * notification. `null` means the rule is an unverified template; `undefined`
   * (not supplied) skips the verification check.
   */
  verifiedBy?: string | null;
}

export interface CandidateInput {
  dateOfBirth: Date | null;
  degree: string | null;
  branch: string | null;
  graduationPercentage: number | null;
  completionStatus: "completed" | "pursuing";
  courseDurationYears: number;
  standardDurationYears: number;
  category: CandidateCategoryValue;
  pwbdApplicable: boolean;
  stateDomicile: string | null;
  workExperienceMonths: number;
  activeBacklogs: number;
}

export interface EligibilityEvaluation {
  verdict: EligibilityVerdict;
  checks: EligibilityCheck[];
  ageOnCutoff: number | null;
  effectiveAgeLimits: { minAge: number | null; maxAge: number | null } | null;
}

/** Lowercase alphanumerics only: "B.Tech" and "B. Tech" both become "btech". */
function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function matchesRelaxation(relaxation: AgeRelaxation, candidate: CandidateInput): boolean {
  if (relaxation.category !== undefined && relaxation.category !== candidate.category) {
    return false;
  }
  if (relaxation.pwbd !== undefined && relaxation.pwbd !== candidate.pwbdApplicable) {
    return false;
  }
  return true;
}

type RelaxationsParseResult =
  | { ok: true; relaxations: Relaxations }
  | { ok: false; error: string };

export function parseRelaxations(input: unknown): RelaxationsParseResult {
  if (input === null || input === undefined) {
    return { ok: true, relaxations: { age: [] } };
  }

  const parsed = relaxationsSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: firstIssue
        ? `${firstIssue.path.join(".") || "relaxations"}: ${firstIssue.message}`
        : "Unrecognised relaxation data",
    };
  }

  return { ok: true, relaxations: parsed.data };
}

function verdictFor(checks: EligibilityCheck[]): EligibilityVerdict {
  if (checks.some((check) => check.status === "fail")) return "not_eligible";
  if (checks.some((check) => check.status === "unverified")) return "needs_review";
  return "eligible";
}

export function evaluateEligibility(
  rule: EligibilityRuleInput,
  candidate: CandidateInput
): EligibilityEvaluation {
  const checks: EligibilityCheck[] = [];

  // Unverified criteria (e.g. seeded templates) may only ever produce a
  // "needs_review" outcome, never a confident verdict.
  if (rule.verifiedBy === null) {
    checks.push({
      rule: "rule_verification",
      label: "Eligibility criteria",
      status: "unverified",
      message:
        "These eligibility criteria have not been verified against the official notification yet.",
    });
  }

  const relaxationResult = parseRelaxations(rule.relaxationsJson);
  if (!relaxationResult.ok) {
    checks.push({
      rule: "relaxations",
      label: "Age relaxations",
      status: "unverified",
      message: `Relaxation data could not be read (${relaxationResult.error}); verify manually.`,
    });
  }

  const relaxationYears = relaxationResult.ok
    ? relaxationResult.relaxations.age
        .filter((relaxation) => matchesRelaxation(relaxation, candidate))
        .reduce((total, relaxation) => total + relaxation.years, 0)
    : 0;

  const appliedRelaxations = relaxationResult.ok
    ? relaxationResult.relaxations.age.filter((relaxation) =>
        matchesRelaxation(relaxation, candidate)
      )
    : [];

  // ---- Age -------------------------------------------------------------
  const hasAgeLimits = rule.minAge !== null || rule.maxAge !== null;
  const effectiveMaxAge =
    rule.maxAge === null ? null : rule.maxAge + (relaxationResult.ok ? relaxationYears : 0);
  const ageOnCutoff =
    candidate.dateOfBirth && rule.ageCutoffDate
      ? calculateAgeOn(candidate.dateOfBirth, rule.ageCutoffDate)
      : null;

  if (hasAgeLimits && rule.ageCutoffDate === null) {
    checks.push({
      rule: "age_cutoff",
      label: "Age as on cutoff date",
      status: "unverified",
      message: "The notification does not have a verified age cutoff date yet.",
    });
  } else if (hasAgeLimits && candidate.dateOfBirth === null) {
    checks.push({
      rule: "age",
      label: "Age as on cutoff date",
      status: "unverified",
      message: "Add your date of birth to check the age limit.",
    });
  } else if (hasAgeLimits && ageOnCutoff !== null) {
    const belowMinimum = rule.minAge !== null && ageOnCutoff < rule.minAge;
    const aboveMaximum = effectiveMaxAge !== null && ageOnCutoff > effectiveMaxAge;

    const rangeLabel = [
      rule.minAge === null ? null : `min ${rule.minAge}`,
      effectiveMaxAge === null ? null : `max ${effectiveMaxAge}`,
    ]
      .filter(Boolean)
      .join(", ");

    checks.push({
      rule: "age",
      label: "Age as on cutoff date",
      status: belowMinimum || aboveMaximum ? "fail" : "pass",
      message:
        belowMinimum || aboveMaximum
          ? `Age ${ageOnCutoff} is outside the permitted range (${rangeLabel}).`
          : `Age ${ageOnCutoff} is within the permitted range (${rangeLabel}).`,
      details: {
        ageOnCutoff,
        cutoffDate: rule.ageCutoffDate?.toISOString().slice(0, 10) ?? null,
        minAge: rule.minAge,
        maxAge: rule.maxAge,
        effectiveMaxAge,
        relaxationYears,
        appliedRelaxations,
      },
    });
  }

  // ---- Degree / branch -------------------------------------------------
  if (rule.allowedDegrees.length > 0) {
    if (!candidate.degree) {
      checks.push({
        rule: "degree",
        label: "Degree",
        status: "unverified",
        message: "Add your degree to check this requirement.",
      });
    } else {
      const allowed = rule.allowedDegrees.map(normalizeToken);
      const matches = allowed.includes(normalizeToken(candidate.degree));
      checks.push({
        rule: "degree",
        label: "Degree",
        status: matches ? "pass" : "fail",
        message: matches
          ? `${candidate.degree} is an accepted degree.`
          : `${candidate.degree} is not in the accepted degrees (${rule.allowedDegrees.join(", ")}).`,
      });
    }
  }

  if (rule.allowedBranches.length > 0) {
    if (!candidate.branch) {
      checks.push({
        rule: "branch",
        label: "Branch",
        status: "unverified",
        message: "Add your branch to check this requirement.",
      });
    } else {
      const allowed = rule.allowedBranches.map(normalizeToken);
      const matches = allowed.includes(normalizeToken(candidate.branch));
      checks.push({
        rule: "branch",
        label: "Branch",
        status: matches ? "pass" : "fail",
        message: matches
          ? `${candidate.branch} is an accepted branch.`
          : `${candidate.branch} is not in the accepted branches (${rule.allowedBranches.join(", ")}).`,
      });
    }
  }

  // ---- Percentage ------------------------------------------------------
  if (rule.minPercentage !== null) {
    if (candidate.graduationPercentage === null) {
      checks.push({
        rule: "percentage",
        label: "Graduation percentage",
        status: "unverified",
        message: "Add your graduation percentage to check this requirement.",
      });
    } else {
      const matches = candidate.graduationPercentage >= rule.minPercentage;
      checks.push({
        rule: "percentage",
        label: "Graduation percentage",
        status: matches ? "pass" : "fail",
        message: matches
          ? `${candidate.graduationPercentage}% meets the minimum of ${rule.minPercentage}%.`
          : `${candidate.graduationPercentage}% is below the minimum of ${rule.minPercentage}%.`,
      });
    }
  }

  // ---- Completion / final year ----------------------------------------
  if (candidate.completionStatus === "pursuing" && !rule.allowFinalYear) {
    checks.push({
      rule: "completion",
      label: "Degree completion",
      status: "fail",
      message: "This notification does not accept candidates who are still pursuing the degree.",
    });
  }

  // ---- Backlogs --------------------------------------------------------
  if (rule.maxActiveBacklogs !== null) {
    const matches = candidate.activeBacklogs <= rule.maxActiveBacklogs;
    checks.push({
      rule: "backlogs",
      label: "Active backlogs",
      status: matches ? "pass" : "fail",
      message: matches
        ? `${candidate.activeBacklogs} active backlog(s) is within the limit of ${rule.maxActiveBacklogs}.`
        : `${candidate.activeBacklogs} active backlog(s) exceeds the limit of ${rule.maxActiveBacklogs}.`,
    });
  }

  // ---- Experience ------------------------------------------------------
  if (rule.minExperienceMonths !== null) {
    const matches = candidate.workExperienceMonths >= rule.minExperienceMonths;
    checks.push({
      rule: "experience",
      label: "Work experience",
      status: matches ? "pass" : "fail",
      message: matches
        ? `${candidate.workExperienceMonths} month(s) meets the minimum of ${rule.minExperienceMonths}.`
        : `${candidate.workExperienceMonths} month(s) is below the minimum of ${rule.minExperienceMonths}.`,
    });
  }

  // ---- Domicile --------------------------------------------------------
  if (rule.domicileRequired) {
    if (!candidate.stateDomicile) {
      checks.push({
        rule: "domicile",
        label: "Domicile",
        status: "unverified",
        message: `This notification requires ${rule.domicileRequired} domicile; add your state to check.`,
      });
    } else {
      const matches =
        normalizeToken(candidate.stateDomicile) === normalizeToken(rule.domicileRequired);
      checks.push({
        rule: "domicile",
        label: "Domicile",
        status: matches ? "pass" : "fail",
        message: matches
          ? `${candidate.stateDomicile} domicile satisfies the requirement.`
          : `This notification requires ${rule.domicileRequired} domicile; yours is ${candidate.stateDomicile}.`,
      });
    }
  }

  // ---- Course duration -------------------------------------------------
  // A degree that took longer than the standard duration is flagged for
  // manual review rather than auto-rejected: some notifications allow it
  // when the delay is documented.
  if (rule.requiresStrictDuration && candidate.courseDurationYears > candidate.standardDurationYears) {
    checks.push({
      rule: "course_duration",
      label: "Course duration",
      status: "unverified",
      message: `Course took ${candidate.courseDurationYears} years against the standard ${candidate.standardDurationYears}; most notifications require the standard duration, so this needs manual review.`,
      details: {
        courseDurationYears: candidate.courseDurationYears,
        standardDurationYears: candidate.standardDurationYears,
      },
    });
  }

  return {
    verdict: verdictFor(checks),
    checks,
    ageOnCutoff,
    effectiveAgeLimits: hasAgeLimits
      ? { minAge: rule.minAge, maxAge: effectiveMaxAge }
      : null,
  };
}

/** Used when an opportunity has no active rule version yet. */
export function missingRuleEvaluation(): EligibilityEvaluation {
  return {
    verdict: "needs_review",
    checks: [
      {
        rule: "eligibility_rule",
        label: "Eligibility criteria",
        status: "unverified",
        message:
          "No verified eligibility criteria have been recorded for this opportunity yet.",
      },
    ],
    ageOnCutoff: null,
    effectiveAgeLimits: null,
  };
}
