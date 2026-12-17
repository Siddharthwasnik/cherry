import { z } from "zod";
import { dateOnlySchema } from "./dates";
import { CANDIDATE_CATEGORIES } from "./enums";

/**
 * An age relaxation applies when every condition it declares matches.
 * Matching relaxations stack additively (e.g. OBC-NCL +3 and PwBD +10 => +13).
 */
export const ageRelaxationSchema = z
  .object({
    category: z.enum(CANDIDATE_CATEGORIES).optional(),
    pwbd: z.boolean().optional(),
    years: z.number().int().min(0).max(30),
  })
  .refine((value) => value.category !== undefined || value.pwbd !== undefined, {
    message: "A relaxation must target a category, PwBD status, or both",
  });

export const relaxationsSchema = z.object({
  age: z.array(ageRelaxationSchema).default([]),
  notes: z.string().max(500).optional(),
});

export const ruleVersionSchema = z
  .object({
    notificationRef: z.string().trim().max(200).nullable().optional(),
    ageCutoffDate: dateOnlySchema.nullable().optional(),
    minAge: z.number().int().min(14).max(80).nullable().optional(),
    maxAge: z.number().int().min(14).max(80).nullable().optional(),
    relaxations: relaxationsSchema.optional(),
    allowedDegrees: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    allowedBranches: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    minPercentage: z.number().min(0).max(100).nullable().optional(),
    allowFinalYear: z.boolean().optional(),
    maxActiveBacklogs: z.number().int().min(0).max(50).nullable().optional(),
    minExperienceMonths: z.number().int().min(0).max(720).nullable().optional(),
    domicileRequired: z.string().trim().max(80).nullable().optional(),
    requiresStrictDuration: z.boolean().optional(),
    source: z.string().trim().max(500).nullable().optional(),
    verifiedBy: z.string().trim().max(200).nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
  })
  .strict()
  .refine((value) => value.minAge == null || value.maxAge == null || value.minAge <= value.maxAge, {
    message: "minAge cannot be greater than maxAge",
    path: ["minAge"],
  });

export type AgeRelaxation = z.infer<typeof ageRelaxationSchema>;
export type Relaxations = z.infer<typeof relaxationsSchema>;
export type RuleVersionInput = z.infer<typeof ruleVersionSchema>;
