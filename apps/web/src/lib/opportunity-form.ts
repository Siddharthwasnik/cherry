import type {
  OpportunityCategory,
  OpportunityFields,
  RecruitmentStatus,
} from "@cherry/shared";
import type { Opportunity } from "@/types";

/** Editable state for the create/edit opportunity dialog (everything as strings). */
export interface OpportunityFormValues {
  title: string;
  organization: string;
  category: OpportunityCategory;
  recruitmentStatus: RecruitmentStatus;
  totalVacancies: string;
  vacancyNote: string;
  officialNotificationPdf: string;
  officialApplicationUrl: string;
  officialWebsite: string;
  notes: string;
}

export function emptyOpportunityFormValues(): OpportunityFormValues {
  return {
    title: "",
    organization: "",
    category: "government_exam",
    recruitmentStatus: "upcoming",
    totalVacancies: "",
    vacancyNote: "",
    officialNotificationPdf: "",
    officialApplicationUrl: "",
    officialWebsite: "",
    notes: "",
  };
}

export function opportunityToFormValues(opportunity: Opportunity): OpportunityFormValues {
  return {
    title: opportunity.title,
    organization: opportunity.organization,
    category: opportunity.category,
    recruitmentStatus: opportunity.recruitmentStatus,
    totalVacancies: opportunity.totalVacancies !== null ? String(opportunity.totalVacancies) : "",
    vacancyNote: opportunity.vacancyNote ?? "",
    officialNotificationPdf: opportunity.officialNotificationPdf ?? "",
    officialApplicationUrl: opportunity.officialApplicationUrl ?? "",
    officialWebsite: opportunity.officialWebsite ?? "",
    notes: opportunity.notes ?? "",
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

/**
 * Converts form state into the create/update payload. Cleared optional fields
 * become `null` so they are removed on the server; invalid values pass through
 * for the shared Zod schemas to flag on the matching field.
 */
export function opportunityFormValuesToPayload(values: OpportunityFormValues): OpportunityFields {
  return {
    title: values.title.trim(),
    organization: values.organization.trim(),
    category: values.category,
    recruitmentStatus: values.recruitmentStatus,
    totalVacancies: nullableNumber(values.totalVacancies),
    vacancyNote: textOrNull(values.vacancyNote),
    officialNotificationPdf: textOrNull(values.officialNotificationPdf),
    officialApplicationUrl: textOrNull(values.officialApplicationUrl),
    officialWebsite: textOrNull(values.officialWebsite),
    notes: values.notes.trim() === "" ? null : values.notes,
  };
}
