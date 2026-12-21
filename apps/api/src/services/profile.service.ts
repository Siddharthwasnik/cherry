import {
  DPDP_CONSENT_VERSION,
  ProfileResponseSchema,
  type CandidateProfile,
  type CandidateProfileCreate,
  type CandidateProfilePatch,
  type ProfileResponse,
} from "@cherry/shared";
import { consentRequiredError } from "../errors/api-error.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import type {
  ProfileRecord,
  ProfileRepository,
} from "../repositories/profile.repository.js";

function formatDateOnly(date: Date | null): string | null {
  if (!date) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

export function toCandidateProfile(record: ProfileRecord): CandidateProfile {
  return {
    id: record.id,
    userId: record.userId,
    dateOfBirth: formatDateOnly(record.dateOfBirth),
    gender: record.gender,
    category: record.category,
    degree: record.degree,
    branch: record.branch,
    graduationPercentage: record.graduationPercentage,
    completionStatus: record.completionStatus,
    courseDurationYears: record.courseDurationYears,
    standardDurationYears: record.standardDurationYears,
    completionYear: record.completionYear,
    activeBacklogs: record.activeBacklogs,
    workExperienceMonths: record.workExperienceMonths,
    skills: record.skills,
    pwbdApplicable: record.pwbdApplicable,
    pwbdPercentage: record.pwbdPercentage,
    annualFamilyIncomeInr:
      record.annualFamilyIncomeInr === null
        ? null
        : Number(record.annualFamilyIncomeInr),
    stateDomicile: record.stateDomicile,
    jobPreferences: record.jobPreferences,
    preparedExams: record.preparedExams,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

async function assertActiveConsent(
  accounts: AccountRepository,
  userId: string,
): Promise<void> {
  const snapshot = await accounts.getConsentSnapshot(
    userId,
    DPDP_CONSENT_VERSION,
  );
  if (snapshot.latestForVersion?.action !== "granted") {
    throw consentRequiredError();
  }
}

export async function getProfile(
  profiles: ProfileRepository,
  accounts: AccountRepository,
  userId: string,
): Promise<ProfileResponse> {
  await accounts.ensureUser(userId);
  const record = await profiles.findByUserId(userId);
  return ProfileResponseSchema.parse({
    profile: record ? toCandidateProfile(record) : null,
  });
}

export async function upsertProfile(
  profiles: ProfileRepository,
  accounts: AccountRepository,
  userId: string,
  input: CandidateProfileCreate | CandidateProfilePatch,
): Promise<ProfileResponse> {
  await accounts.ensureUser(userId);
  await assertActiveConsent(accounts, userId);

  const normalized =
    input.pwbdApplicable === false && input.pwbdPercentage === undefined
      ? { ...input, pwbdPercentage: null }
      : input;

  const saved = await profiles.upsertByUserId(userId, normalized);
  return ProfileResponseSchema.parse({
    profile: toCandidateProfile(saved),
  });
}
