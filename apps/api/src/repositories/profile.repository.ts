import type {
  CandidateCategory,
  CandidateProfileCreate,
  CandidateProfilePatch,
  CompletionStatus,
  Gender,
  JobPreferences,
} from "@cherry/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";

export interface ProfileRecord {
  id: string;
  userId: string;
  dateOfBirth: Date | null;
  gender: Gender | null;
  category: CandidateCategory | null;
  degree: string | null;
  branch: string | null;
  graduationPercentage: number | null;
  completionStatus: CompletionStatus | null;
  courseDurationYears: number | null;
  standardDurationYears: number | null;
  completionYear: number | null;
  activeBacklogs: number | null;
  workExperienceMonths: number | null;
  skills: string[];
  pwbdApplicable: boolean;
  pwbdPercentage: number | null;
  annualFamilyIncomeInr: bigint | null;
  stateDomicile: string | null;
  jobPreferences: JobPreferences | null;
  preparedExams: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ProfileRepository {
  findByUserId(userId: string): Promise<ProfileRecord | null>;
  upsertByUserId(
    userId: string,
    data: CandidateProfileCreate | CandidateProfilePatch,
  ): Promise<ProfileRecord>;
}

const profileSelect = {
  id: true,
  userId: true,
  dateOfBirth: true,
  gender: true,
  category: true,
  degree: true,
  branch: true,
  graduationPercentage: true,
  completionStatus: true,
  courseDurationYears: true,
  standardDurationYears: true,
  completionYear: true,
  activeBacklogs: true,
  workExperienceMonths: true,
  skills: true,
  pwbdApplicable: true,
  pwbdPercentage: true,
  annualFamilyIncomeInr: true,
  stateDomicile: true,
  jobPreferences: true,
  preparedExams: true,
  createdAt: true,
  updatedAt: true,
} as const;

function parseDateOnly(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  return new Date(`${value}T00:00:00.000Z`);
}

function toJsonInput(
  value: JobPreferences | null | undefined,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return Prisma.JsonNull;
  }
  return value;
}

function mapPrismaProfile(row: {
  id: string;
  userId: string;
  dateOfBirth: Date | null;
  gender: Gender | null;
  category: CandidateCategory | null;
  degree: string | null;
  branch: string | null;
  graduationPercentage: number | null;
  completionStatus: CompletionStatus | null;
  courseDurationYears: number | null;
  standardDurationYears: number | null;
  completionYear: number | null;
  activeBacklogs: number | null;
  workExperienceMonths: number | null;
  skills: string[];
  pwbdApplicable: boolean;
  pwbdPercentage: number | null;
  annualFamilyIncomeInr: bigint | null;
  stateDomicile: string | null;
  jobPreferences: Prisma.JsonValue | null;
  preparedExams: string[];
  createdAt: Date;
  updatedAt: Date;
}): ProfileRecord {
  return {
    ...row,
    jobPreferences: row.jobPreferences as JobPreferences | null,
  };
}

export function createPrismaProfileRepository(
  prisma: PrismaClient,
): ProfileRepository {
  async function findByUserId(userId: string): Promise<ProfileRecord | null> {
    const row = await prisma.candidateProfile.findUnique({
      where: { userId },
      select: profileSelect,
    });
    return row ? mapPrismaProfile(row) : null;
  }

  async function upsertByUserId(
    userId: string,
    data: CandidateProfileCreate | CandidateProfilePatch,
  ): Promise<ProfileRecord> {
    const dateOfBirth = parseDateOnly(data.dateOfBirth);
    const annualFamilyIncomeInr =
      data.annualFamilyIncomeInr === undefined
        ? undefined
        : data.annualFamilyIncomeInr === null
          ? null
          : BigInt(data.annualFamilyIncomeInr);
    const jobPreferences = toJsonInput(data.jobPreferences);

    const updateData: Prisma.CandidateProfileUpdateInput = {
      ...(dateOfBirth !== undefined ? { dateOfBirth } : {}),
      ...(data.gender !== undefined ? { gender: data.gender } : {}),
      ...(data.category !== undefined ? { category: data.category } : {}),
      ...(data.degree !== undefined ? { degree: data.degree } : {}),
      ...(data.branch !== undefined ? { branch: data.branch } : {}),
      ...(data.graduationPercentage !== undefined
        ? { graduationPercentage: data.graduationPercentage }
        : {}),
      ...(data.completionStatus !== undefined
        ? { completionStatus: data.completionStatus }
        : {}),
      ...(data.courseDurationYears !== undefined
        ? { courseDurationYears: data.courseDurationYears }
        : {}),
      ...(data.standardDurationYears !== undefined
        ? { standardDurationYears: data.standardDurationYears }
        : {}),
      ...(data.completionYear !== undefined
        ? { completionYear: data.completionYear }
        : {}),
      ...(data.activeBacklogs !== undefined
        ? { activeBacklogs: data.activeBacklogs }
        : {}),
      ...(data.workExperienceMonths !== undefined
        ? { workExperienceMonths: data.workExperienceMonths }
        : {}),
      ...(data.skills !== undefined ? { skills: data.skills } : {}),
      ...(data.pwbdApplicable !== undefined
        ? { pwbdApplicable: data.pwbdApplicable }
        : {}),
      ...(data.pwbdPercentage !== undefined
        ? { pwbdPercentage: data.pwbdPercentage }
        : {}),
      ...(annualFamilyIncomeInr !== undefined
        ? { annualFamilyIncomeInr }
        : {}),
      ...(data.stateDomicile !== undefined
        ? { stateDomicile: data.stateDomicile }
        : {}),
      ...(jobPreferences !== undefined ? { jobPreferences } : {}),
      ...(data.preparedExams !== undefined
        ? { preparedExams: data.preparedExams }
        : {}),
    };

    const row = await prisma.candidateProfile.upsert({
      where: { userId },
      create: {
        userId,
        dateOfBirth: dateOfBirth ?? null,
        gender: data.gender ?? null,
        category: data.category ?? null,
        degree: data.degree ?? null,
        branch: data.branch ?? null,
        graduationPercentage: data.graduationPercentage ?? null,
        completionStatus: data.completionStatus ?? null,
        courseDurationYears: data.courseDurationYears ?? null,
        standardDurationYears: data.standardDurationYears ?? null,
        completionYear: data.completionYear ?? null,
        activeBacklogs: data.activeBacklogs ?? null,
        workExperienceMonths: data.workExperienceMonths ?? null,
        skills: data.skills ?? [],
        pwbdApplicable: data.pwbdApplicable ?? false,
        pwbdPercentage: data.pwbdPercentage ?? null,
        annualFamilyIncomeInr: annualFamilyIncomeInr ?? null,
        stateDomicile: data.stateDomicile ?? null,
        jobPreferences: jobPreferences ?? Prisma.JsonNull,
        preparedExams: data.preparedExams ?? [],
      },
      update: updateData,
      select: profileSelect,
    });

    return mapPrismaProfile(row);
  }

  return {
    findByUserId,
    upsertByUserId,
  };
}
