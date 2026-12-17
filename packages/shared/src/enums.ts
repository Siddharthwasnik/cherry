import { z } from "zod";

export const CANDIDATE_CATEGORIES = ["UR", "OBC_NCL", "SC", "ST", "EWS"] as const;
export const COMPLETION_STATUSES = ["completed", "pursuing"] as const;
export const OPPORTUNITY_CATEGORIES = [
  "government_exam",
  "banking",
  "state_govt",
  "technical_govt",
  "private_it",
] as const;
export const RECRUITMENT_STATUSES = [
  "upcoming",
  "open",
  "closed",
  "exam_scheduled",
  "result_awaited",
  "archived",
] as const;
export const DATE_STATUSES = ["expected", "announced", "confirmed", "revised"] as const;
export const DATE_TYPES = [
  "notification_release",
  "application_start",
  "application_end",
  "exam_date",
  "result_date",
  "custom",
] as const;

export const candidateCategorySchema = z.enum(CANDIDATE_CATEGORIES);
export const completionStatusSchema = z.enum(COMPLETION_STATUSES);
export const opportunityCategorySchema = z.enum(OPPORTUNITY_CATEGORIES);
export const recruitmentStatusSchema = z.enum(RECRUITMENT_STATUSES);
export const dateStatusSchema = z.enum(DATE_STATUSES);
export const dateTypeSchema = z.enum(DATE_TYPES);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CandidateCategory = z.infer<typeof candidateCategorySchema>;
export type CompletionStatus = z.infer<typeof completionStatusSchema>;
export type OpportunityCategory = z.infer<typeof opportunityCategorySchema>;
export type RecruitmentStatus = z.infer<typeof recruitmentStatusSchema>;
export type DateStatus = z.infer<typeof dateStatusSchema>;
export type DateType = z.infer<typeof dateTypeSchema>;
