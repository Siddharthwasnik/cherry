import { describe, expect, it } from "vitest";
import { profileSchema } from "@cherry/shared";
import {
  emptyProfileFormValues,
  formValuesToProfilePayload,
  hasDurationMismatch,
  mergeSkillTokens,
  profileToFormValues,
} from "./profile-form";
import type { CandidateProfile } from "@/types";

const savedProfile: CandidateProfile = {
  id: "profile-1",
  dateOfBirth: "2001-08-15",
  degree: "B.Tech",
  branch: "CSE",
  graduationPercentage: 78.5,
  completionStatus: "completed",
  courseDurationYears: 4,
  standardDurationYears: 4,
  completionYear: 2024,
  category: "OBC_NCL",
  pwbdApplicable: true,
  pwbdPercentage: 45,
  annualFamilyIncomeInr: 900000,
  stateDomicile: "Bihar",
  workExperienceMonths: 7,
  activeBacklogs: 1,
  skills: ["React", "Node.js"],
  updatedAt: "2026-12-17T05:30:00.000Z",
};

describe("profile form mapping", () => {
  it("falls back to API column defaults when no profile exists yet", () => {
    expect(profileToFormValues(null)).toEqual(emptyProfileFormValues());
  });

  it("round-trips a saved profile without shifting the date of birth", () => {
    const values = profileToFormValues(savedProfile);
    expect(values.dateOfBirth).toBe("2001-08-15");

    const payload = formValuesToProfilePayload(values);
    expect(payload).toMatchObject({
      dateOfBirth: "2001-08-15",
      graduationPercentage: 78.5,
      completionYear: 2024,
      pwbdApplicable: true,
      pwbdPercentage: 45,
      annualFamilyIncomeInr: 900000,
      stateDomicile: "Bihar",
      workExperienceMonths: 7,
      activeBacklogs: 1,
      skills: ["React", "Node.js"],
    });
    expect(profileSchema.parse(payload)).toEqual(payload);
  });

  it("maps blank optional fields to null and drops PwBD percentage when not applicable", () => {
    const values = {
      ...emptyProfileFormValues(),
      degree: "  B.Tech  ",
      branch: " CSE ",
      pwbdPercentage: "40",
      annualFamilyIncomeInr: " ",
      stateDomicile: "",
      completionYear: "",
    };
    const payload = formValuesToProfilePayload(values);
    expect(payload.degree).toBe("B.Tech");
    expect(payload.branch).toBe("CSE");
    expect(payload.dateOfBirth).toBeNull();
    expect(payload.graduationPercentage).toBeNull();
    expect(payload.completionYear).toBeNull();
    expect(payload.pwbdPercentage).toBeNull();
    expect(payload.annualFamilyIncomeInr).toBeNull();
    expect(payload.stateDomicile).toBeNull();
  });

  it("passes invalid numeric text through so Zod reports it per field", () => {
    const values = {
      ...emptyProfileFormValues(),
      graduationPercentage: "abc",
    };
    const payload = formValuesToProfilePayload(values);
    const result = profileSchema.safeParse(payload);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join("."))).toContain(
        "graduationPercentage"
      );
    }
  });
});

describe("hasDurationMismatch", () => {
  it("flags only when course duration is longer than standard", () => {
    expect(
      hasDurationMismatch({ courseDurationYears: "5", standardDurationYears: "4" })
    ).toBe(true);
    expect(
      hasDurationMismatch({ courseDurationYears: "4", standardDurationYears: "4" })
    ).toBe(false);
    expect(
      hasDurationMismatch({ courseDurationYears: "3", standardDurationYears: "4" })
    ).toBe(false);
  });

  it("does not warn while either field is blank", () => {
    expect(
      hasDurationMismatch({ courseDurationYears: "5", standardDurationYears: "" })
    ).toBe(false);
    expect(
      hasDurationMismatch({ courseDurationYears: "", standardDurationYears: "4" })
    ).toBe(false);
  });
});

describe("mergeSkillTokens", () => {
  it("trims, splits on commas and deduplicates case-insensitively", () => {
    expect(mergeSkillTokens(["React"], " Node.js , react, SQL , ").skills).toEqual([
      "React",
      "Node.js",
      "SQL",
    ]);
  });

  it("reports over-long tokens and the count cap", () => {
    expect(mergeSkillTokens([], "a".repeat(41)).rejected).toMatch(/40 characters/);
    const many = mergeSkillTokens(["one", "two"], "three", 2);
    expect(many.skills).toEqual(["one", "two"]);
    expect(many.rejected).toMatch(/up to 2 skills/);
  });
});
