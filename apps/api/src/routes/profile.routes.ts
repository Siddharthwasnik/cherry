import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { serializeProfile } from "../services/dto";
import { parseDateOnly } from "../utils/dates";
import { ApiErrors, asyncHandler } from "../utils/errors";
import {
  candidateCategorySchema,
  completionStatusSchema,
  nullableDateOnlySchema,
} from "../validators/enums";

export const profileRouter = Router();

const profileSchema = z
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

type ProfilePayload = z.infer<typeof profileSchema>;

function toProfileData(payload: ProfilePayload): Prisma.CandidateProfileUncheckedUpdateInput {
  const data: Prisma.CandidateProfileUncheckedUpdateInput = {};

  if (payload.dateOfBirth !== undefined) {
    data.dateOfBirth = payload.dateOfBirth === null ? null : parseDateOnly(payload.dateOfBirth);
  }
  if (payload.degree !== undefined) data.degree = payload.degree;
  if (payload.branch !== undefined) data.branch = payload.branch;
  if (payload.graduationPercentage !== undefined)
    data.graduationPercentage = payload.graduationPercentage;
  if (payload.completionStatus !== undefined) data.completionStatus = payload.completionStatus;
  if (payload.courseDurationYears !== undefined)
    data.courseDurationYears = payload.courseDurationYears;
  if (payload.standardDurationYears !== undefined)
    data.standardDurationYears = payload.standardDurationYears;
  if (payload.completionYear !== undefined) data.completionYear = payload.completionYear;
  if (payload.category !== undefined) data.category = payload.category;
  if (payload.pwbdApplicable !== undefined) data.pwbdApplicable = payload.pwbdApplicable;
  if (payload.pwbdPercentage !== undefined) data.pwbdPercentage = payload.pwbdPercentage;
  if (payload.annualFamilyIncomeInr !== undefined)
    data.annualFamilyIncomeInr = payload.annualFamilyIncomeInr;
  if (payload.stateDomicile !== undefined) data.stateDomicile = payload.stateDomicile;
  if (payload.workExperienceMonths !== undefined)
    data.workExperienceMonths = payload.workExperienceMonths;
  if (payload.activeBacklogs !== undefined) data.activeBacklogs = payload.activeBacklogs;
  if (payload.skills !== undefined) data.skills = payload.skills;

  return data;
}

profileRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);

    const profile = await prisma.candidateProfile.findUnique({ where: { userId } });

    res.json({ profile: profile ? serializeProfile(profile) : null });
  })
);

profileRouter.put(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const payload = profileSchema.parse(req.body);

    // Sensitive fields may only be stored once consent is on record.
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { dpdpConsentAt: true },
    });

    if (!user) {
      throw ApiErrors.unauthorized("Session no longer valid");
    }
    if (!user.dpdpConsentAt) {
      throw ApiErrors.consentRequired();
    }

    const data = toProfileData(payload);

    // Guard the PwBD consistency rule against the merged (existing + new) state.
    if (data.pwbdPercentage !== undefined && data.pwbdPercentage !== null) {
      const existing = await prisma.candidateProfile.findUnique({
        where: { userId },
        select: { pwbdApplicable: true },
      });
      const pwbdApplicable =
        payload.pwbdApplicable ?? existing?.pwbdApplicable ?? false;
      if (!pwbdApplicable) {
        throw ApiErrors.badRequest(
          "pwbdPercentage can only be set when pwbdApplicable is true"
        );
      }
    }

    const profile = await prisma.candidateProfile.upsert({
      where: { userId },
      create: { ...(data as Prisma.CandidateProfileUncheckedCreateInput), userId },
      update: data,
    });

    res.json({ profile: serializeProfile(profile) });
  })
);
