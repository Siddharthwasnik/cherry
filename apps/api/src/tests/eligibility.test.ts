import { describe, expect, it } from "vitest";
import {
  evaluateEligibility,
  missingRuleEvaluation,
  parseRelaxations,
  type CandidateInput,
  type EligibilityRuleInput,
} from "../services/eligibility.service";
import { parseDateOnly } from "../utils/dates";

const CUTOFF = "2026-01-01";

function rule(overrides: Partial<EligibilityRuleInput> = {}): EligibilityRuleInput {
  return {
    ageCutoffDate: parseDateOnly(CUTOFF),
    minAge: null,
    maxAge: null,
    relaxationsJson: null,
    allowedDegrees: [],
    allowedBranches: [],
    minPercentage: null,
    allowFinalYear: false,
    maxActiveBacklogs: null,
    minExperienceMonths: null,
    domicileRequired: null,
    requiresStrictDuration: true,
    ...overrides,
  };
}

function candidate(overrides: Partial<CandidateInput> = {}): CandidateInput {
  return {
    dateOfBirth: parseDateOnly("1998-06-15"),
    degree: "B.Tech",
    branch: "CSE",
    graduationPercentage: 72,
    completionStatus: "completed",
    courseDurationYears: 4,
    standardDurationYears: 4,
    category: "UR",
    pwbdApplicable: false,
    stateDomicile: "Madhya Pradesh",
    workExperienceMonths: 0,
    activeBacklogs: 0,
    ...overrides,
  };
}

function checkByRule(
  evaluation: ReturnType<typeof evaluateEligibility>,
  ruleName: string
) {
  return evaluation.checks.find((check) => check.rule === ruleName);
}

describe("age on cutoff date", () => {
  it("counts a birthday that falls on the cutoff date as completed", () => {
    const evaluation = evaluateEligibility(
      rule({ minAge: 30, maxAge: 40 }),
      candidate({ dateOfBirth: parseDateOnly("1996-01-01") })
    );

    expect(evaluation.ageOnCutoff).toBe(30);
    expect(evaluation.verdict).toBe("eligible");
  });

  it("treats a birthday one day after the cutoff as not yet completed", () => {
    const evaluation = evaluateEligibility(
      rule({ minAge: 30, maxAge: 40 }),
      candidate({ dateOfBirth: parseDateOnly("1996-01-02") })
    );

    expect(evaluation.ageOnCutoff).toBe(29);
    expect(evaluation.verdict).toBe("not_eligible");
  });

  it("fails a candidate one year above the maximum age", () => {
    const evaluation = evaluateEligibility(
      rule({ maxAge: 30 }),
      candidate({ dateOfBirth: parseDateOnly("1995-01-01") })
    );

    expect(evaluation.ageOnCutoff).toBe(31);
    expect(evaluation.verdict).toBe("not_eligible");
  });

  it("handles a leap-day birthday in a non-leap cutoff year", () => {
    const beforeBirthday = evaluateEligibility(
      rule({ ageCutoffDate: parseDateOnly("2026-02-28"), maxAge: 30 }),
      candidate({ dateOfBirth: parseDateOnly("2000-02-29") })
    );
    const afterBirthday = evaluateEligibility(
      rule({ ageCutoffDate: parseDateOnly("2026-03-01"), maxAge: 30 }),
      candidate({ dateOfBirth: parseDateOnly("2000-02-29") })
    );

    expect(beforeBirthday.ageOnCutoff).toBe(25);
    expect(afterBirthday.ageOnCutoff).toBe(26);
  });

  it("requires manual review when the cutoff date is not verified", () => {
    const evaluation = evaluateEligibility(
      rule({ ageCutoffDate: null, maxAge: 30 }),
      candidate()
    );

    expect(evaluation.verdict).toBe("needs_review");
    expect(checkByRule(evaluation, "age_cutoff")?.status).toBe("unverified");
  });

  it("requires manual review when the date of birth is missing", () => {
    const evaluation = evaluateEligibility(
      rule({ maxAge: 30 }),
      candidate({ dateOfBirth: null })
    );

    expect(evaluation.verdict).toBe("needs_review");
    expect(checkByRule(evaluation, "age")?.status).toBe("unverified");
  });
});

describe("stacked age relaxations", () => {
  const stackedRule = rule({
    maxAge: 30,
    relaxationsJson: {
      age: [
        { category: "OBC_NCL", years: 3 },
        { category: "SC", years: 5 },
        { category: "ST", years: 5 },
        { pwbd: true, years: 10 },
      ],
    },
  });

  it("applies only the category relaxation", () => {
    const evaluation = evaluateEligibility(
      stackedRule,
      candidate({ category: "OBC_NCL", dateOfBirth: parseDateOnly("1992-01-01") })
    );

    expect(evaluation.ageOnCutoff).toBe(34);
    expect(evaluation.effectiveAgeLimits?.maxAge).toBe(33);
    expect(evaluation.verdict).toBe("not_eligible");
  });

  it("stacks category and PwBD relaxations additively", () => {
    const evaluation = evaluateEligibility(
      stackedRule,
      candidate({
        category: "OBC_NCL",
        pwbdApplicable: true,
        dateOfBirth: parseDateOnly("1983-01-01"),
      })
    );

    expect(evaluation.ageOnCutoff).toBe(43);
    expect(evaluation.effectiveAgeLimits?.maxAge).toBe(43);
    expect(evaluation.verdict).toBe("eligible");
  });

  it("does not apply another category's relaxation", () => {
    const evaluation = evaluateEligibility(
      stackedRule,
      candidate({ category: "EWS", dateOfBirth: parseDateOnly("1993-01-01") })
    );

    expect(evaluation.effectiveAgeLimits?.maxAge).toBe(30);
    expect(evaluation.verdict).toBe("not_eligible");
  });

  it("degrades to manual review when relaxation data is malformed", () => {
    const evaluation = evaluateEligibility(
      rule({ maxAge: 40, relaxationsJson: { age: [{ years: "ten" }] } }),
      candidate()
    );

    expect(evaluation.verdict).toBe("needs_review");
    expect(checkByRule(evaluation, "relaxations")?.status).toBe("unverified");
  });

  it("parses relaxations defensively", () => {
    expect(parseRelaxations(null)).toEqual({ ok: true, relaxations: { age: [] } });
    expect(parseRelaxations({ age: [{ category: "SC", years: 5 }] }).ok).toBe(true);
    expect(parseRelaxations({ age: [{ years: -1 }] }).ok).toBe(false);
  });
});

describe("extended degree duration", () => {
  it("flags a course longer than the standard duration for manual review", () => {
    const evaluation = evaluateEligibility(
      rule({ allowedDegrees: ["B.Tech"] }),
      candidate({ courseDurationYears: 5, standardDurationYears: 4 })
    );

    expect(evaluation.verdict).toBe("needs_review");
    expect(checkByRule(evaluation, "course_duration")?.status).toBe("unverified");
  });

  it("ignores the duration when the notification allows it", () => {
    const evaluation = evaluateEligibility(
      rule({ allowedDegrees: ["B.Tech"], requiresStrictDuration: false }),
      candidate({ courseDurationYears: 5, standardDurationYears: 4 })
    );

    expect(evaluation.verdict).toBe("eligible");
  });
});

describe("degree, branch and percentage", () => {
  it("accepts a degree regardless of punctuation and casing", () => {
    const evaluation = evaluateEligibility(
      rule({ allowedDegrees: ["B.Tech"] }),
      candidate({ degree: "b. tech" })
    );

    expect(evaluation.verdict).toBe("eligible");
  });

  it("rejects a degree outside the allowed list", () => {
    const evaluation = evaluateEligibility(
      rule({ allowedDegrees: ["B.Tech"] }),
      candidate({ degree: "B.Sc" })
    );

    expect(evaluation.verdict).toBe("not_eligible");
    expect(checkByRule(evaluation, "degree")?.status).toBe("fail");
  });

  it("rejects a branch outside the allowed list", () => {
    const evaluation = evaluateEligibility(
      rule({ allowedBranches: ["CSE", "IT"] }),
      candidate({ branch: "Mechanical" })
    );

    expect(evaluation.verdict).toBe("not_eligible");
    expect(checkByRule(evaluation, "branch")?.status).toBe("fail");
  });

  it("fails when the graduation percentage is below the minimum", () => {
    const evaluation = evaluateEligibility(
      rule({ minPercentage: 60 }),
      candidate({ graduationPercentage: 55 })
    );

    expect(evaluation.verdict).toBe("not_eligible");
  });

  it("requires manual review when the percentage is unknown", () => {
    const evaluation = evaluateEligibility(
      rule({ minPercentage: 60 }),
      candidate({ graduationPercentage: null })
    );

    expect(evaluation.verdict).toBe("needs_review");
  });
});

describe("completion status and backlogs", () => {
  it("rejects a pursuing candidate when final year is not allowed", () => {
    const evaluation = evaluateEligibility(
      rule({ allowFinalYear: false }),
      candidate({ completionStatus: "pursuing" })
    );

    expect(evaluation.verdict).toBe("not_eligible");
    expect(checkByRule(evaluation, "completion")?.status).toBe("fail");
  });

  it("accepts a pursuing candidate when final year is allowed", () => {
    const evaluation = evaluateEligibility(
      rule({ allowFinalYear: true }),
      candidate({ completionStatus: "pursuing" })
    );

    expect(evaluation.verdict).toBe("eligible");
  });

  it("rejects too many active backlogs", () => {
    const evaluation = evaluateEligibility(
      rule({ maxActiveBacklogs: 2 }),
      candidate({ activeBacklogs: 3 })
    );

    expect(evaluation.verdict).toBe("not_eligible");
  });
});

describe("domicile", () => {
  it("matches the domicile state case-insensitively", () => {
    const evaluation = evaluateEligibility(
      rule({ domicileRequired: "madhya pradesh" }),
      candidate({ stateDomicile: "Madhya Pradesh" })
    );

    expect(evaluation.verdict).toBe("eligible");
  });

  it("rejects a different domicile state", () => {
    const evaluation = evaluateEligibility(
      rule({ domicileRequired: "Madhya Pradesh" }),
      candidate({ stateDomicile: "Rajasthan" })
    );

    expect(evaluation.verdict).toBe("not_eligible");
  });

  it("requires manual review when the candidate has no domicile recorded", () => {
    const evaluation = evaluateEligibility(
      rule({ domicileRequired: "Madhya Pradesh" }),
      candidate({ stateDomicile: null })
    );

    expect(evaluation.verdict).toBe("needs_review");
  });
});

describe("rule coverage", () => {
  it("returns eligible when the rule imposes no criteria", () => {
    expect(evaluateEligibility(rule(), candidate()).verdict).toBe("eligible");
  });

  it("requires manual review while the rule has not been verified", () => {
    const evaluation = evaluateEligibility(rule({ verifiedBy: null }), candidate());

    expect(evaluation.verdict).toBe("needs_review");
    expect(checkByRule(evaluation, "rule_verification")?.status).toBe("unverified");
  });

  it("evaluates normally once the rule is verified", () => {
    const evaluation = evaluateEligibility(
      rule({ verifiedBy: "verifier@example.com" }),
      candidate()
    );

    expect(evaluation.verdict).toBe("eligible");
  });

  it("still rejects a candidate who fails a verified rule", () => {
    const evaluation = evaluateEligibility(
      rule({ verifiedBy: "verifier@example.com", maxAge: 20 }),
      candidate()
    );

    expect(evaluation.verdict).toBe("not_eligible");
  });

  it("reports a missing rule as manual review", () => {
    const evaluation = missingRuleEvaluation();
    expect(evaluation.verdict).toBe("needs_review");
    expect(evaluation.checks[0]?.rule).toBe("eligibility_rule");
  });

  it("explains every failing criterion", () => {
    const evaluation = evaluateEligibility(
      rule({ maxAge: 25, minPercentage: 80, maxActiveBacklogs: 0 }),
      candidate({ graduationPercentage: 70, activeBacklogs: 1 })
    );

    const failing = evaluation.checks.filter((check) => check.status === "fail");
    expect(failing.map((check) => check.rule).sort()).toEqual([
      "age",
      "backlogs",
      "percentage",
    ]);
    expect(failing.every((check) => check.message.length > 0)).toBe(true);
  });
});
