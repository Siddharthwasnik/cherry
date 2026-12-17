import { z } from "zod";
import { topicStatusSchema, topicStrengthSchema } from "./enums";

/** A link attached to a syllabus topic (notes, PYQs, video lectures, ...). */
export const resourceLinkSchema = z
  .object({
    label: z.string().trim().min(1).max(120),
    url: z.string().trim().url().max(2000),
  })
  .strict();

export const topicResourcesSchema = z.array(resourceLinkSchema).max(20);

const nameSchema = z.string().trim().min(1).max(120);
const orderSchema = z.number().int().min(0).max(1000);

export const syllabusQuerySchema = z
  .object({
    opportunityId: z.string().trim().min(1).max(64),
  })
  .strict();

export const createSubjectSchema = z
  .object({
    opportunityId: z.string().trim().min(1).max(64),
    name: nameSchema,
    order: orderSchema.optional(),
  })
  .strict();

export const updateSubjectSchema = z
  .object({
    name: nameSchema.optional(),
    order: orderSchema.optional(),
  })
  .strict();

const topicFields = {
  name: z.string().trim().min(1).max(160),
  order: orderSchema.optional(),
  status: topicStatusSchema.optional(),
  strength: topicStrengthSchema.nullable().optional(),
  questionsSolved: z.number().int().min(0).max(100_000).optional(),
  revisionIntervalDays: z.number().int().min(1).max(365).nullable().optional(),
  resources: topicResourcesSchema.optional(),
};

export const createTopicSchema = z.object(topicFields).strict();

export const updateTopicSchema = z
  .object({
    name: topicFields.name.optional(),
    order: topicFields.order,
    status: topicFields.status,
    strength: topicFields.strength,
    questionsSolved: topicFields.questionsSolved,
    revisionIntervalDays: topicFields.revisionIntervalDays,
    resources: topicFields.resources,
  })
  .strict();

export type ResourceLink = z.infer<typeof resourceLinkSchema>;
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>;
export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>;
export type CreateTopicInput = z.infer<typeof createTopicSchema>;
export type UpdateTopicInput = z.infer<typeof updateTopicSchema>;
export const markTopicRevisedSchema = z
  .object({
    strength: topicStrengthSchema.optional(),
  })
  .strict();

export type MarkTopicRevisedInput = z.infer<typeof markTopicRevisedSchema>;
export type SyllabusQuery = z.infer<typeof syllabusQuerySchema>;

/** API-side syllabus subject record (from Prisma + serialization). */
export type SyllabusSubject = {
  id: string;
  opportunityId: string;
  name: string;
  order: number;
  topics: SyllabusTopic[];
  createdAt: string;
  updatedAt: string;
};

/** API-side syllabus topic record (from Prisma + serialization). */
export type SyllabusTopic = {
  id: string;
  subjectId: string;
  name: string;
  order: number;
  status: "not_started" | "learning" | "revised";
  strength: "strong" | "average" | "weak";
  questionsSolved: number;
  revisionIntervalDays: number | null;
  lastRevisedAt: string | null;
  nextRevisionAt: string | null;
  resources: { label: string; url: string }[];
  createdAt: string;
  updatedAt: string;
};
