import { z } from "zod";
import { dateOnlySchema } from "./dates";

export const mockTestSectionSchema = z
  .object({
    section: z.string().trim().min(1).max(80),
    totalQuestions: z.number().int().min(1).max(500),
    correct: z.number().int().min(0).max(500),
    timeSpentMinutes: z.number().int().min(0).max(600).optional(),
  })
  .strict()
  .refine((value) => value.correct <= value.totalQuestions, {
    message: "correct cannot exceed totalQuestions",
    path: ["correct"],
  });

export const mockTestSectionsSchema = z.array(mockTestSectionSchema).max(20);

const mockTestFields = {
  name: z.string().trim().min(1).max(160),
  takenOn: dateOnlySchema,
  score: z.number().min(0).max(100_000),
  maxScore: z.number().min(1).max(100_000),
  accuracyPercent: z.number().min(0).max(100).nullable().optional(),
  timeSpentMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  opportunityId: z.string().trim().min(1).max(64).nullable().optional(),
  sectionBreakdown: mockTestSectionsSchema.nullable().optional(),
};

const scoreWithinMax = (value: { score?: number; maxScore?: number }) =>
  value.score === undefined || value.maxScore === undefined || value.score <= value.maxScore;

export const createMockTestSchema = z
  .object(mockTestFields)
  .strict()
  .refine(scoreWithinMax, {
    message: "score cannot exceed maxScore",
    path: ["score"],
  });

export const updateMockTestSchema = z
  .object({
    name: mockTestFields.name.optional(),
    takenOn: mockTestFields.takenOn.optional(),
    score: mockTestFields.score.optional(),
    maxScore: mockTestFields.maxScore.optional(),
    accuracyPercent: mockTestFields.accuracyPercent,
    timeSpentMinutes: mockTestFields.timeSpentMinutes,
    opportunityId: mockTestFields.opportunityId,
    sectionBreakdown: mockTestFields.sectionBreakdown,
  })
  .strict()
  .refine(scoreWithinMax, {
    message: "score cannot exceed maxScore",
    path: ["score"],
  });

export type MockTestSection = z.infer<typeof mockTestSectionSchema>;
export type CreateMockTestInput = z.infer<typeof createMockTestSchema>;
export type UpdateMockTestInput = z.infer<typeof updateMockTestSchema>;
