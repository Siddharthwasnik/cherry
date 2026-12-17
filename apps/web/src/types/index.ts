// Client-side mirrors of the API DTOs (apps/api/src/services/dto.ts and
// apps/api/src/services/eligibility.service.ts). Keep them in sync.

export type OpportunityCategory =
  | "government_exam"
  | "banking"
  | "state_govt"
  | "technical_govt"
  | "private_it";

export type RecruitmentStatus =
  | "upcoming"
  | "open"
  | "closed"
  | "exam_scheduled"
  | "result_awaited"
  | "archived";

export type DateStatus = "expected" | "announced" | "confirmed" | "revised";

export type DateType =
  | "notification_release"
  | "application_start"
  | "application_end"
  | "exam_date"
  | "result_date"
  | "custom";

export type CandidateCategory = "UR" | "OBC_NCL" | "SC" | "ST" | "EWS";

export type CompletionStatus = "completed" | "pursuing";

export type EligibilityVerdict = "eligible" | "not_eligible" | "needs_review";

export interface User {
  id: string;
  name: string;
  email: string;
  dpdpConsentAt: string | null;
  dpdpConsentVersion: string | null;
  createdAt: string;
}

export interface CandidateProfile {
  id: string;
  dateOfBirth: string | null;
  degree: string;
  branch: string;
  graduationPercentage: number | null;
  completionStatus: CompletionStatus;
  courseDurationYears: number;
  standardDurationYears: number;
  completionYear: number | null;
  category: CandidateCategory;
  pwbdApplicable: boolean;
  pwbdPercentage: number | null;
  annualFamilyIncomeInr: number | null;
  stateDomicile: string | null;
  workExperienceMonths: number;
  activeBacklogs: number;
  skills: string[];
  updatedAt: string;
}

export interface RecruitmentDate {
  id: string;
  dateType: DateType;
  label: string;
  dateValue: string | null;
  status: DateStatus;
  /** True when the date is only an estimate (status === "expected"). */
  isEstimate: boolean;
  source: string | null;
  fetchedAt: string | null;
  verifiedBy: string | null;
  updatedAt: string;
}

export interface NextDeadline {
  id: string;
  dateType: DateType;
  label: string;
  dateValue: string;
  status: DateStatus;
  isEstimate: boolean;
}

export interface Opportunity {
  id: string;
  title: string;
  organization: string;
  category: OpportunityCategory;
  recruitmentStatus: RecruitmentStatus;
  totalVacancies: number | null;
  vacancyNote: string | null;
  officialNotificationPdf: string | null;
  officialApplicationUrl: string | null;
  officialWebsite: string | null;
  isSeeded: boolean;
  notes: string | null;
  dates: RecruitmentDate[];
  nextDeadline: NextDeadline | null;
  createdAt: string;
  updatedAt: string;
}

export interface EligibilityCheck {
  rule: string;
  label: string;
  status: "pass" | "fail" | "unverified";
  message: string;
  details?: Record<string, unknown>;
}

export interface EligibilityEvaluation {
  verdict: EligibilityVerdict;
  checks: EligibilityCheck[];
  ageOnCutoff: number | null;
  effectiveAgeLimits: { minAge: number | null; maxAge: number | null } | null;
}

export interface DashboardResponse {
  summary: {
    total: number;
    byStatus: Partial<Record<RecruitmentStatus, number>>;
  };
  upcoming: Array<{
    id: string;
    opportunityId: string;
    opportunityTitle: string;
    organization: string;
    dateType: DateType;
    label: string;
    dateValue: string;
    status: DateStatus;
    isEstimate: boolean;
    daysAway: number;
  }>;
  recent: Opportunity[];
  eligibility:
    | {
        available: true;
        counts: {
          eligible: number;
          notEligible: number;
          needsReview: number;
          unchecked: number;
        };
      }
    | { available: false; reason: "PROFILE_REQUIRED"; counts: null };
}
