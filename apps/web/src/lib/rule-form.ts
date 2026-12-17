import type {
  AgeRelaxation,
  CandidateCategory,
  RuleVersionInput,
} from "@cherry/shared";
import { parseListInput } from "@/lib/forms";
import type { RuleVersion } from "@/types";

/** One row of the age-relaxation builder. Empty strings mean "not specified". */
export interface RelaxationRowValues {
  category: "" | CandidateCategory;
  pwbd: "" | "true" | "false";
  years: string;
}

/** Editable state for the rule editor (publishing a new rule version). */
export interface RuleFormValues {
  notificationRef: string;
  ageCutoffDate: string;
  minAge: string;
  maxAge: string;
  relaxations: RelaxationRowValues[];
  relaxationNotes: string;
  allowedDegrees: string;
  allowedBranches: string;
  minPercentage: string;
  allowFinalYear: boolean;
  maxActiveBacklogs: string;
  minExperienceMonths: string;
  domicileRequired: string;
  requiresStrictDuration: boolean;
  source: string;
  notes: string;
  /** "I verified these criteria against the official notification". */
  verified: boolean;
}

export function emptyRelaxationRow(): RelaxationRowValues {
  return { category: "", pwbd: "", years: "3" };
}

export function emptyRuleFormValues(): RuleFormValues {
  return {
    notificationRef: "",
    ageCutoffDate: "",
    minAge: "",
    maxAge: "",
    relaxations: [],
    relaxationNotes: "",
    allowedDegrees: "",
    allowedBranches: "",
    minPercentage: "",
    allowFinalYear: false,
    maxActiveBacklogs: "",
    minExperienceMonths: "",
    domicileRequired: "",
    // Mirrors the API default: strict duration checks are on unless turned off.
    requiresStrictDuration: true,
    source: "",
    notes: "",
    verified: false,
  };
}

function relaxationToRow(relaxation: AgeRelaxation): RelaxationRowValues {
  return {
    category: relaxation.category ?? "",
    pwbd: relaxation.pwbd === undefined ? "" : relaxation.pwbd ? "true" : "false",
    years: typeof relaxation.years === "number" ? String(relaxation.years) : "",
  };
}

/**
 * Prefills the editor from the active rule (when publishing a new version).
 * Verification always starts unchecked so every version is re-verified.
 */
export function ruleToFormValues(rule: RuleVersion | null): RuleFormValues {
  const defaults = emptyRuleFormValues();
  if (!rule) return defaults;

  const storedAge = rule.relaxations?.age;
  const ageRelaxations = Array.isArray(storedAge) ? storedAge : [];

  return {
    notificationRef: rule.notificationRef ?? "",
    ageCutoffDate: rule.ageCutoffDate ?? "",
    minAge: rule.minAge !== null ? String(rule.minAge) : "",
    maxAge: rule.maxAge !== null ? String(rule.maxAge) : "",
    relaxations: ageRelaxations.map(relaxationToRow),
    relaxationNotes: rule.relaxations?.notes ?? "",
    allowedDegrees: rule.allowedDegrees.join(", "),
    allowedBranches: rule.allowedBranches.join(", "),
    minPercentage: rule.minPercentage !== null ? String(rule.minPercentage) : "",
    allowFinalYear: rule.allowFinalYear,
    maxActiveBacklogs: rule.maxActiveBacklogs !== null ? String(rule.maxActiveBacklogs) : "",
    minExperienceMonths:
      rule.minExperienceMonths !== null ? String(rule.minExperienceMonths) : "",
    domicileRequired: rule.domicileRequired ?? "",
    requiresStrictDuration: rule.requiresStrictDuration,
    source: rule.source ?? "",
    notes: rule.notes ?? "",
    verified: false,
  };
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function nullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  return Number(trimmed);
}

function rowToRelaxation(row: RelaxationRowValues): AgeRelaxation {
  const years = row.years.trim() === "" ? 0 : Number(row.years);
  return {
    ...(row.category !== "" ? { category: row.category } : {}),
    ...(row.pwbd !== "" ? { pwbd: row.pwbd === "true" } : {}),
    years,
  };
}

/**
 * Builds the `POST /eligibility/:id/rules` payload. `verifiedBy` is only set
 * when the user ticked the verification checkbox; otherwise it is omitted so
 * the API stores null and eligibility stays "needs review".
 */
export function ruleFormValuesToPayload(
  values: RuleFormValues,
  verifierEmail: string | null
): RuleVersionInput {
  const relaxationNotes = values.relaxationNotes.trim();

  return {
    notificationRef: textOrNull(values.notificationRef),
    ageCutoffDate: textOrNull(values.ageCutoffDate),
    minAge: nullableNumber(values.minAge),
    maxAge: nullableNumber(values.maxAge),
    relaxations: {
      age: values.relaxations.map(rowToRelaxation),
      ...(relaxationNotes !== "" ? { notes: relaxationNotes } : {}),
    },
    allowedDegrees: parseListInput(values.allowedDegrees),
    allowedBranches: parseListInput(values.allowedBranches),
    minPercentage: nullableNumber(values.minPercentage),
    allowFinalYear: values.allowFinalYear,
    maxActiveBacklogs: nullableNumber(values.maxActiveBacklogs),
    minExperienceMonths: nullableNumber(values.minExperienceMonths),
    domicileRequired: textOrNull(values.domicileRequired),
    requiresStrictDuration: values.requiresStrictDuration,
    source: textOrNull(values.source),
    notes: textOrNull(values.notes),
    ...(values.verified && verifierEmail ? { verifiedBy: verifierEmail } : {}),
  };
}
