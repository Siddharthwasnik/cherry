import { z } from "zod";
import { nullableDateOnlySchema } from "./dates";
import {
  dateStatusSchema,
  dateTypeSchema,
  opportunityCategorySchema,
  recruitmentStatusSchema,
} from "./enums";

export const opportunityFields = z.object({
  title: z.string().trim().min(2).max(200),
  organization: z.string().trim().min(2).max(200),
  category: opportunityCategorySchema,
  recruitmentStatus: recruitmentStatusSchema.optional(),
  totalVacancies: z.number().int().min(0).max(10_000_000).nullable().optional(),
  vacancyNote: z.string().trim().max(500).nullable().optional(),
  officialNotificationPdf: z.string().url().max(2000).nullable().optional(),
  officialApplicationUrl: z.string().url().max(2000).nullable().optional(),
  officialWebsite: z.string().url().max(2000).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});

export const recruitmentDateInput = z
  .object({
    dateType: dateTypeSchema,
    label: z.string().trim().min(1).max(120),
    dateValue: nullableDateOnlySchema.optional(),
    status: dateStatusSchema.optional(),
    source: z.string().trim().max(500).nullable().optional(),
    fetchedAt: z.string().datetime().nullable().optional(),
    verifiedBy: z.string().trim().max(200).nullable().optional(),
  })
  .strict();

export const createOpportunitySchema = opportunityFields
  .extend({ dates: z.array(recruitmentDateInput).max(50).optional() })
  .strict();

export const updateOpportunitySchema = opportunityFields.partial().strict();
export const updateDateSchema = recruitmentDateInput.partial().strict();

export const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: opportunityCategorySchema.optional(),
  status: recruitmentStatusSchema.optional(),
  sort: z.enum(["deadline", "updatedAt", "createdAt", "title"]).default("deadline"),
  order: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type OpportunityFields = z.infer<typeof opportunityFields>;
export type CreateOpportunityInput = z.infer<typeof createOpportunitySchema>;
export type UpdateOpportunityInput = z.infer<typeof updateOpportunitySchema>;
export type RecruitmentDateInput = z.infer<typeof recruitmentDateInput>;
export type UpdateDateInput = z.infer<typeof updateDateSchema>;
export type OpportunityListQuery = z.infer<typeof listQuerySchema>;
export type OpportunityListQueryInput = z.input<typeof listQuerySchema>;
