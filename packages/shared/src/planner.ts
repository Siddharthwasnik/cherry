import { z } from "zod";
import { dateOnlySchema } from "./dates";
import { taskPrioritySchema, taskStatusSchema } from "./enums";

const optionalId = z.string().trim().min(1).max(64).nullable().optional();

const dateRangeRefinement = (value: { from?: string; to?: string }) =>
  value.from === undefined || value.to === undefined || value.from <= value.to;

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    notes: z.string().max(2000).nullable().optional(),
    plannedFor: dateOnlySchema,
    durationMinutes: z.number().int().min(5).max(1440).nullable().optional(),
    priority: taskPrioritySchema.nullable().optional(),
    status: taskStatusSchema.optional(),
    opportunityId: optionalId,
    topicId: optionalId,
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    notes: z.string().max(2000).nullable().optional(),
    plannedFor: dateOnlySchema.optional(),
    durationMinutes: z.number().int().min(5).max(1440).nullable().optional(),
    priority: taskPrioritySchema.nullable().optional(),
    status: taskStatusSchema.optional(),
    opportunityId: optionalId,
    topicId: optionalId,
  })
  .strict();

export const taskListQuerySchema = z
  .object({
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    status: taskStatusSchema.optional(),
    opportunityId: z.string().trim().min(1).max(64).optional(),
    sort: z.enum(["planned", "priority"]).default("planned"),
  })
  .strict()
  .refine(dateRangeRefinement, {
    message: "`from` must be on or before `to`",
    path: ["to"],
  });

export const createStudyLogSchema = z
  .object({
    studiedOn: dateOnlySchema,
    minutes: z.number().int().min(1).max(1440),
    opportunityId: optionalId,
    topicId: optionalId,
    notes: z.string().max(1000).nullable().optional(),
  })
  .strict();

export const studyLogQuerySchema = z
  .object({
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    opportunityId: z.string().trim().min(1).max(64).optional(),
  })
  .strict()
  .refine(dateRangeRefinement, {
    message: "`from` must be on or before `to`",
    path: ["to"],
  });

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
export type CreateStudyLogInput = z.infer<typeof createStudyLogSchema>;
export type StudyLogQuery = z.infer<typeof studyLogQuerySchema>;
