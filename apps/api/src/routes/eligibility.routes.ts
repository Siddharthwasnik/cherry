import type { CandidateProfile, EligibilityRuleVersion } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { serializeRuleVersion } from "../services/dto";
import {
  evaluateEligibility,
  missingRuleEvaluation,
  relaxationsSchema,
  type CandidateInput,
  type EligibilityRuleInput,
} from "../services/eligibility.service";
import { parseDateOnly } from "../utils/dates";
import { ApiError, ApiErrors, asyncHandler } from "../utils/errors";
import { routeParam } from "../utils/http";
import { dateOnlySchema } from "../validators/enums";

export const eligibilityRouter = Router();

const ruleVersionSchema = z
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

function toCandidateInput(profile: CandidateProfile): CandidateInput {
  return {
    dateOfBirth: profile.dateOfBirth,
    degree: profile.degree,
    branch: profile.branch,
    graduationPercentage: profile.graduationPercentage,
    completionStatus: profile.completionStatus,
    courseDurationYears: profile.courseDurationYears,
    standardDurationYears: profile.standardDurationYears,
    category: profile.category,
    pwbdApplicable: profile.pwbdApplicable,
    stateDomicile: profile.stateDomicile,
    workExperienceMonths: profile.workExperienceMonths,
    activeBacklogs: profile.activeBacklogs,
  };
}

function toRuleInput(rule: EligibilityRuleVersion): EligibilityRuleInput {
  return {
    ageCutoffDate: rule.ageCutoffDate,
    minAge: rule.minAge,
    maxAge: rule.maxAge,
    relaxationsJson: rule.relaxationsJson,
    allowedDegrees: rule.allowedDegrees,
    allowedBranches: rule.allowedBranches,
    minPercentage: rule.minPercentage,
    allowFinalYear: rule.allowFinalYear,
    maxActiveBacklogs: rule.maxActiveBacklogs,
    minExperienceMonths: rule.minExperienceMonths,
    domicileRequired: rule.domicileRequired,
    requiresStrictDuration: rule.requiresStrictDuration,
    verifiedBy: rule.verifiedBy,
  };
}

async function getOwnedOpportunity(userId: string, opportunityId: string) {
  const opportunity = await prisma.opportunity.findFirst({
    where: { id: opportunityId, userId },
    select: { id: true, title: true, organization: true },
  });

  if (!opportunity) {
    throw ApiErrors.notFound("Opportunity not found");
  }

  return opportunity;
}

async function getActiveRule(opportunityId: string) {
  return prisma.eligibilityRuleVersion.findFirst({
    where: { opportunityId, isActive: true },
    orderBy: { version: "desc" },
  });
}

async function getProfileOrThrow(userId: string) {
  const profile = await prisma.candidateProfile.findUnique({ where: { userId } });

  if (!profile) {
    throw new ApiError(409, "PROFILE_REQUIRED", "Complete your profile before checking eligibility");
  }

  return profile;
}

eligibilityRouter.get(
  "/:opportunityId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const opportunity = await getOwnedOpportunity(userId, routeParam(req, "opportunityId"));
    const [profile, rule] = await Promise.all([
      getProfileOrThrow(userId),
      getActiveRule(opportunity.id),
    ]);

    if (!rule) {
      res.json({
        opportunity,
        ruleVersion: null,
        evaluation: missingRuleEvaluation(),
      });
      return;
    }

    res.json({
      opportunity,
      ruleVersion: serializeRuleVersion(rule),
      evaluation: evaluateEligibility(toRuleInput(rule), toCandidateInput(profile)),
    });
  })
);

eligibilityRouter.get(
  "/:opportunityId/rules",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const opportunity = await getOwnedOpportunity(userId, routeParam(req, "opportunityId"));

    const rules = await prisma.eligibilityRuleVersion.findMany({
      where: { opportunityId: opportunity.id },
      orderBy: { version: "desc" },
    });

    res.json({ rules: rules.map(serializeRuleVersion) });
  })
);

eligibilityRouter.post(
  "/:opportunityId/rules",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = ruleVersionSchema.parse(req.body);
    const opportunity = await getOwnedOpportunity(userId, routeParam(req, "opportunityId"));

    const latest = await prisma.eligibilityRuleVersion.findFirst({
      where: { opportunityId: opportunity.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });

    const nextVersion = (latest?.version ?? 0) + 1;

    const [, created] = await prisma.$transaction([
      prisma.eligibilityRuleVersion.updateMany({
        where: { opportunityId: opportunity.id, isActive: true },
        data: { isActive: false },
      }),
      prisma.eligibilityRuleVersion.create({
        data: {
          opportunityId: opportunity.id,
          version: nextVersion,
          isActive: true,
          notificationRef: body.notificationRef ?? null,
          ageCutoffDate:
            body.ageCutoffDate === undefined || body.ageCutoffDate === null
              ? null
              : parseDateOnly(body.ageCutoffDate),
          minAge: body.minAge ?? null,
          maxAge: body.maxAge ?? null,
          relaxationsJson: body.relaxations ?? {},
          allowedDegrees: body.allowedDegrees ?? [],
          allowedBranches: body.allowedBranches ?? [],
          minPercentage: body.minPercentage ?? null,
          allowFinalYear: body.allowFinalYear ?? false,
          maxActiveBacklogs: body.maxActiveBacklogs ?? null,
          minExperienceMonths: body.minExperienceMonths ?? null,
          domicileRequired: body.domicileRequired ?? null,
          requiresStrictDuration: body.requiresStrictDuration ?? true,
          source: body.source ?? null,
          verifiedBy: body.verifiedBy ?? null,
          notes: body.notes ?? null,
        },
      }),
    ]);

    res.status(201).json({ ruleVersion: serializeRuleVersion(created) });
  })
);
