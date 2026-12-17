import { describe, expect, it } from "vitest";
import { describeRelaxation, describeRuleSummary } from "./rule-display";
import type { RuleVersion } from "@/types";

const baseRule: RuleVersion = {
  id: "rule-1",
  version: 1,
  notificationRef: null,
  isActive: true,
  ageCutoffDate: null,
  minAge: null,
  maxAge: null,
  relaxations: null,
  allowedDegrees: [],
  allowedBranches: [],
  minPercentage: null,
  allowFinalYear: false,
  maxActiveBacklogs: null,
  minExperienceMonths: null,
  domicileRequired: null,
  requiresStrictDuration: false,
  source: null,
  verifiedBy: null,
  notes: null,
  createdAt: "2026-12-17T05:30:00.000Z",
};

describe("describeRelaxation", () => {
  it("describes category-only, PwBD-only and combined conditions", () => {
    expect(describeRelaxation({ category: "OBC_NCL", years: 3 })).toBe("OBC-NCL +3");
    expect(describeRelaxation({ pwbd: true, years: 10 })).toBe("PwBD +10");
    expect(describeRelaxation({ category: "SC", pwbd: true, years: 15 })).toBe("SC + PwBD +15");
    expect(describeRelaxation({ pwbd: false, years: 0 })).toBe("Non-PwBD +0");
  });
});

describe("describeRuleSummary", () => {
  it("returns an empty string when no criteria are set", () => {
    expect(describeRuleSummary(baseRule)).toBe("");
  });

  it("joins every declared criterion with middle dots", () => {
    const rule: RuleVersion = {
      ...baseRule,
      minAge: 18,
      maxAge: 32,
      relaxations: { age: [{ category: "OBC_NCL", years: 3 }, { pwbd: true, years: 10 }] },
      allowedDegrees: ["B.Tech"],
      allowedBranches: ["CSE", "IT"],
      minPercentage: 60,
      maxActiveBacklogs: 0,
      minExperienceMonths: 6,
      domicileRequired: "Madhya Pradesh",
      allowFinalYear: true,
      requiresStrictDuration: true,
    };
    expect(describeRuleSummary(rule)).toBe(
      "Age 18–32 · OBC-NCL +3, PwBD +10 · Degree: B.Tech · Branch: CSE, IT · Min 60% · Active backlogs ≤ 0 · Experience ≥ 6 months · Domicile: Madhya Pradesh · Final-year students allowed · Standard course duration required"
    );
  });

  it("uses 'any' for a one-sided age limit and tolerates malformed relaxations", () => {
    const rule: RuleVersion = {
      ...baseRule,
      maxAge: 30,
      relaxations: { age: "not-an-array" } as unknown as RuleVersion["relaxations"],
    };
    expect(describeRuleSummary(rule)).toBe("Age any–30");
  });
});
