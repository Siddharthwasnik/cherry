import type { CandidateCategory, CompletionStatus, ProfileInput } from "@cherry/shared";
import type { CandidateProfile } from "@/types";

/**
 * Editable state for the profile form. Everything is a string (or boolean /
 * array) so inputs stay fully controlled while the user types; conversion to
 * the API payload happens in `formValuesToProfilePayload`.
 */
export interface ProfileFormValues {
  dateOfBirth: string;
  degree: string;
  branch: string;
  graduationPercentage: string;
  completionStatus: CompletionStatus;
  courseDurationYears: string;
  standardDurationYears: string;
  completionYear: string;
  activeBacklogs: string;
  skills: string[];
  category: CandidateCategory;
  pwbdApplicable: boolean;
  pwbdPercentage: string;
  annualFamilyIncomeInr: string;
  stateDomicile: string;
  workExperienceMonths: string;
}

/** Defaults matching the API's CandidateProfile column defaults. */
export function emptyProfileFormValues(): ProfileFormValues {
  return {
    dateOfBirth: "",
    degree: "B.Tech",
    branch: "CSE",
    graduationPercentage: "",
    completionStatus: "completed",
    courseDurationYears: "4",
    standardDurationYears: "4",
    completionYear: "",
    activeBacklogs: "0",
    skills: [],
    category: "UR",
    pwbdApplicable: false,
    pwbdPercentage: "",
    annualFamilyIncomeInr: "",
    stateDomicile: "",
    workExperienceMonths: "0",
  };
}

/** Maps a saved profile (or `null` before the first save) into form state. */
export function profileToFormValues(profile: CandidateProfile | null): ProfileFormValues {
  const defaults = emptyProfileFormValues();
  if (!profile) return defaults;

  return {
    dateOfBirth: profile.dateOfBirth ?? "",
    degree: profile.degree,
    branch: profile.branch,
    graduationPercentage:
      profile.graduationPercentage !== null ? String(profile.graduationPercentage) : "",
    completionStatus: profile.completionStatus,
    courseDurationYears: String(profile.courseDurationYears),
    standardDurationYears: String(profile.standardDurationYears),
    completionYear: profile.completionYear !== null ? String(profile.completionYear) : "",
    activeBacklogs: String(profile.activeBacklogs),
    skills: [...profile.skills],
    category: profile.category,
    pwbdApplicable: profile.pwbdApplicable,
    pwbdPercentage: profile.pwbdPercentage !== null ? String(profile.pwbdPercentage) : "",
    annualFamilyIncomeInr:
      profile.annualFamilyIncomeInr !== null ? String(profile.annualFamilyIncomeInr) : "",
    stateDomicile: profile.stateDomicile ?? "",
    workExperienceMonths: String(profile.workExperienceMonths),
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

/** Blank becomes 0 so schema `min(...)` errors still surface on required number fields. */
function numberOrZero(value: string): number {
  const trimmed = value.trim();
  if (trimmed === "") return 0;
  return Number(trimmed);
}

/**
 * Converts form state into the `PUT /profile` payload. Calendar dates stay
 * `YYYY-MM-DD` strings (no `Date` round-trip, so DOB cannot shift a day).
 * Invalid values (e.g. non-numeric text) pass through so the shared Zod schema
 * reports them on the right field.
 */
export function formValuesToProfilePayload(values: ProfileFormValues): ProfileInput {
  return {
    dateOfBirth: textOrNull(values.dateOfBirth),
    degree: values.degree.trim(),
    branch: values.branch.trim(),
    graduationPercentage: nullableNumber(values.graduationPercentage),
    completionStatus: values.completionStatus,
    courseDurationYears: numberOrZero(values.courseDurationYears),
    standardDurationYears: numberOrZero(values.standardDurationYears),
    completionYear: nullableNumber(values.completionYear),
    activeBacklogs: numberOrZero(values.activeBacklogs),
    skills: values.skills,
    category: values.category,
    pwbdApplicable: values.pwbdApplicable,
    // Only stored when PwBD applies; the API rejects a percentage otherwise.
    pwbdPercentage: values.pwbdApplicable ? nullableNumber(values.pwbdPercentage) : null,
    annualFamilyIncomeInr: nullableNumber(values.annualFamilyIncomeInr),
    stateDomicile: textOrNull(values.stateDomicile),
    workExperienceMonths: numberOrZero(values.workExperienceMonths),
  };
}

/** True when the entered course duration exceeds the standard duration. */
export function hasDurationMismatch(
  values: Pick<ProfileFormValues, "courseDurationYears" | "standardDurationYears">
): boolean {
  if (values.courseDurationYears.trim() === "" || values.standardDurationYears.trim() === "") {
    return false;
  }
  const course = Number(values.courseDurationYears);
  const standard = Number(values.standardDurationYears);
  return Number.isFinite(course) && Number.isFinite(standard) && course > standard;
}

/**
 * Adds comma-separated skill tokens to an existing list, trimming, skipping
 * empty/duplicate (case-insensitive) entries and enforcing length/count caps.
 */
export function mergeSkillTokens(
  existing: string[],
  rawInput: string,
  maxSkills = 50,
  maxLength = 40
): { skills: string[]; rejected: string | null } {
  const next = [...existing];
  const seen = new Set(next.map((skill) => skill.toLowerCase()));
  let rejected: string | null = null;

  for (const part of rawInput.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.length > maxLength) {
      rejected = `Each skill must be ${maxLength} characters or fewer.`;
      continue;
    }
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    if (next.length >= maxSkills) {
      rejected = `You can add up to ${maxSkills} skills.`;
      break;
    }
    seen.add(key);
    next.push(token);
  }

  return { skills: next, rejected };
}
