import type {
  AgeRelaxations,
  EducationRequirements,
} from "@cherry/shared";
import { describe, expect, it } from "vitest";
import {
  calculateAgeAsOn,
  evaluateEligibility,
  type EligibilityProfileData,
  type EligibilityRuleData,
} from "../services/eligibility.service.js";

const notificationId = "0193d1a0-0000-7000-8000-000000000001";
const ruleId = "0193d1a0-0000-7000-8000-000000000002";

const noRelaxations: AgeRelaxations = {
  categories: [],
  pwbdMaxAgeRelaxationYears: null,
  exServicemenMaxAgeRelaxationYears: null,
};

const standardEducation: EducationRequirements = {
  requiredDegrees: ["B.Tech"],
  requiredBranches: null,
  minGraduationPercentage: 60,
  maxActiveBacklogs: 0,
  allowPursuing: false,
  allowExtendedDuration: true,
};

function makeRule(overrides: Partial<EligibilityRuleData> = {}): EligibilityRuleData {
  return {
    id: ruleId,
    notificationId,
    versionNumber: 1,
    cutoffDate: "2027-01-01",
    minAgeYears: 21,
    maxAgeYears: 30,
    ageRelaxations: noRelaxations,
    education: standardEducation,
    ...overrides,
  };
}

function makeProfile(
  overrides: Partial<EligibilityProfileData> = {},
): EligibilityProfileData {
  return {
    dateOfBirth: "2000-01-01",
    category: "UR",
    degree: "B.Tech",
    branch: "CSE",
    graduationPercentage: 75,
    completionStatus: "completed",
    courseDurationYears: 4,
    standardDurationYears: 4,
    activeBacklogs: 0,
    pwbdApplicable: false,
    ...overrides,
  };
}

const evaluatedAt = "2026-12-21T10:00:00.000Z";

describe("calculateAgeAsOn", () => {
  it("counts a birthday falling on the cutoff date as completed", () => {
    expect(calculateAgeAsOn("2000-01-01", "2027-01-01")).toBe(27);
    expect(calculateAgeAsOn("2000-01-01", "2026-12-31")).toBe(26);
  });

  it("handles independent calendar dates without timezone drift", () => {
    expect(calculateAgeAsOn("1999-05-15", "2026-05-14")).toBe(26);
    expect(calculateAgeAsOn("1999-05-15", "2026-05-15")).toBe(27);
    expect(calculateAgeAsOn("2027-01-01", "2027-01-01")).toBe(0);
  });
});

describe("evaluateEligibility", () => {
  it("returns eligible with rule-version details when every criterion passes", () => {
    const result = evaluateEligibility(
      notificationId,
      makeRule(),
      makeProfile(),
      evaluatedAt,
    );

    expect(result.status).toBe("eligible");
    expect(result.decidingRule).toBe("all_criteria_met");
    expect(result.ruleVersionId).toBe(ruleId);
    expect(result.ruleVersionNumber).toBe(1);
    expect(result.cutoffDate).toBe("2027-01-01");
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons.every((reason) => reason.status === "pass")).toBe(true);
  });

  it("checks the cutoff-day birthday exactly at the minimum age boundary", () => {
    const rule = makeRule({ minAgeYears: 27, maxAgeYears: 30 });
    const profile = makeProfile({ dateOfBirth: "2000-01-01" });

    const dayBefore = evaluateEligibility(
      notificationId,
      { ...rule, cutoffDate: "2026-12-31" },
      profile,
      evaluatedAt,
    );
    expect(dayBefore.status).toBe("not_eligible");
    expect(dayBefore.decidingRule).toBe("age.minimum");

    const cutoffDay = evaluateEligibility(
      notificationId,
      { ...rule, cutoffDate: "2027-01-01" },
      profile,
      evaluatedAt,
    );
    expect(cutoffDay.status).toBe("eligible");
  });

  it("stacks category and PwBD relaxations from rule data", () => {
    const rule = makeRule({
      maxAgeYears: 30,
      ageRelaxations: {
        categories: [{ category: "OBC_NCL", maxAgeRelaxationYears: 3 }],
        pwbdMaxAgeRelaxationYears: 5,
        exServicemenMaxAgeRelaxationYears: null,
      },
    });
    const baseProfile = makeProfile({
      dateOfBirth: "1990-01-01", // 37 on 2027-01-01
      category: "OBC_NCL",
      pwbdApplicable: false,
    });

    const withoutPwbd = evaluateEligibility(
      notificationId,
      rule,
      baseProfile,
      evaluatedAt,
    );
    expect(withoutPwbd.status).toBe("not_eligible");
    expect(withoutPwbd.decidingRule).toBe("age.maximum");

    const stacked = evaluateEligibility(
      notificationId,
      rule,
      { ...baseProfile, pwbdApplicable: true },
      evaluatedAt,
    );
    expect(stacked.status).toBe("eligible");
    expect(stacked.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          criterion: "age.relaxation.category",
          status: "pass",
        }),
        expect.objectContaining({
          criterion: "age.relaxation.pwbd",
          status: "pass",
        }),
      ]),
    );

    const exceedsStacked = evaluateEligibility(
      notificationId,
      rule,
      { ...baseProfile, dateOfBirth: "1988-01-01", pwbdApplicable: true }, // 39
      evaluatedAt,
    );
    expect(exceedsStacked.status).toBe("not_eligible");
    expect(exceedsStacked.decidingRule).toBe("age.maximum");
  });

  it("returns cannot determine when a category relaxation is needed but category is missing", () => {
    const rule = makeRule({
      maxAgeYears: 30,
      ageRelaxations: {
        categories: [{ category: "OBC_NCL", maxAgeRelaxationYears: 3 }],
        pwbdMaxAgeRelaxationYears: null,
        exServicemenMaxAgeRelaxationYears: null,
      },
    });
    const result = evaluateEligibility(
      notificationId,
      rule,
      makeProfile({ dateOfBirth: "1990-01-01", category: null }),
      evaluatedAt,
    );

    expect(result.status).toBe("cannot_determine");
    expect(result.decidingRule).toBe("age.relaxation.category");
  });

  it("returns cannot determine when an ex-servicemen relaxation could apply but cannot be verified", () => {
    const rule = makeRule({
      maxAgeYears: 30,
      ageRelaxations: {
        categories: [],
        pwbdMaxAgeRelaxationYears: null,
        exServicemenMaxAgeRelaxationYears: 10,
      },
    });

    const withinKnownLimit = evaluateEligibility(
      notificationId,
      rule,
      makeProfile({ dateOfBirth: "2000-01-01" }),
      evaluatedAt,
    );
    expect(withinKnownLimit.status).toBe("eligible");

    const potentiallyCoveredByExServicemen = evaluateEligibility(
      notificationId,
      rule,
      makeProfile({ dateOfBirth: "1990-01-01" }),
      evaluatedAt,
    );
    expect(potentiallyCoveredByExServicemen.status).toBe("cannot_determine");
    expect(potentiallyCoveredByExServicemen.decidingRule).toBe(
      "age.relaxation.exServicemen",
    );
  });

  it("flags extended degree duration and respects the rule policy", () => {
    const extendedProfile = makeProfile({
      courseDurationYears: 5,
      standardDurationYears: 4,
    });

    const disallowed = evaluateEligibility(
      notificationId,
      makeRule({
        education: { ...standardEducation, allowExtendedDuration: false },
      }),
      extendedProfile,
      evaluatedAt,
    );
    expect(disallowed.status).toBe("not_eligible");
    expect(disallowed.decidingRule).toBe("education.extendedDuration");
    expect(
      disallowed.reasons.find(
        (reason) => reason.criterion === "education.extendedDuration",
      )?.message,
    ).toContain("Extended degree duration flagged");

    const allowed = evaluateEligibility(
      notificationId,
      makeRule({
        education: { ...standardEducation, allowExtendedDuration: true },
      }),
      extendedProfile,
      evaluatedAt,
    );
    expect(allowed.status).toBe("eligible");

    const unconfirmed = evaluateEligibility(
      notificationId,
      makeRule({
        education: { ...standardEducation, allowExtendedDuration: null },
      }),
      extendedProfile,
      evaluatedAt,
    );
    expect(unconfirmed.status).toBe("cannot_determine");
    expect(unconfirmed.decidingRule).toBe("education.extendedDuration");
  });

  it("returns cannot determine for missing rule or profile criteria instead of guessing", () => {
    const missingCutoff = evaluateEligibility(
      notificationId,
      makeRule({ cutoffDate: null }),
      makeProfile(),
      evaluatedAt,
    );
    expect(missingCutoff.status).toBe("cannot_determine");
    expect(missingCutoff.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          criterion: "age.cutoffDate",
          status: "cannot_determine",
        }),
      ]),
    );

    const missingEducationRule = evaluateEligibility(
      notificationId,
      makeRule({ education: null }),
      makeProfile(),
      evaluatedAt,
    );
    expect(missingEducationRule.status).toBe("cannot_determine");
    expect(missingEducationRule.decidingRule).toBe("education.rule");

    const missingProfileCriterion = evaluateEligibility(
      notificationId,
      makeRule(),
      makeProfile({ graduationPercentage: null }),
      evaluatedAt,
    );
    expect(missingProfileCriterion.status).toBe("cannot_determine");
    expect(missingProfileCriterion.decidingRule).toBe(
      "education.graduationPercentage",
    );

    const noProfile = evaluateEligibility(
      notificationId,
      makeRule(),
      null,
      evaluatedAt,
    );
    expect(noProfile.status).toBe("cannot_determine");
    expect(noProfile.decidingRule).toBe("profile");

    const noRule = evaluateEligibility(
      notificationId,
      null,
      makeProfile(),
      evaluatedAt,
    );
    expect(noRule.status).toBe("cannot_determine");
    expect(noRule.ruleVersionId).toBeNull();
    expect(noRule.decidingRule).toBe("rule_version");
  });

  it("explains which rule decided a failure", () => {
    const result = evaluateEligibility(
      notificationId,
      makeRule({ maxAgeYears: 30 }),
      makeProfile({ dateOfBirth: "1990-01-01" }),
      evaluatedAt,
    );
    expect(result.status).toBe("not_eligible");
    expect(result.decidingRule).toBe("age.maximum");
    expect(
      result.reasons.find((reason) => reason.criterion === "age.maximum"),
    ).toMatchObject({ status: "fail" });
  });
});
