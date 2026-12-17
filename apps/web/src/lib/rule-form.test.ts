import { describe, expect, it } from "vitest";
import { ruleVersionSchema } from "@cherry/shared";
import {
  emptyRuleFormValues,
  ruleFormValuesToPayload,
  ruleToFormValues,
} from "./rule-form";
import type { RuleVersion } from "@/types";

const activeRule: RuleVersion = {
  id: "rule-1",
  version: 2,
  notificationRef: "SSC-CGL-2027-01",
  isActive: true,
  ageCutoffDate: "2027-01-01",
  minAge: 18,
  maxAge: 32,
  relaxations: {
    age: [
      { category: "OBC_NCL", years: 3 },
      { pwbd: true, years: 10 },
      { category: "SC", pwbd: true, years: 15 },
    ],
    notes: "As per notification para 4",
  },
  allowedDegrees: ["B.Tech", "B.E."],
  allowedBranches: ["CSE", "IT"],
  minPercentage: 60,
  allowFinalYear: false,
  maxActiveBacklogs: 0,
  minExperienceMonths: null,
  domicileRequired: null,
  requiresStrictDuration: true,
  source: "Official notification PDF",
  verifiedBy: "verifier@cherry.local",
  notes: "Tentative ages",
  createdAt: "2026-12-17T05:30:00.000Z",
};

describe("rule form mapping", () => {
  it("prefills from the active rule but always starts unverified", () => {
    const values = ruleToFormValues(activeRule);
    expect(values.notificationRef).toBe("SSC-CGL-2027-01");
    expect(values.ageCutoffDate).toBe("2027-01-01");
    expect(values.relaxations).toEqual([
      { category: "OBC_NCL", pwbd: "", years: "3" },
      { category: "", pwbd: "true", years: "10" },
      { category: "SC", pwbd: "true", years: "15" },
    ]);
    expect(values.allowedDegrees).toBe("B.Tech, B.E.");
    expect(values.allowedBranches).toBe("CSE, IT");
    expect(values.relaxationNotes).toBe("As per notification para 4");
    expect(values.requiresStrictDuration).toBe(true);
    expect(values.verified).toBe(false);
  });

  it("omits verifiedBy when the verification box is unchecked", () => {
    const values = { ...ruleToFormValues(activeRule), verified: false };
    const payload = ruleFormValuesToPayload(values, "user@cherry.local");
    expect(payload.verifiedBy).toBeUndefined();
    expect(ruleVersionSchema.parse(payload)).toEqual(payload);
  });

  it("sets verifiedBy to the user's email when checked and round-trips the criteria", () => {
    const values = { ...ruleToFormValues(activeRule), verified: true };
    const payload = ruleFormValuesToPayload(values, "user@cherry.local");
    expect(payload.verifiedBy).toBe("user@cherry.local");
    expect(payload.relaxations?.age).toEqual([
      { category: "OBC_NCL", years: 3 },
      { pwbd: true, years: 10 },
      { category: "SC", pwbd: true, years: 15 },
    ]);
    expect(payload.allowedDegrees).toEqual(["B.Tech", "B.E."]);
    expect(payload.allowedBranches).toEqual(["CSE", "IT"]);
    expect(payload.requiresStrictDuration).toBe(true);
    expect(ruleVersionSchema.parse(payload)).toEqual(payload);
  });

  it("produces a valid empty rule with no relaxations", () => {
    const payload = ruleFormValuesToPayload(emptyRuleFormValues(), null);
    expect(payload.relaxations).toEqual({ age: [] });
    expect(payload.allowedDegrees).toEqual([]);
    expect(payload.allowedBranches).toEqual([]);
    expect(ruleVersionSchema.safeParse(payload).success).toBe(true);
  });

  it("rejects a relaxation row without a category or PwBD condition", () => {
    const values = {
      ...emptyRuleFormValues(),
      relaxations: [{ category: "" as const, pwbd: "" as const, years: "5" }],
    };
    const result = ruleVersionSchema.safeParse(ruleFormValuesToPayload(values, "user@cherry.local"));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path.join(".")).toBe("relaxations.age.0");
    }
  });

  it("reports minAge > maxAge on the minAge field and rejects bad percentages", () => {
    const values = {
      ...emptyRuleFormValues(),
      minAge: "40",
      maxAge: "30",
      minPercentage: "120",
    };
    const result = ruleVersionSchema.safeParse(ruleFormValuesToPayload(values, "user@cherry.local"));
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join("."));
      expect(paths).toEqual(expect.arrayContaining(["minAge", "minPercentage"]));
    }
  });
});
