import { DPDP_CONSENT_VERSION } from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import {
  createFakeAccounts,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";

afterEach(() => {
  vi.restoreAllMocks();
});

function captureOutput() {
  const stdout: string[] = [];
  const stderr: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation(
    (chunk: string | Uint8Array) => {
      stdout.push(
        typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"),
      );
      return true;
    },
  );
  vi.spyOn(process.stderr, "write").mockImplementation(
    (chunk: string | Uint8Array) => {
      stderr.push(
        typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"),
      );
      return true;
    },
  );
  return { stdout, stderr };
}

describe("log safety", () => {
  it("never logs tokens, emails, query strings or sensitive body fields", async () => {
    const userId = randomUUID();
    const token = "secret-token-value";
    const sensitive = {
      token,
      userId,
      email: "private@example.com",
      dateOfBirth: "2000-01-02",
      category: "OBC_NCL",
      disabilityPercentage: "SENSITIVE_DISABILITY_VALUE_42",
      annualIncome: "SENSITIVE_INCOME_500000",
    };
    const accounts = createFakeAccounts();
    const app = createApp({
      health: createStubHealth(),
      auth: createFakeVerifier({
        [token]: { userId, emailVerified: true, isAnonymous: false },
      }),
      accounts: accounts.repository,
      config: { corsOrigins: ["http://localhost:3000"], trustProxy: false },
    });
    const { stdout, stderr } = captureOutput();

    await request(app)
      .get(
        `/api/v1/me?access_token=${token}&email=${encodeURIComponent(sensitive.email)}&dateOfBirth=${sensitive.dateOfBirth}`,
      )
      .set("Authorization", `Bearer ${token}`);

    await request(app)
      .post("/api/v1/me/consents")
      .set("Authorization", `Bearer ${token}`)
      .send({ version: DPDP_CONSENT_VERSION, accepted: true });

    await request(app)
      .post("/api/v1/me/consents")
      .set("Authorization", `Bearer ${token}`)
      .send({
        version: DPDP_CONSENT_VERSION,
        accepted: true,
        email: sensitive.email,
        dateOfBirth: sensitive.dateOfBirth,
        category: sensitive.category,
        pwbdPercentage: sensitive.disabilityPercentage,
        annualFamilyIncomeInr: sensitive.annualIncome,
      });

    accounts.repository.withdrawConsentAndEraseProfile = () =>
      Promise.reject(
        new Error(
          `${sensitive.token} ${sensitive.email} ${sensitive.dateOfBirth} ${sensitive.category}`,
        ),
      );

    const failed = await request(app)
      .post("/api/v1/me/consents/withdraw")
      .set("Authorization", `Bearer ${token}`);
    expect(failed.status).toBe(500);

    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });

    const logs = [...stdout, ...stderr].join("");
    expect(logs).toContain("GET /api/v1/me 200");
    expect(logs).toContain("POST /api/v1/me/consents 200");
    expect(logs).toContain("POST /api/v1/me/consents 400");
    expect(logs).toContain("Unhandled error: Error");

    for (const value of Object.values(sensitive)) {
      expect(logs).not.toContain(value);
    }
    expect(logs).not.toContain("dateOfBirth");
    expect(logs).not.toContain("OBC_NCL");
  });
});
