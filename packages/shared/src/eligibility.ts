import { z } from "zod";
import { DateOnlySchema, UuidSchema } from "./common.js";
import { CandidateCategorySchema } from "./profile.js";

export const EligibilityResultStatusSchema = z.enum([
  "eligible",
  "not_eligible",
  "cannot_determine",
]);

export const EligibilityCriterionStatusSchema = z.enum([
  "pass",
  "fail",
  "cannot_determine",
]);

const ageRelaxationYearsSchema = z.number().int().min(0).max(30);

export const CategoryAgeRelaxationSchema = z
  .object({
    category: CandidateCategorySchema,
    maxAgeRelaxationYears: ageRelaxationYearsSchema,
  })
  .strict();

export const AgeRelaxationsSchema = z
  .object({
    categories: z.array(CategoryAgeRelaxationSchema).max(10),
    pwbdMaxAgeRelaxationYears: ageRelaxationYearsSchema.nullable(),
    exServicemenMaxAgeRelaxationYears: ageRelaxationYearsSchema.nullable(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.categories.forEach((entry, index) => {
      if (seen.has(entry.category)) {
        ctx.addIssue({
          code: "custom",
          path: ["categories", index, "category"],
          message: "Category relaxation must be unique per category",
        });
      }
      seen.add(entry.category);
    });
  });

const AgeRelaxationsInputSchema = z
  .object({
    categories: z.array(CategoryAgeRelaxationSchema).max(10).optional(),
    pwbdMaxAgeRelaxationYears: ageRelaxationYearsSchema
      .nullable()
      .optional(),
    exServicemenMaxAgeRelaxationYears: ageRelaxationYearsSchema
      .nullable()
      .optional(),
  })
  .strict()
  .transform((value) => ({
    categories: value.categories ?? [],
    pwbdMaxAgeRelaxationYears: value.pwbdMaxAgeRelaxationYears ?? null,
    exServicemenMaxAgeRelaxationYears:
      value.exServicemenMaxAgeRelaxationYears ?? null,
  }))
  .pipe(AgeRelaxationsSchema);

const degreeListSchema = z.array(z.string().trim().min(1).max(80)).max(20);

export const EducationRequirementsSchema = z
  .object({
    requiredDegrees: degreeListSchema.nullable(),
    requiredBranches: degreeListSchema.nullable(),
    minGraduationPercentage: z.number().min(0).max(100).nullable(),
    maxActiveBacklogs: z.number().int().min(0).max(100).nullable(),
    allowPursuing: z.boolean().nullable(),
    allowExtendedDuration: z.boolean().nullable(),
  })
  .strict();

const EducationRequirementsInputSchema = z
  .object({
    requiredDegrees: degreeListSchema.nullable().optional(),
    requiredBranches: degreeListSchema.nullable().optional(),
    minGraduationPercentage: z.number().min(0).max(100).nullable().optional(),
    maxActiveBacklogs: z.number().int().min(0).max(100).nullable().optional(),
    allowPursuing: z.boolean().nullable().optional(),
    allowExtendedDuration: z.boolean().nullable().optional(),
  })
  .strict()
  .transform((value) => ({
    requiredDegrees: value.requiredDegrees ?? null,
    requiredBranches: value.requiredBranches ?? null,
    minGraduationPercentage: value.minGraduationPercentage ?? null,
    maxActiveBacklogs: value.maxActiveBacklogs ?? null,
    allowPursuing: value.allowPursuing ?? null,
    allowExtendedDuration: value.allowExtendedDuration ?? null,
  }))
  .pipe(EducationRequirementsSchema);

const nullableAgeSchema = z.number().int().min(0).max(100).nullable();

export const CreateEligibilityRuleVersionSchema = z
  .object({
    cutoffDate: DateOnlySchema.nullable(),
    minAgeYears: nullableAgeSchema,
    maxAgeYears: nullableAgeSchema,
    ageRelaxations: AgeRelaxationsInputSchema.nullable().optional(),
    education: EducationRequirementsInputSchema.nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.minAgeYears !== null &&
      value.maxAgeYears !== null &&
      value.minAgeYears > value.maxAgeYears
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["maxAgeYears"],
        message: "maxAgeYears must be greater than or equal to minAgeYears",
      });
    }
  });

export const EligibilityRuleVersionSchema = z
  .object({
    id: UuidSchema,
    notificationId: UuidSchema,
    versionNumber: z.number().int().min(1),
    cutoffDate: DateOnlySchema.nullable(),
    minAgeYears: z.number().int().min(0).max(120).nullable(),
    maxAgeYears: z.number().int().min(0).max(120).nullable(),
    ageRelaxations: AgeRelaxationsSchema.nullable(),
    education: EducationRequirementsSchema.nullable(),
    publishedAt: z.iso.datetime(),
    createdById: UuidSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();

export const EligibilityRuleVersionResponseSchema = z
  .object({
    ruleVersion: EligibilityRuleVersionSchema,
  })
  .strict();

export const EligibilityRuleVersionListResponseSchema = z
  .object({
    items: z.array(EligibilityRuleVersionSchema),
  })
  .strict();

export const EligibilityReasonSchema = z
  .object({
    criterion: z.string().min(1).max(80),
    status: EligibilityCriterionStatusSchema,
    message: z.string().min(1).max(500),
  })
  .strict();

export const EligibilityResultSchema = z
  .object({
    notificationId: UuidSchema,
    ruleVersionId: UuidSchema.nullable(),
    ruleVersionNumber: z.number().int().min(1).nullable(),
    cutoffDate: DateOnlySchema.nullable(),
    status: EligibilityResultStatusSchema,
    decidingRule: z.string().min(1).max(80),
    reasons: z.array(EligibilityReasonSchema),
    evaluatedAt: z.iso.datetime(),
  })
  .strict();

export const EligibilityCheckResponseSchema = z
  .object({
    result: EligibilityResultSchema,
  })
  .strict();

export const BatchEligibilityCheckRequestSchema = z
  .object({
    notificationIds: z.array(UuidSchema).min(1).max(50),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.notificationIds.forEach((id, index) => {
      if (seen.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["notificationIds", index],
          message: "Duplicate notification id",
        });
      }
      seen.add(id);
    });
  });

export const EligibilityBatchCheckResponseSchema = z
  .object({
    results: z.array(EligibilityResultSchema),
  })
  .strict();

export type EligibilityResultStatus = z.infer<
  typeof EligibilityResultStatusSchema
>;
export type EligibilityCriterionStatus = z.infer<
  typeof EligibilityCriterionStatusSchema
>;
export type CategoryAgeRelaxation = z.infer<
  typeof CategoryAgeRelaxationSchema
>;
export type AgeRelaxations = z.infer<typeof AgeRelaxationsSchema>;
export type EducationRequirements = z.infer<
  typeof EducationRequirementsSchema
>;
export type CreateEligibilityRuleVersion = z.infer<
  typeof CreateEligibilityRuleVersionSchema
>;
export type EligibilityRuleVersion = z.infer<typeof EligibilityRuleVersionSchema>;
export type EligibilityRuleVersionResponse = z.infer<
  typeof EligibilityRuleVersionResponseSchema
>;
export type EligibilityRuleVersionListResponse = z.infer<
  typeof EligibilityRuleVersionListResponseSchema
>;
export type EligibilityReason = z.infer<typeof EligibilityReasonSchema>;
export type EligibilityResult = z.infer<typeof EligibilityResultSchema>;
export type EligibilityCheckResponse = z.infer<
  typeof EligibilityCheckResponseSchema
>;
export type BatchEligibilityCheckRequest = z.infer<
  typeof BatchEligibilityCheckRequestSchema
>;
export type EligibilityBatchCheckResponse = z.infer<
  typeof EligibilityBatchCheckResponseSchema
>;
