import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  dateOnlySchema,
  profileSchema,
  registerSchema,
  ruleVersionSchema,
} from "../src";

describe("shared date-only validation", () => {
  it("accepts real calendar dates", () => {
    expect(dateOnlySchema.safeParse("2024-02-29").success).toBe(true);
  });

  it("rejects impossible or malformed dates", () => {
    for (const value of ["2026-02-29", "2026-13-01", "16-12-2026", "2026-1-1"]) {
      expect(dateOnlySchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("shared register schema", () => {
  const base = {
    name: "Test User",
    email: "Test@Example.com",
    password: "Password1",
    dpdpConsentVersion: "2023-08-11",
  };

  it("requires explicit consent and normalizes email", () => {
    expect(registerSchema.safeParse({ ...base, dpdpConsent: true }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, dpdpConsent: false }).success).toBe(false);

    const parsed = registerSchema.parse({ ...base, dpdpConsent: true });
    expect(parsed.email).toBe("test@example.com");
  });

  it("rejects unknown fields", () => {
    expect(
      registerSchema.safeParse({ ...base, dpdpConsent: true, isAdmin: true }).success
    ).toBe(false);
  });
});

describe("shared profile schema", () => {
  it("accepts date-only DOB and rejects extra fields", () => {
    expect(profileSchema.safeParse({ dateOfBirth: "2000-01-15" }).success).toBe(true);
    expect(profileSchema.safeParse({ userId: "hack" }).success).toBe(false);
    expect(profileSchema.safeParse({ dateOfBirth: "2000-02-30" }).success).toBe(false);
  });
});

describe("shared password change schema", () => {
  it("requires the new password to satisfy the password policy", () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: "OldPass1", newPassword: "short" })
        .success
    ).toBe(false);
  });

  it("rejects reusing the current password and unknown fields", () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: "SamePass1", newPassword: "SamePass1" })
        .success
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "OldPass1",
        newPassword: "NewPass12",
        userId: "x",
      }).success
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({ currentPassword: "OldPass1", newPassword: "NewPass12" })
        .success
    ).toBe(true);
  });
});

describe("shared eligibility rule schema", () => {
  it("rejects a minAge above maxAge", () => {
    const result = ruleVersionSchema.safeParse({ minAge: 35, maxAge: 30 });
    expect(result.success).toBe(false);
  });

  it("rejects a relaxation that targets nothing", () => {
    const result = ruleVersionSchema.safeParse({ relaxations: { age: [{ years: 3 }] } });
    expect(result.success).toBe(false);
  });

  it("accepts stacked category and PwBD relaxations", () => {
    const result = ruleVersionSchema.safeParse({
      ageCutoffDate: "2026-01-01",
      minAge: 21,
      maxAge: 30,
      relaxations: {
        age: [
          { category: "OBC_NCL", years: 3 },
          { pwbd: true, years: 10 },
        ],
      },
    });
    expect(result.success).toBe(true);
  });
});
