import { describe, expect, it } from "vitest";
import {
  countCheckStatuses,
  describeCheckCounts,
  describeEffectiveAgeLimit,
  describeVerdict,
} from "./eligibility-display";
import type { EligibilityCheck } from "@/types";

function check(status: EligibilityCheck["status"], rule = "age"): EligibilityCheck {
  return { rule, label: rule, status, message: `${rule} ${status}` };
}

describe("countCheckStatuses / describeCheckCounts", () => {
  it("counts each status and omits zero counts from the summary", () => {
    const counts = countCheckStatuses([
      check("pass"),
      check("pass"),
      check("pass"),
      check("fail", "percentage"),
      check("unverified", "rule_verification"),
    ]);
    expect(counts).toEqual({ pass: 3, fail: 1, unverified: 1 });
    expect(describeCheckCounts(counts)).toBe("3 passed · 1 failed · 1 unverified");
    expect(describeCheckCounts({ pass: 2, fail: 0, unverified: 0 })).toBe("2 passed");
    expect(describeCheckCounts({ pass: 0, fail: 0, unverified: 0 })).toBe("no checks");
  });
});

describe("describeEffectiveAgeLimit", () => {
  it("formats a bounded range, one-sided limits and empty input", () => {
    expect(describeEffectiveAgeLimit({ minAge: 21, maxAge: 27 })).toBe("21–27 years");
    expect(describeEffectiveAgeLimit({ minAge: 18, maxAge: null })).toBe("18 years or older");
    expect(describeEffectiveAgeLimit({ minAge: null, maxAge: 32 })).toBe("Up to 32 years");
    expect(describeEffectiveAgeLimit({ minAge: null, maxAge: null })).toBeNull();
    expect(describeEffectiveAgeLimit(null)).toBeNull();
  });
});

describe("describeVerdict", () => {
  it("explains a missing rule regardless of the placeholder verdict", () => {
    expect(
      describeVerdict({
        verdict: "needs_review",
        checks: [check("unverified", "eligibility_rule")],
        activeRuleVersion: null,
      })
    ).toBe(
      "No eligibility criteria have been recorded for this opportunity yet, so it cannot be checked automatically."
    );
  });

  it("explains eligible and not_eligible results", () => {
    expect(
      describeVerdict({ verdict: "eligible", checks: [check("pass")], activeRuleVersion: 2 })
    ).toBe("Your profile meets every verified criterion in the active rule.");
    expect(
      describeVerdict({
        verdict: "not_eligible",
        checks: [check("fail", "percentage")],
        activeRuleVersion: 3,
      })
    ).toContain("Expand the checks");
  });

  it("explains needs_review for unverified rules vs unconfirmed criteria", () => {
    expect(
      describeVerdict({
        verdict: "needs_review",
        checks: [
          check("unverified", "rule_verification"),
          check("pass"),
        ],
        activeRuleVersion: 1,
      })
    ).toContain("have not been verified against the official notification yet");

    expect(
      describeVerdict({
        verdict: "needs_review",
        checks: [check("pass"), check("unverified", "domicile")],
        activeRuleVersion: 2,
      })
    ).toBe("1 check needs manual review before a final result can be shown.");

    expect(
      describeVerdict({
        verdict: "needs_review",
        checks: [check("unverified", "domicile"), check("unverified", "course_duration")],
        activeRuleVersion: 2,
      })
    ).toBe("2 checks need manual review before a final result can be shown.");

    expect(
      describeVerdict({ verdict: "needs_review", checks: [check("pass")], activeRuleVersion: 2 })
    ).toBe("This result needs manual review.");
  });
});
