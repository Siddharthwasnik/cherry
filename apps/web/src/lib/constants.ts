import {
  CANDIDATE_CATEGORIES,
  COMPLETION_STATUSES,
  DATE_STATUSES,
  DATE_TYPES,
  DPDP_CONSENT_VERSION,
  OPPORTUNITY_CATEGORIES,
  RECRUITMENT_STATUSES,
  type CandidateCategory,
  type CompletionStatus,
  type DateStatus,
  type DateType,
  type OpportunityCategory,
  type RecruitmentStatus,
} from "@cherry/shared";
import type { EligibilityVerdict } from "@/types";

export { DPDP_CONSENT_VERSION };

export const OPPORTUNITY_CATEGORY_LABELS: Record<OpportunityCategory, string> = {
  government_exam: "Government exam",
  banking: "Banking",
  state_govt: "State government",
  technical_govt: "Technical government",
  private_it: "Private IT",
};

export const RECRUITMENT_STATUS_LABELS: Record<RecruitmentStatus, string> = {
  upcoming: "Upcoming",
  open: "Open",
  closed: "Closed",
  exam_scheduled: "Exam scheduled",
  result_awaited: "Result awaited",
  archived: "Archived",
};

export const DATE_STATUS_LABELS: Record<DateStatus, string> = {
  expected: "Expected",
  announced: "Announced",
  confirmed: "Confirmed",
  revised: "Revised",
};

export const DATE_TYPE_LABELS: Record<DateType, string> = {
  notification_release: "Notification release",
  application_start: "Application start",
  application_end: "Application end",
  exam_date: "Exam date",
  result_date: "Result date",
  custom: "Custom",
};

export const CANDIDATE_CATEGORY_LABELS: Record<CandidateCategory, string> = {
  UR: "General (UR)",
  OBC_NCL: "OBC-NCL",
  SC: "SC",
  ST: "ST",
  EWS: "EWS",
};

export const COMPLETION_STATUS_LABELS: Record<CompletionStatus, string> = {
  completed: "Completed",
  pursuing: "Pursuing",
};

export const ELIGIBILITY_VERDICT_LABELS: Record<EligibilityVerdict, string> = {
  eligible: "Eligible",
  not_eligible: "Not eligible",
  needs_review: "Needs review",
};

export const CHECK_STATUS_LABELS: Record<"pass" | "fail" | "unverified", string> = {
  pass: "Passed",
  fail: "Failed",
  unverified: "Unverified",
};

export const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/opportunities", label: "Opportunities" },
  { href: "/eligibility", label: "Eligibility" },
  { href: "/profile", label: "Profile" },
  { href: "/syllabus", label: "Syllabus" },
  { href: "/planner", label: "Planner" },
  { href: "/applications", label: "Applications" },
  { href: "/analytics", label: "Analytics" },
] as const;

export const SORT_OPTIONS = [
  { value: "deadline", label: "Next deadline" },
  { value: "updatedAt", label: "Recently updated" },
  { value: "createdAt", label: "Recently added" },
  { value: "title", label: "Title (A–Z)" },
] as const;

export const SORT_ORDER_OPTIONS = [
  { value: "asc", label: "Ascending" },
  { value: "desc", label: "Descending" },
] as const;

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

function toOptions<T extends string>(
  values: readonly T[],
  labels: Record<T, string>
): ReadonlyArray<SelectOption<T>> {
  return values.map((value) => ({ value, label: labels[value] }));
}

export const OPPORTUNITY_CATEGORY_OPTIONS = toOptions(
  OPPORTUNITY_CATEGORIES,
  OPPORTUNITY_CATEGORY_LABELS
);
export const RECRUITMENT_STATUS_OPTIONS = toOptions(
  RECRUITMENT_STATUSES,
  RECRUITMENT_STATUS_LABELS
);
export const DATE_STATUS_OPTIONS = toOptions(DATE_STATUSES, DATE_STATUS_LABELS);
export const DATE_TYPE_OPTIONS = toOptions(DATE_TYPES, DATE_TYPE_LABELS);
export const CANDIDATE_CATEGORY_OPTIONS = toOptions(
  CANDIDATE_CATEGORIES,
  CANDIDATE_CATEGORY_LABELS
);
export const COMPLETION_STATUS_OPTIONS = toOptions(
  COMPLETION_STATUSES,
  COMPLETION_STATUS_LABELS
);
