import type {
  CandidateProfile,
  EligibilityRuleVersion,
  Opportunity,
  RecruitmentDate,
  User,
} from "@prisma/client";
import { formatDateOnly, todayInIST } from "../utils/dates";

export function serializeUser(user: Pick<User, "id" | "name" | "email" | "dpdpConsentAt" | "dpdpConsentVersion" | "createdAt">) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    dpdpConsentAt: user.dpdpConsentAt?.toISOString() ?? null,
    dpdpConsentVersion: user.dpdpConsentVersion,
    createdAt: user.createdAt.toISOString(),
  };
}

export function serializeProfile(profile: CandidateProfile) {
  return {
    id: profile.id,
    dateOfBirth: profile.dateOfBirth ? formatDateOnly(profile.dateOfBirth) : null,
    degree: profile.degree,
    branch: profile.branch,
    graduationPercentage: profile.graduationPercentage,
    completionStatus: profile.completionStatus,
    courseDurationYears: profile.courseDurationYears,
    standardDurationYears: profile.standardDurationYears,
    completionYear: profile.completionYear,
    category: profile.category,
    pwbdApplicable: profile.pwbdApplicable,
    pwbdPercentage: profile.pwbdPercentage,
    annualFamilyIncomeInr: profile.annualFamilyIncomeInr,
    stateDomicile: profile.stateDomicile,
    workExperienceMonths: profile.workExperienceMonths,
    activeBacklogs: profile.activeBacklogs,
    skills: profile.skills,
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export function serializeRecruitmentDate(date: RecruitmentDate) {
  return {
    id: date.id,
    dateType: date.dateType,
    label: date.label,
    dateValue: date.dateValue ? formatDateOnly(date.dateValue) : null,
    status: date.status,
    isEstimate: date.status === "expected",
    source: date.source,
    fetchedAt: date.fetchedAt?.toISOString() ?? null,
    verifiedBy: date.verifiedBy,
    updatedAt: date.updatedAt.toISOString(),
  };
}

function sortDates(dates: RecruitmentDate[]): RecruitmentDate[] {
  return [...dates].sort((a, b) => {
    if (a.dateValue === null && b.dateValue === null) return a.label.localeCompare(b.label);
    if (a.dateValue === null) return 1;
    if (b.dateValue === null) return -1;
    return a.dateValue.getTime() - b.dateValue.getTime();
  });
}

export function serializeOpportunity(
  opportunity: Opportunity & { dates: RecruitmentDate[] }
) {
  return {
    id: opportunity.id,
    title: opportunity.title,
    organization: opportunity.organization,
    category: opportunity.category,
    recruitmentStatus: opportunity.recruitmentStatus,
    totalVacancies: opportunity.totalVacancies,
    vacancyNote: opportunity.vacancyNote,
    officialNotificationPdf: opportunity.officialNotificationPdf,
    officialApplicationUrl: opportunity.officialApplicationUrl,
    officialWebsite: opportunity.officialWebsite,
    isSeeded: opportunity.isSeeded,
    notes: opportunity.notes,
    dates: sortDates(opportunity.dates).map(serializeRecruitmentDate),
    nextDeadline: computeNextDeadline(opportunity.dates),
    createdAt: opportunity.createdAt.toISOString(),
    updatedAt: opportunity.updatedAt.toISOString(),
  };
}

export function serializeRuleVersion(rule: EligibilityRuleVersion) {
  return {
    id: rule.id,
    version: rule.version,
    notificationRef: rule.notificationRef,
    isActive: rule.isActive,
    ageCutoffDate: rule.ageCutoffDate ? formatDateOnly(rule.ageCutoffDate) : null,
    minAge: rule.minAge,
    maxAge: rule.maxAge,
    relaxations: rule.relaxationsJson,
    allowedDegrees: rule.allowedDegrees,
    allowedBranches: rule.allowedBranches,
    minPercentage: rule.minPercentage,
    allowFinalYear: rule.allowFinalYear,
    maxActiveBacklogs: rule.maxActiveBacklogs,
    minExperienceMonths: rule.minExperienceMonths,
    domicileRequired: rule.domicileRequired,
    requiresStrictDuration: rule.requiresStrictDuration,
    source: rule.source,
    verifiedBy: rule.verifiedBy,
    notes: rule.notes,
    createdAt: rule.createdAt.toISOString(),
  };
}

const DEADLINE_PRIORITY = [
  "application_end",
  "exam_date",
  "application_start",
  "notification_release",
  "result_date",
  "custom",
] as const;

export type UpcomingDate = {
  id: string;
  dateType: string;
  label: string;
  dateValue: string;
  status: string;
  isEstimate: boolean;
};

/**
 * The next dated milestone on or after today (IST). `expected` dates are
 * returned but flagged as estimates so the UI can badge them.
 */
export function computeNextDeadline(
  dates: RecruitmentDate[],
  today: string = todayInIST()
): UpcomingDate | null {
  const candidates = dates
    .filter((date) => date.dateValue !== null)
    .map((date) => ({ date, value: formatDateOnly(date.dateValue as Date) }))
    .filter((entry) => entry.value >= today)
    .sort((a, b) => {
      if (a.value !== b.value) return a.value.localeCompare(b.value);
      return (
        DEADLINE_PRIORITY.indexOf(a.date.dateType as (typeof DEADLINE_PRIORITY)[number]) -
        DEADLINE_PRIORITY.indexOf(b.date.dateType as (typeof DEADLINE_PRIORITY)[number])
      );
    });

  const next = candidates[0];
  if (!next) return null;

  return {
    id: next.date.id,
    dateType: next.date.dateType,
    label: next.date.label,
    dateValue: next.value,
    status: next.date.status,
    isEstimate: next.date.status === "expected",
  };
}
