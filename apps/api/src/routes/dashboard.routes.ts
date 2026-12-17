import { Router } from "express";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { serializeOpportunity } from "../services/dto";
import {
  evaluateEligibility,
  type CandidateInput,
  type EligibilityRuleInput,
} from "../services/eligibility.service";
import { daysBetween, formatDateOnly, todayDateOnlyInIST } from "../utils/dates";
import { asyncHandler } from "../utils/errors";

export const dashboardRouter = Router();

dashboardRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const today = todayDateOnlyInIST();

    const [profile, total, statusGroups, upcomingRows, recent, ruleOpportunities] =
      await Promise.all([
        prisma.candidateProfile.findUnique({ where: { userId } }),
        prisma.opportunity.count({ where: { userId } }),
        prisma.opportunity.groupBy({
          by: ["recruitmentStatus"],
          where: { userId },
          _count: { _all: true },
        }),
        prisma.recruitmentDate.findMany({
          where: {
            dateValue: { gte: today },
            opportunity: { userId, recruitmentStatus: { not: "archived" } },
          },
          include: {
            opportunity: { select: { id: true, title: true, organization: true } },
          },
          orderBy: { dateValue: "asc" },
          take: 8,
        }),
        prisma.opportunity.findMany({
          where: { userId },
          include: { dates: true },
          orderBy: { updatedAt: "desc" },
          take: 5,
        }),
        prisma.opportunity.findMany({
          where: { userId, eligibilityRule: { some: { isActive: true } } },
          include: {
            eligibilityRule: { where: { isActive: true }, orderBy: { version: "desc" }, take: 1 },
          },
          take: 200,
        }),
      ]);

    const byStatus = Object.fromEntries(
      statusGroups.map((group) => [group.recruitmentStatus, group._count._all])
    );

    const upcoming = upcomingRows.map((row) => {
      const dateValue = row.dateValue as Date;
      return {
        id: row.id,
        opportunityId: row.opportunity.id,
        opportunityTitle: row.opportunity.title,
        organization: row.opportunity.organization,
        dateType: row.dateType,
        label: row.label,
        dateValue: formatDateOnly(dateValue),
        status: row.status,
        isEstimate: row.status === "expected",
        daysAway: daysBetween(today, dateValue),
      };
    });

    const eligibility = profile
      ? (() => {
          const counts = { eligible: 0, notEligible: 0, needsReview: 0 };

          for (const opportunity of ruleOpportunities) {
            const rule = opportunity.eligibilityRule[0];
            if (!rule) continue;

            const ruleInput: EligibilityRuleInput = {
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

            const candidateInput: CandidateInput = {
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

            const verdict = evaluateEligibility(ruleInput, candidateInput).verdict;
            if (verdict === "eligible") counts.eligible += 1;
            else if (verdict === "not_eligible") counts.notEligible += 1;
            else counts.needsReview += 1;
          }

          return {
            available: true,
            counts: {
              ...counts,
              unchecked: Math.max(total - ruleOpportunities.length, 0),
            },
          };
        })()
      : {
          available: false,
          reason: "PROFILE_REQUIRED" as const,
          counts: null,
        };

    res.json({
      summary: { total, byStatus },
      upcoming,
      recent: recent.map(serializeOpportunity),
      eligibility,
    });
  })
);
