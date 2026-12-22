import { z } from "zod";

export const StudyPlanStateSchema = z.enum([
  "active",
  "no_exams",
  "no_exam_date",
  "exam_passed",
  "no_topics",
  "all_topics_completed",
]);

export type StudyPlanState = z.infer<typeof StudyPlanStateSchema>;

export const StudyPlanTaskSchema = z.object({
  taskId: z.string().uuid(),
  topicKey: z.string(),
  title: z.string().min(1).max(120),
  planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shared: z.boolean(),
  linkedExamIds: z.array(z.string().uuid()),
  linkedSyllabusItemIds: z.array(z.string().uuid()),
  examDate: z.string().nullable(),
  examDateStatus: z.string().nullable(),
  isEstimate: z.boolean().default(false),
  isCompleted: z.boolean().default(false),
});

export type StudyPlanTask = z.infer<typeof StudyPlanTaskSchema>;

export const StudyPlanDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tasks: z.array(StudyPlanTaskSchema),
  totalTopics: z.number().int().min(0),
  completedTopics: z.number().int().min(0),
});

export type StudyPlanDay = z.infer<typeof StudyPlanDaySchema>;

export const StudyTopicOverlapSchema = z.object({
  topicKey: z.string(),
  title: z.string().min(1).max(120),
  linkedExamIds: z.array(z.string().uuid()),
  linkedSyllabusItemCount: z.number().int().min(1),
  scheduledEarliestDate: z.string().nullable(),
});

export type StudyTopicOverlap = z.infer<typeof StudyTopicOverlapSchema>;

export const StudyPlanSummarySchema = z.object({
  remainingUniqueTopics: z.number().int().min(0),
  sharedTopicCount: z.number().int().min(0),
  streakCurrent: z.number().int().min(0),
  streakLongest: z.number().int().min(0),
  lastActivityDate: z.string().nullable(),
  state: StudyPlanStateSchema,
  message: z.string(),
});

export type StudyPlanSummary = z.infer<typeof StudyPlanSummarySchema>;

export const StudyPlanResponseSchema = z.object({
  state: StudyPlanStateSchema,
  message: z.string(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  summary: StudyPlanSummarySchema,
  days: z.array(StudyPlanDaySchema),
  overlaps: z.array(StudyTopicOverlapSchema),
  passedExams: z.array(
    z.object({
      examId: z.string().uuid(),
      examName: z.string().min(1),
      daysSincePassed: z.number().int().min(0),
    }),
  ),
});

export type StudyPlanResponse = z.infer<typeof StudyPlanResponseSchema>;

export const UpdateStudyPlanTaskSchema = z.object({
  isCompleted: z.boolean(),
});

export type UpdateStudyPlanTask = z.infer<typeof UpdateStudyPlanTaskSchema>;

export const UpdateStudyPlanTaskResponseSchema = z
  .object({
    updated: z.literal(true),
    studyPlan: StudyPlanResponseSchema,
  })
  .strict();

export type UpdateStudyPlanTaskResponse = z.infer<
  typeof UpdateStudyPlanTaskResponseSchema
>;

export type TopicKey = string;

// Normalized key for shared-topic deduping: trim, lowercase, collapse spaces
export function normalizeTopicTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(
      /(^|\s)(\S)/g,
      (_match: string, p1: string, p2: string) => p1 + p2.toUpperCase(),
    );
}

