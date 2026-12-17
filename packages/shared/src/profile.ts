import { z } from "zod";
import { nullableDateOnlySchema } from "./dates";
import { candidateCategorySchema, completionStatusSchema } from "./enums";

export const profileSchema = z
  .object({
    dateOfBirth: nullableDateOnlySchema.optional(),
    degree: z.string().trim().min(1).max(80).optional(),
    branch: z.string().trim().min(1).max(80).optional(),
    graduationPercentage: z.number().min(0).max(100).nullable().optional(),
    completionStatus: completionStatusSchema.optional(),
    courseDurationYears: z.number().int().min(1).max(10).optional(),
    standardDurationYears: z.number().int().min(1).max(10).optional(),
    completionYear: z.number().int().min(1980).max(2100).nullable().optional(),
    category: candidateCategorySchema.optional(),
    pwbdApplicable: z.boolean().optional(),
    pwbdPercentage: z.number().int().min(0).max(100).nullable().optional(),
    annualFamilyIncomeInr: z.number().int().min(0).max(100_000_000_000).nullable().optional(),
    stateDomicile: z.string().trim().min(1).max(80).nullable().optional(),
    workExperienceMonths: z.number().int().min(0).max(720).optional(),
    activeBacklogs: z.number().int().min(0).max(100).optional(),
    skills: z.array(z.string().trim().min(1).max(40)).max(50).optional(),
  })
  .strict();

export type ProfileInput = z.infer<typeof profileSchema>;
