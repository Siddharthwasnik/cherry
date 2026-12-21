import type {
  CreateEligibilityRuleVersion,
  EligibilityResult,
} from "@cherry/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";

export interface EligibilityRuleRecord {
  id: string;
  notificationId: string;
  versionNumber: number;
  cutoffDate: Date | null;
  minAgeYears: number | null;
  maxAgeYears: number | null;
  ageRelaxations: unknown;
  education: unknown;
  publishedAt: Date;
  createdById: string;
  createdAt: Date;
}

export interface EligibilityEvaluationRecord {
  id: string;
  userId: string;
  notificationId: string;
  ruleVersionId: string | null;
  resultStatus: EligibilityResult["status"];
  decidingRule: string;
  reasons: unknown;
  evaluatedAt: Date;
}

export interface EligibilityRepository {
  notificationExists(notificationId: string): Promise<boolean>;
  getLatestRuleVersion(
    notificationId: string,
  ): Promise<EligibilityRuleRecord | null>;
  listRuleVersions(
    notificationId: string,
  ): Promise<EligibilityRuleRecord[] | null>;
  createRuleVersion(
    actorId: string,
    notificationId: string,
    input: CreateEligibilityRuleVersion,
  ): Promise<EligibilityRuleRecord | null>;
  createEvaluation(
    userId: string,
    notificationId: string,
    ruleVersionId: string,
    result: EligibilityResult,
  ): Promise<void>;
}

function parseDateOnly(value: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

function toJsonValue(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === null || value === undefined) {
    return Prisma.JsonNull;
  }
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export function createPrismaEligibilityRepository(
  prisma: PrismaClient,
): EligibilityRepository {
  async function notificationExists(notificationId: string): Promise<boolean> {
    const found = await prisma.notification.findUnique({
      where: { id: notificationId },
      select: { id: true },
    });
    return found !== null;
  }

  async function getLatestRuleVersion(
    notificationId: string,
  ): Promise<EligibilityRuleRecord | null> {
    return prisma.eligibilityRuleVersion.findFirst({
      where: { notificationId },
      orderBy: { versionNumber: "desc" },
    });
  }

  async function listRuleVersions(
    notificationId: string,
  ): Promise<EligibilityRuleRecord[] | null> {
    const exists = await notificationExists(notificationId);
    if (!exists) {
      return null;
    }
    return prisma.eligibilityRuleVersion.findMany({
      where: { notificationId },
      orderBy: { versionNumber: "desc" },
    });
  }

  async function createRuleVersion(
    actorId: string,
    notificationId: string,
    input: CreateEligibilityRuleVersion,
  ): Promise<EligibilityRuleRecord | null> {
    return prisma.$transaction(async (tx) => {
      await tx.user.upsert({
        where: { id: actorId },
        create: { id: actorId },
        update: {},
      });

      const notification = await tx.notification.findUnique({
        where: { id: notificationId },
        select: { id: true },
      });
      if (!notification) {
        return null;
      }

      const latest = await tx.eligibilityRuleVersion.findFirst({
        where: { notificationId },
        orderBy: { versionNumber: "desc" },
        select: { versionNumber: true },
      });
      const versionNumber = (latest?.versionNumber ?? 0) + 1;

      const created = await tx.eligibilityRuleVersion.create({
        data: {
          notificationId,
          versionNumber,
          cutoffDate: parseDateOnly(input.cutoffDate),
          minAgeYears: input.minAgeYears,
          maxAgeYears: input.maxAgeYears,
          ageRelaxations: toJsonValue(input.ageRelaxations ?? null),
          education: toJsonValue(input.education ?? null),
          createdById: actorId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "eligibility_rule_version",
          entityId: created.id,
          action: "create",
          beforeJson: Prisma.JsonNull,
          afterJson: JSON.parse(JSON.stringify(created)) as Prisma.InputJsonValue,
        },
      });

      return created;
    });
  }

  async function createEvaluation(
    userId: string,
    notificationId: string,
    ruleVersionId: string,
    result: EligibilityResult,
  ): Promise<void> {
    await prisma.eligibilityEvaluation.create({
      data: {
        userId,
        notificationId,
        ruleVersionId,
        resultStatus: result.status,
        decidingRule: result.decidingRule,
        reasons: JSON.parse(JSON.stringify(result.reasons)) as Prisma.InputJsonValue,
        evaluatedAt: new Date(result.evaluatedAt),
      },
    });
  }

  return {
    notificationExists,
    getLatestRuleVersion,
    listRuleVersions,
    createRuleVersion,
    createEvaluation,
  };
}
