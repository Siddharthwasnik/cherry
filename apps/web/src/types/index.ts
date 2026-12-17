// Client-side mirrors of the API DTOs (apps/api/src/services/dto.ts and
// apps/api/src/services/eligibility.service.ts). Enum unions come from the
// shared package so they cannot drift from the API's validation schemas.

import type {
  CandidateCategory,
  CompletionStatus,
  DateStatus,
  DateType,
  OpportunityCategory,
  RecruitmentStatus,
} from "@cherry/shared";

export type {
  CandidateCategory,
  CompletionStatus,
  DateStatus,
  DateType,
  OpportunityCategory,
  RecruitmentStatus,
};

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
