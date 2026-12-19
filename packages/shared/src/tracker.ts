import { z } from "zod";
import { DateOnlySchema, UuidSchema } from "./common.js";

export const TrackedExamStatusSchema = z.enum([
  "saved",
  "preparing",
  "applied",
  "admit_card",
  "exam_done",
  "result_awaited",
  "archived",
]);

export const ExamDateTypeSchema = z.enum([
  "notification_release",
  "application_start",
  "application_end",
  "exam_date",
  "result_date",
  "custom",
]);

export const DateStatusSchema = z.enum([
  "expected",
  "announced",
  "confirmed",
  "revised",
]);

export const SyllabusProgressSchema = z
  .object({
    completed: z.number().int().min(0),
    total: z.number().int().min(0),
  })
  .strict();

export const SyllabusItemSchema = z
  .object({
    id: UuidSchema,
    trackedExamId: UuidSchema,
    title: z.string().min(1).max(120),
    isCompleted: z.boolean(),
    completedAt: z.iso.datetime().nullable(),
    position: z.number().int().min(0),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const TrackedExamDateSchema = z
  .object({
    id: UuidSchema,
    trackedExamId: UuidSchema,
    label: z.string().min(1).max(80),
    dateType: ExamDateTypeSchema,
    dateValue: DateOnlySchema.nullable(),
    status: DateStatusSchema,
    source: z.string().min(1).max(500).nullable(),
    fetchedAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const TrackedExamSummarySchema = z
  .object({
    id: UuidSchema,
    name: z.string().min(1).max(120),
    organization: z.string().min(1).max(120).nullable(),
    status: TrackedExamStatusSchema,
    syllabusProgress: SyllabusProgressSchema,
    nextDate: TrackedExamDateSchema.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const TrackedExamDetailSchema = TrackedExamSummarySchema.extend({
  notes: z.string().max(2000).nullable(),
  dates: z.array(TrackedExamDateSchema),
  syllabusItems: z.array(SyllabusItemSchema),
}).strict();

export const TrackedExamResponseSchema = z
  .object({
    exam: TrackedExamDetailSchema,
  })
  .strict();

export const TrackedExamListResponseSchema = z
  .object({
    items: z.array(TrackedExamSummarySchema),
    nextCursor: UuidSchema.nullable(),
  })
  .strict();

export const TrackedExamDateResponseSchema = z
  .object({
    date: TrackedExamDateSchema,
  })
  .strict();

export const ListExamsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: UuidSchema.optional(),
    status: TrackedExamStatusSchema.optional(),
  })
  .strict();

const TrackedExamFieldsSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    organization: z.string().trim().min(1).max(120).nullable().optional(),
    status: TrackedExamStatusSchema.optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const CreateTrackedExamSchema = TrackedExamFieldsSchema;

export const UpdateTrackedExamSchema = TrackedExamFieldsSchema.partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

const TrackedExamDateFieldsSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    dateType: ExamDateTypeSchema,
    dateValue: DateOnlySchema.nullable().optional(),
    status: DateStatusSchema.default("expected"),
    source: z.string().trim().min(1).max(500).nullable().optional(),
  })
  .strict();

export const CreateTrackedExamDateSchema =
  TrackedExamDateFieldsSchema.superRefine((value, ctx) => {
    if (
      value.status !== "expected" &&
      (value.source === undefined || value.source === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["source"],
        message:
          "Source is required for announced, confirmed or revised dates",
      });
    }

    if (
      (value.status === "confirmed" || value.status === "revised") &&
      (value.dateValue === undefined || value.dateValue === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["dateValue"],
        message: "A date value is required for confirmed or revised dates",
      });
    }
  });

export const UpdateTrackedExamDateSchema = TrackedExamDateFieldsSchema.partial()
  // A patch must not silently receive the create-time default status.
  .extend({ status: DateStatusSchema.optional() })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export const CreateSyllabusItemSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    position: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();

export const UpdateSyllabusItemSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    isCompleted: z.boolean().optional(),
    position: z.number().int().min(0).max(100_000).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export const SyllabusMutationResponseSchema = z
  .object({
    item: SyllabusItemSchema,
    progress: SyllabusProgressSchema,
  })
  .strict();

export type TrackedExamStatus = z.infer<typeof TrackedExamStatusSchema>;
export type ExamDateType = z.infer<typeof ExamDateTypeSchema>;
export type DateStatus = z.infer<typeof DateStatusSchema>;
export type SyllabusProgress = z.infer<typeof SyllabusProgressSchema>;
export type SyllabusItem = z.infer<typeof SyllabusItemSchema>;
export type TrackedExamDate = z.infer<typeof TrackedExamDateSchema>;
export type TrackedExamSummary = z.infer<typeof TrackedExamSummarySchema>;
export type TrackedExamDetail = z.infer<typeof TrackedExamDetailSchema>;
export type TrackedExamResponse = z.infer<typeof TrackedExamResponseSchema>;
export type TrackedExamListResponse = z.infer<
  typeof TrackedExamListResponseSchema
>;
export type TrackedExamDateResponse = z.infer<
  typeof TrackedExamDateResponseSchema
>;
export type ListExamsQuery = z.infer<typeof ListExamsQuerySchema>;
export type CreateTrackedExam = z.infer<typeof CreateTrackedExamSchema>;
export type UpdateTrackedExam = z.infer<typeof UpdateTrackedExamSchema>;
export type CreateTrackedExamDate = z.infer<typeof CreateTrackedExamDateSchema>;
export type UpdateTrackedExamDate = z.infer<typeof UpdateTrackedExamDateSchema>;
export type CreateSyllabusItem = z.infer<typeof CreateSyllabusItemSchema>;
export type UpdateSyllabusItem = z.infer<typeof UpdateSyllabusItemSchema>;
export type SyllabusMutationResponse = z.infer<
  typeof SyllabusMutationResponseSchema
>;
