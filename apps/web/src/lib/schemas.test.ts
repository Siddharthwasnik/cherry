import { describe, expect, it } from "vitest";
import {
  DPDP_CONSENT_VERSION,
  profileSchema,
  registerSchema,
  ruleVersionSchema,
} from "@cherry/shared";

// Confirms the web app consumes the single shared validation source used by
// the API — no duplicate schemas live in apps/web.
describe("shared schemas available to the web app", () => {
  it("validates registration with the shared consent constant", () => {
    const result = registerSchema.safeParse({
      name: "Web Tester",
      email: "WEB@example.com",
      password: "Password1",
      dpdpConsent: true,
      dpdpConsentVersion: DPDP_CONSENT_VERSION,
    });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe("web@example.com");
  });

  it("validates profile and eligibility rule payloads", () => {
    expect(profileSchema.safeParse({ dateOfBirth: "2000-01-15", category: "OBC_NCL" }).success).toBe(
      true
    );
    expect(ruleVersionSchema.safeParse({ minAge: 21, maxAge: 30 }).success).toBe(true);
    expect(ruleVersionSchema.safeParse({ minAge: 35, maxAge: 30 }).success).toBe(false);
  });
});
