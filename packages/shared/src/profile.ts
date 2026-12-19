import { z } from "zod";
import { DateOnlySchema } from "./common.js";

export const CandidateCategorySchema = z.enum([
  "UR",
  "OBC_NCL",
  "SC",
  "ST",
  "EWS",
]);

export const GenderSchema = z.enum([
  "female",
  "male",
  "other",
  "prefer_not_to_say",
]);

export const CompletionStatusSchema = z.enum(["completed", "pursuing"]);

const SkillsSchema = z.array(z.string().trim().min(1).max(40)).max(50);
const PreparedExamsSchema = z
  .array(z.string().trim().min(1).max(80))
  .max(20);

export const JobPreferencesSchema = z
  .object({
    preferredSectors: z
      .array(
        z.enum([
          "government",
          "banking",
          "private_it",
          "psu",
          "defence",
          "other",
        ]),
      )
      .max(10)
      .default([]),
    preferredRoles: z
      .array(z.string().trim().min(1).max(60))
      .max(20)
      .default([]),
    preferredLocations: z
      .array(z.string().trim().min(1).max(60))
      .max(20)
      .default([]),
    workMode: z.enum(["onsite", "hybrid", "remote", "any"]).optional(),
  })
  .strict();

const CandidateProfileFieldsSchema = z
  .object({
    dateOfBirth: DateOnlySchema.nullable(),
    gender: GenderSchema.nullable(),
    category: CandidateCategorySchema.nullable(),
    degree: z.string().trim().min(1).max(80).nullable(),
    branch: z.string().trim().min(1).max(80).nullable(),
    graduationPercentage: z.number().min(0).max(100).nullable(),
    completionStatus: CompletionStatusSchema.nullable(),
    courseDurationYears: z.number().int().min(1).max(10).nullable(),
    standardDurationYears: z.number().int().min(1).max(10).nullable(),
    completionYear: z.number().int().min(1980).max(2100).nullable(),
    activeBacklogs: z.number().int().min(0).max(100).nullable(),
    workExperienceMonths: z.number().int().min(0).max(720).nullable(),
    skills: SkillsSchema,
    pwbdApplicable: z.boolean(),
    pwbdPercentage: z.number().int().min(0).max(100).nullable(),
    annualFamilyIncomeInr: z
      .number()
      .int()
      .min(0)
      .max(100_000_000_000)
      .nullable(),
    stateDomicile: z.string().trim().min(1).max(80).nullable(),
    jobPreferences: JobPreferencesSchema.nullable(),
    preparedExams: PreparedExamsSchema,
  })
  .strict();

const pwbdIsConsistent = (value: {
  pwbdApplicable?: boolean;
  pwbdPercentage?: number | null;
}): boolean =>
  value.pwbdApplicable !== false ||
  value.pwbdPercentage === undefined ||
  value.pwbdPercentage === null;

/**
 * Complete profile input. Omitted array fields default to an empty list and
 * null is rejected; the API merges a PATCH over these defaults when it
 * creates the profile row.
 */
export const CandidateProfileCreateSchema = CandidateProfileFieldsSchema.extend(
  {
    skills: SkillsSchema.default([]),
    pwbdApplicable: z.boolean().default(false),
    preparedExams: PreparedExamsSchema.default([]),
  },
).refine(pwbdIsConsistent, {
  message: "PwBD percentage can only be set when PwBD applies",
  path: ["pwbdPercentage"],
});

export const CandidateProfileSchema = CandidateProfileFieldsSchema.extend({
  id: z.uuid(),
  userId: z.uuid(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).refine(pwbdIsConsistent, {
  message: "PwBD percentage can only be set when PwBD applies",
  path: ["pwbdPercentage"],
});

export const CandidateProfilePatchSchema = CandidateProfileFieldsSchema.partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one profile field is required",
  })
  .refine(pwbdIsConsistent, {
    message: "PwBD percentage can only be set when PwBD applies",
    path: ["pwbdPercentage"],
  });

export const ProfileResponseSchema = z
  .object({
    profile: CandidateProfileSchema.nullable(),
  })
  .strict();

export type CandidateCategory = z.infer<typeof CandidateCategorySchema>;
export type Gender = z.infer<typeof GenderSchema>;
export type CompletionStatus = z.infer<typeof CompletionStatusSchema>;
export type JobPreferences = z.infer<typeof JobPreferencesSchema>;
export type CandidateProfileCreate = z.infer<
  typeof CandidateProfileCreateSchema
>;
export type CandidateProfile = z.infer<typeof CandidateProfileSchema>;
export type CandidateProfilePatch = z.infer<typeof CandidateProfilePatchSchema>;
export type ProfileResponse = z.infer<typeof ProfileResponseSchema>;
