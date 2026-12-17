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

export const TOPIC_STATUSES = ["not_started", "learning", "revised"] as const;
export const TOPIC_STRENGTHS = ["strong", "average", "weak"] as const;
export const TASK_STATUSES = ["todo", "in_progress", "done", "skipped"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export const APPLICATION_STATUSES = [
  "saved",
  "preparing",
  "applied",
  "admit_card",
  "exam_done",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
] as const;
export const DOCUMENT_STATUSES = ["pending", "uploaded", "verified"] as const;
export const DOCUMENT_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
/** Maximum size of a single uploaded application document (10 MB). */
export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const candidateCategorySchema = z.enum(CANDIDATE_CATEGORIES);
export const completionStatusSchema = z.enum(COMPLETION_STATUSES);
export const opportunityCategorySchema = z.enum(OPPORTUNITY_CATEGORIES);
export const recruitmentStatusSchema = z.enum(RECRUITMENT_STATUSES);
export const dateStatusSchema = z.enum(DATE_STATUSES);
export const dateTypeSchema = z.enum(DATE_TYPES);
export const topicStatusSchema = z.enum(TOPIC_STATUSES);
export const topicStrengthSchema = z.enum(TOPIC_STRENGTHS);
export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);
export const applicationStatusSchema = z.enum(APPLICATION_STATUSES);
export const documentStatusSchema = z.enum(DOCUMENT_STATUSES);
export const documentContentTypeSchema = z.enum(DOCUMENT_CONTENT_TYPES);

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
export type TopicStatus = z.infer<typeof topicStatusSchema>;
export type TopicStrength = z.infer<typeof topicStrengthSchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type TaskPriority = z.infer<typeof taskPrioritySchema>;
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;
export type DocumentStatus = z.infer<typeof documentStatusSchema>;
export type DocumentContentType = z.infer<typeof documentContentTypeSchema>;
