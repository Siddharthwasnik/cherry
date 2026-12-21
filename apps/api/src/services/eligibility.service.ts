import {
  AgeRelaxationsSchema,
  BatchEligibilityCheckRequestSchema,
  DPDP_CONSENT_VERSION,
  DateOnlySchema,
  EducationRequirementsSchema,
  EligibilityBatchCheckResponseSchema,
  EligibilityCheckResponseSchema,
  EligibilityResultSchema,
  EligibilityRuleVersionListResponseSchema,
  EligibilityRuleVersionResponseSchema,
  EligibilityRuleVersionSchema,
  type AgeRelaxations,
  type BatchEligibilityCheckRequest,
  type CandidateCategory,
  type CompletionStatus,
  type CreateEligibilityRuleVersion,
  type EducationRequirements,
  type EligibilityCriterionStatus,
  type EligibilityReason,
  type EligibilityResult,
  type EligibilityRuleVersion,
} from "@cherry/shared";
import { consentRequiredError, notFoundError } from "../errors/api-error.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import type {
  EligibilityRepository,
  EligibilityRuleRecord,
} from "../repositories/eligibility.repository.js";
import type {
  ProfileRecord,
  ProfileRepository,
} from "../repositories/profile.repository.js";

export interface EligibilityRuleData {
  id: string;
  notificationId: string;
  versionNumber: number;
  cutoffDate: string | null;
  minAgeYears: number | null;
  maxAgeYears: number | null;
  ageRelaxations: AgeRelaxations | null;
  education: EducationRequirements | null;
}

export interface EligibilityProfileData {
  dateOfBirth: string | null;
  category: CandidateCategory | null;
  degree: string | null;
  branch: string | null;
  graduationPercentage: number | null;
  completionStatus: CompletionStatus | null;
  courseDurationYears: number | null;
  standardDurationYears: number | null;
  activeBacklogs: number | null;
  pwbdApplicable: boolean;
}

function formatDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function parseRuleJson<T>(
  value: unknown,
  schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } },
): T | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toRuleData(record: EligibilityRuleRecord): EligibilityRuleData {
  return {
    id: record.id,
    notificationId: record.notificationId,
    versionNumber: record.versionNumber,
    cutoffDate: formatDateOnly(record.cutoffDate),
    minAgeYears: record.minAgeYears,
    maxAgeYears: record.maxAgeYears,
    ageRelaxations: parseRuleJson(record.ageRelaxations, AgeRelaxationsSchema),
    education: parseRuleJson(record.education, EducationRequirementsSchema),
  };
}

function toEligibilityRuleVersion(
  record: EligibilityRuleRecord,
): EligibilityRuleVersion {
  return EligibilityRuleVersionSchema.parse({
    id: record.id,
    notificationId: record.notificationId,
    versionNumber: record.versionNumber,
    cutoffDate: formatDateOnly(record.cutoffDate),
    minAgeYears: record.minAgeYears,
    maxAgeYears: record.maxAgeYears,
    ageRelaxations: parseRuleJson(
      record.ageRelaxations,
      AgeRelaxationsSchema,
    ),
    education: parseRuleJson(record.education, EducationRequirementsSchema),
    publishedAt: record.publishedAt.toISOString(),
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
  });
}

function toProfileData(record: ProfileRecord): EligibilityProfileData {
  return {
    dateOfBirth: formatDateOnly(record.dateOfBirth),
    category: record.category,
    degree: record.degree,
    branch: record.branch,
    graduationPercentage: record.graduationPercentage,
    completionStatus: record.completionStatus,
    courseDurationYears: record.courseDurationYears,
    standardDurationYears: record.standardDurationYears,
    activeBacklogs: record.activeBacklogs,
    pwbdApplicable: record.pwbdApplicable,
  };
}

function parseDateOnlyParts(value: string): [number, number, number] | null {
  const parsed = DateOnlySchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return null;
  }
  return [year, month, day];
}

/**
 * Completed years of age as on a cutoff date. Uses calendar dates only so the
 * result is independent of server timezone; IST date-only values are compared
 * directly. A birthday falling on the cutoff date counts as completed.
 */
export function calculateAgeAsOn(
  dateOfBirth: string,
  cutoffDate: string,
): number | null {
  const dob = parseDateOnlyParts(dateOfBirth);
  const cutoff = parseDateOnlyParts(cutoffDate);
  if (!dob || !cutoff) {
    return null;
  }

  const [birthYear, birthMonth, birthDay] = dob;
  const [cutoffYear, cutoffMonth, cutoffDay] = cutoff;

  let age = cutoffYear - birthYear;
  if (
    cutoffMonth < birthMonth ||
    (cutoffMonth === birthMonth && cutoffDay < birthDay)
  ) {
    age -= 1;
  }
  return age;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

type CriterionReporter = (
  criterion: string,
  status: EligibilityCriterionStatus,
  message: string,
) => void;

function evaluateAge(
  rule: EligibilityRuleData,
  profile: EligibilityProfileData,
  report: CriterionReporter,
): void {
  const cutoffDate = rule.cutoffDate;
  if (cutoffDate === null) {
    report(
      "age.cutoffDate",
      "cannot_determine",
      "The notification's age cutoff date is not confirmed.",
    );
    return;
  }

  if (profile.dateOfBirth === null) {
    report(
      "age.dateOfBirth",
      "cannot_determine",
      "Date of birth is missing in your profile.",
    );
    return;
  }

  const age = calculateAgeAsOn(profile.dateOfBirth, cutoffDate);
  if (age === null) {
    report(
      "age.dateOfBirth",
      "cannot_determine",
      "Date of birth or the notification cutoff date is invalid.",
    );
    return;
  }

  if (rule.minAgeYears === null) {
    report(
      "age.minimum",
      "cannot_determine",
      "Minimum age is not specified in the eligibility rule.",
    );
  } else if (age < rule.minAgeYears) {
    report(
      "age.minimum",
      "fail",
      `Age ${age} as on ${cutoffDate} is below the minimum age of ${rule.minAgeYears}.`,
    );
  } else {
    report(
      "age.minimum",
      "pass",
      `Age ${age} as on ${cutoffDate} meets the minimum age of ${rule.minAgeYears}.`,
    );
  }

  if (rule.maxAgeYears === null) {
    report(
      "age.maximum",
      "cannot_determine",
      "Maximum age is not specified in the eligibility rule.",
    );
    return;
  }

  if (age <= rule.maxAgeYears) {
    report(
      "age.maximum",
      "pass",
      `Age ${age} as on ${cutoffDate} is within the maximum age of ${rule.maxAgeYears}.`,
    );
    return;
  }

  if (rule.ageRelaxations === null) {
    report(
      "age.maximum",
      "cannot_determine",
      "Age relaxations are not specified in the eligibility rule.",
    );
    return;
  }

  const relaxations = rule.ageRelaxations;
  let categoryRelaxationYears = 0;

  if (relaxations.categories.length > 0) {
    if (profile.category === null) {
      report(
        "age.relaxation.category",
        "cannot_determine",
        "Your category is missing in your profile, so category age relaxation cannot be applied.",
      );
      return;
    }
    categoryRelaxationYears = relaxations.categories
      .filter((entry) => entry.category === profile.category)
      .reduce((sum, entry) => sum + entry.maxAgeRelaxationYears, 0);
  }

  let pwbdRelaxationYears = 0;
  if (
    relaxations.pwbdMaxAgeRelaxationYears !== null &&
    relaxations.pwbdMaxAgeRelaxationYears > 0
  ) {
    if (profile.pwbdApplicable) {
      pwbdRelaxationYears = relaxations.pwbdMaxAgeRelaxationYears;
    }
  }

  const effectiveMaxAge =
    rule.maxAgeYears + categoryRelaxationYears + pwbdRelaxationYears;

  if (categoryRelaxationYears > 0) {
    report(
      "age.relaxation.category",
      "pass",
      `Category age relaxation of ${categoryRelaxationYears} year(s) applied.`,
    );
  }
  if (pwbdRelaxationYears > 0) {
    report(
      "age.relaxation.pwbd",
      "pass",
      `PwBD age relaxation of ${pwbdRelaxationYears} year(s) applied.`,
    );
  }

  if (age <= effectiveMaxAge) {
    report(
      "age.maximum",
      "pass",
      `Age ${age} as on ${cutoffDate} is within the relaxed maximum age of ${effectiveMaxAge} (base ${rule.maxAgeYears} + relaxations).`,
    );
    return;
  }

  if (
    relaxations.exServicemenMaxAgeRelaxationYears !== null &&
    relaxations.exServicemenMaxAgeRelaxationYears > 0
  ) {
    report(
      "age.relaxation.exServicemen",
      "cannot_determine",
      "An ex-servicemen age relaxation is configured, but ex-servicemen status is not available in your profile.",
    );
    return;
  }

  report(
    "age.maximum",
    "fail",
    `Age ${age} as on ${cutoffDate} exceeds the relaxed maximum age of ${effectiveMaxAge} (base ${rule.maxAgeYears} + relaxations).`,
  );
}

function evaluateEducation(
  rule: EligibilityRuleData,
  profile: EligibilityProfileData,
  report: CriterionReporter,
): void {
  const education = rule.education;
  if (education === null) {
    report(
      "education.rule",
      "cannot_determine",
      "Education requirements are not specified in the eligibility rule.",
    );
    return;
  }

  let reported = false;

  if (education.requiredDegrees && education.requiredDegrees.length > 0) {
    reported = true;
    if (profile.degree === null || profile.degree.trim() === "") {
      report(
        "education.degree",
        "cannot_determine",
        "Degree is missing in your profile.",
      );
    } else if (
      education.requiredDegrees.some(
        (allowed) => normalizeText(allowed) === normalizeText(profile.degree!),
      )
    ) {
      report(
        "education.degree",
        "pass",
        "Your degree matches the required degree list.",
      );
    } else {
      report(
        "education.degree",
        "fail",
        "Your degree does not match any degree accepted by this notification.",
      );
    }
  }

  if (education.requiredBranches && education.requiredBranches.length > 0) {
    reported = true;
    if (profile.branch === null || profile.branch.trim() === "") {
      report(
        "education.branch",
        "cannot_determine",
        "Branch or stream is missing in your profile.",
      );
    } else if (
      education.requiredBranches.some(
        (allowed) => normalizeText(allowed) === normalizeText(profile.branch!),
      )
    ) {
      report(
        "education.branch",
        "pass",
        "Your branch matches the required branch list.",
      );
    } else {
      report(
        "education.branch",
        "fail",
        "Your branch does not match any branch accepted by this notification.",
      );
    }
  }

  if (education.minGraduationPercentage !== null) {
    reported = true;
    if (profile.graduationPercentage === null) {
      report(
        "education.graduationPercentage",
        "cannot_determine",
        "Graduation percentage is missing in your profile.",
      );
    } else if (
      profile.graduationPercentage < education.minGraduationPercentage
    ) {
      report(
        "education.graduationPercentage",
        "fail",
        `Graduation percentage ${profile.graduationPercentage} is below the required minimum of ${education.minGraduationPercentage}.`,
      );
    } else {
      report(
        "education.graduationPercentage",
        "pass",
        `Graduation percentage meets the minimum of ${education.minGraduationPercentage}.`,
      );
    }
  }

  if (education.maxActiveBacklogs !== null) {
    reported = true;
    if (profile.activeBacklogs === null) {
      report(
        "education.activeBacklogs",
        "cannot_determine",
        "Active backlogs are missing in your profile.",
      );
    } else if (profile.activeBacklogs > education.maxActiveBacklogs) {
      report(
        "education.activeBacklogs",
        "fail",
        `Active backlogs (${profile.activeBacklogs}) exceed the allowed maximum of ${education.maxActiveBacklogs}.`,
      );
    } else {
      report(
        "education.activeBacklogs",
        "pass",
        `Active backlogs are within the allowed maximum of ${education.maxActiveBacklogs}.`,
      );
    }
  }

  if (education.allowPursuing === false) {
    reported = true;
    if (profile.completionStatus === null) {
      report(
        "education.completionStatus",
        "cannot_determine",
        "Degree completion status is missing in your profile.",
      );
    } else if (profile.completionStatus === "pursuing") {
      report(
        "education.completionStatus",
        "fail",
        "This notification requires the qualifying degree to be completed.",
      );
    } else {
      report(
        "education.completionStatus",
        "pass",
        "Your qualifying degree is completed.",
      );
    }
  } else if (education.allowPursuing === true) {
    reported = true;
    report(
      "education.completionStatus",
      "pass",
      "Candidates still pursuing the qualifying degree are allowed.",
    );
  }

  const {
    courseDurationYears,
    standardDurationYears,
    allowExtendedDuration,
  } = {
    courseDurationYears: profile.courseDurationYears,
    standardDurationYears: profile.standardDurationYears,
    allowExtendedDuration: education.allowExtendedDuration,
  };

  if (courseDurationYears !== null && standardDurationYears !== null) {
    if (courseDurationYears > standardDurationYears) {
      reported = true;
      const flag = `Extended degree duration flagged (${courseDurationYears} years vs standard ${standardDurationYears} years).`;
      if (allowExtendedDuration === true) {
        report("education.extendedDuration", "pass", `${flag} It is allowed.`);
      } else if (allowExtendedDuration === false) {
        report("education.extendedDuration", "fail", `${flag} It is not allowed.`);
      } else {
        report(
          "education.extendedDuration",
          "cannot_determine",
          `${flag} The rule does not specify whether extended duration is allowed.`,
        );
      }
    } else if (allowExtendedDuration !== null) {
      reported = true;
      report(
        "education.extendedDuration",
        "pass",
        `Degree duration is standard (${courseDurationYears} years).`,
      );
    }
  } else if (allowExtendedDuration === false) {
    reported = true;
    report(
      "education.extendedDuration",
      "cannot_determine",
      "Course and standard degree duration are required to verify the extended-duration policy.",
    );
  } else if (allowExtendedDuration === null) {
    reported = true;
    report(
      "education.extendedDuration",
      "cannot_determine",
      "Course and standard degree duration are missing in your profile, and the rule does not specify an extended-duration policy.",
    );
  }

  if (!reported) {
    report(
      "education",
      "pass",
      "No specific education restrictions are specified in the rule.",
    );
  }
}

export function evaluateEligibility(
  notificationId: string,
  rule: EligibilityRuleData | null,
  profile: EligibilityProfileData | null,
  evaluatedAt: string = new Date().toISOString(),
): EligibilityResult {
  if (rule === null) {
    return EligibilityResultSchema.parse({
      notificationId,
      ruleVersionId: null,
      ruleVersionNumber: null,
      cutoffDate: null,
      status: "cannot_determine",
      decidingRule: "rule_version",
      reasons: [
        {
          criterion: "rule_version",
          status: "cannot_determine",
          message: "No eligibility rules have been published for this notification.",
        },
      ],
      evaluatedAt,
    });
  }

  if (profile === null) {
    return EligibilityResultSchema.parse({
      notificationId,
      ruleVersionId: rule.id,
      ruleVersionNumber: rule.versionNumber,
      cutoffDate: rule.cutoffDate,
      status: "cannot_determine",
      decidingRule: "profile",
      reasons: [
        {
          criterion: "profile",
          status: "cannot_determine",
          message:
            "Complete your candidate profile before checking eligibility.",
        },
      ],
      evaluatedAt,
    });
  }

  const reasons: EligibilityReason[] = [];
  const report: CriterionReporter = (criterion, status, message) => {
    reasons.push({ criterion, status, message });
  };

  evaluateAge(rule, profile, report);
  evaluateEducation(rule, profile, report);

  const failed = reasons.find((reason) => reason.status === "fail");
  const undetermined = reasons.find(
    (reason) => reason.status === "cannot_determine",
  );

  const status: EligibilityResult["status"] = failed
    ? "not_eligible"
    : undetermined
      ? "cannot_determine"
      : "eligible";
  const decidingRule = failed?.criterion ?? undetermined?.criterion ?? "all_criteria_met";

  return EligibilityResultSchema.parse({
    notificationId,
    ruleVersionId: rule.id,
    ruleVersionNumber: rule.versionNumber,
    cutoffDate: rule.cutoffDate,
    status,
    decidingRule,
    reasons,
    evaluatedAt,
  });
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

export async function createRuleVersion(
  repo: EligibilityRepository,
  actorId: string,
  notificationId: string,
  input: CreateEligibilityRuleVersion,
) {
  const created = await repo.createRuleVersion(actorId, notificationId, input);
  if (!created) {
    throw notFoundError("Notification not found");
  }
  return EligibilityRuleVersionResponseSchema.parse({
    ruleVersion: toEligibilityRuleVersion(created),
  });
}

export async function listRuleVersions(
  repo: EligibilityRepository,
  notificationId: string,
) {
  const items = await repo.listRuleVersions(notificationId);
  if (items === null) {
    throw notFoundError("Notification not found");
  }
  return EligibilityRuleVersionListResponseSchema.parse({
    items: items.map(toEligibilityRuleVersion),
  });
}

export async function checkEligibility(
  repo: EligibilityRepository,
  profiles: ProfileRepository,
  accounts: AccountRepository,
  userId: string,
  notificationId: string,
) {
  await accounts.ensureUser(userId);
  await assertActiveConsent(accounts, userId);

  const exists = await repo.notificationExists(notificationId);
  if (!exists) {
    throw notFoundError("Notification not found");
  }

  const ruleRecord = await repo.getLatestRuleVersion(notificationId);
  const profileRecord = ruleRecord
    ? await profiles.findByUserId(userId)
    : null;

  const result = evaluateEligibility(
    notificationId,
    ruleRecord ? toRuleData(ruleRecord) : null,
    profileRecord ? toProfileData(profileRecord) : null,
  );

  if (ruleRecord && profileRecord) {
    await repo.createEvaluation(userId, notificationId, ruleRecord.id, result);
  }

  return EligibilityCheckResponseSchema.parse({ result });
}

export async function checkEligibilityBatch(
  repo: EligibilityRepository,
  profiles: ProfileRepository,
  accounts: AccountRepository,
  userId: string,
  input: BatchEligibilityCheckRequest,
) {
  const body = BatchEligibilityCheckRequestSchema.parse(input);
  await accounts.ensureUser(userId);
  await assertActiveConsent(accounts, userId);

  const profileRecord = await profiles.findByUserId(userId);
  const profileData = profileRecord ? toProfileData(profileRecord) : null;

  const ruleRecords: Array<{
    notificationId: string;
    ruleRecord: EligibilityRuleRecord | null;
  }> = [];
  for (const notificationId of body.notificationIds) {
    const exists = await repo.notificationExists(notificationId);
    if (!exists) {
      throw notFoundError("Notification not found");
    }
    ruleRecords.push({
      notificationId,
      ruleRecord: await repo.getLatestRuleVersion(notificationId),
    });
  }

  const results: EligibilityResult[] = [];
  for (const { notificationId, ruleRecord } of ruleRecords) {
    const result = evaluateEligibility(
      notificationId,
      ruleRecord ? toRuleData(ruleRecord) : null,
      profileData,
    );

    if (ruleRecord && profileRecord) {
      await repo.createEvaluation(userId, notificationId, ruleRecord.id, result);
    }
    results.push(result);
  }

  return EligibilityBatchCheckResponseSchema.parse({ results });
}
