import {
  ApiErrorSchema,
  DPDP_CONSENT_VERSION,
  EligibilityBatchCheckResponseSchema,
  EligibilityCheckResponseSchema,
  EligibilityRuleVersionListResponseSchema,
  EligibilityRuleVersionResponseSchema,
  type CreateEligibilityRuleVersion,
  type EligibilityResult,
} from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { VerifiedToken } from "../auth/token-verifier.js";
import type {
  EligibilityRepository,
  EligibilityRuleRecord,
} from "../repositories/eligibility.repository.js";
import type { RecruitmentRepository } from "../repositories/recruitment.repository.js";
import {
  createFakeAccounts,
  createFakeProfiles,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";

function createFakeEligibility(): {
  repository: EligibilityRepository;
  notifications: Set<string>;
  rules: EligibilityRuleRecord[];
  evaluations: Array<{
    userId: string;
    notificationId: string;
    ruleVersionId: string;
    result: EligibilityResult;
  }>;
} {
  const notifications = new Set<string>();
  const rules: EligibilityRuleRecord[] = [];
  const evaluations: Array<{
    userId: string;
    notificationId: string;
    ruleVersionId: string;
    result: EligibilityResult;
  }> = [];

  function toRecord(
    actorId: string,
    notificationId: string,
    versionNumber: number,
    input: CreateEligibilityRuleVersion,
  ): EligibilityRuleRecord {
    const now = new Date();
    return {
      id: randomUUID(),
      notificationId,
      versionNumber,
      cutoffDate: input.cutoffDate
        ? new Date(`${input.cutoffDate}T00:00:00.000Z`)
        : null,
      minAgeYears: input.minAgeYears,
      maxAgeYears: input.maxAgeYears,
      ageRelaxations: input.ageRelaxations ?? null,
      education: input.education ?? null,
      publishedAt: now,
      createdById: actorId,
      createdAt: now,
    };
  }

  const repository: EligibilityRepository = {
    notificationExists(notificationId) {
      return Promise.resolve(notifications.has(notificationId));
    },
    getLatestRuleVersion(notificationId) {
      const latest = rules
        .filter((rule) => rule.notificationId === notificationId)
        .sort((a, b) => b.versionNumber - a.versionNumber)[0];
      return Promise.resolve(latest ?? null);
    },
    listRuleVersions(notificationId) {
      if (!notifications.has(notificationId)) {
        return Promise.resolve(null);
      }
      return Promise.resolve(
        rules
          .filter((rule) => rule.notificationId === notificationId)
          .sort((a, b) => b.versionNumber - a.versionNumber),
      );
    },
    createRuleVersion(actorId, notificationId, input) {
      if (!notifications.has(notificationId)) {
        return Promise.resolve(null);
      }
      const latest = rules
        .filter((rule) => rule.notificationId === notificationId)
        .reduce((max, rule) => Math.max(max, rule.versionNumber), 0);
      const created = toRecord(actorId, notificationId, latest + 1, input);
      rules.push(created);
      return Promise.resolve(created);
    },
    createEvaluation(userId, notificationId, ruleVersionId, result) {
      evaluations.push({ userId, notificationId, ruleVersionId, result });
      return Promise.resolve();
    },
  };

  return { repository, notifications, rules, evaluations };
}

const adminId = randomUUID();
const userId = randomUUID();
const unconfirmedUserId = randomUUID();

const tokens: Record<string, VerifiedToken> = {
  admin: {
    userId: adminId,
    emailVerified: true,
    isAnonymous: false,
    isAdmin: true,
  },
  user: { userId, emailVerified: true, isAnonymous: false },
  unconfirmed: {
    userId: unconfirmedUserId,
    emailVerified: false,
    isAnonymous: false,
  },
};

function setupApp() {
  const accounts = createFakeAccounts();
  const profiles = createFakeProfiles();
  const eligibility = createFakeEligibility();
  const notificationId = randomUUID();
  eligibility.notifications.add(notificationId);

  const app = createApp({
    health: createStubHealth(),
    auth: createFakeVerifier(tokens),
    accounts: accounts.repository,
    profiles: profiles.repository,
    recruitment: {} as RecruitmentRepository,
    eligibility: eligibility.repository,
    config: {
      corsOrigins: ["http://localhost:3000"],
      trustProxy: false,
    },
  });

  return { app, accounts, profiles, eligibility, notificationId };
}

function auth(req: request.Test, token = "user"): request.Test {
  return req.set("Authorization", `Bearer ${token}`);
}

const ruleV1 = {
  cutoffDate: "2027-01-01",
  minAgeYears: 21,
  maxAgeYears: 30,
  ageRelaxations: {
    categories: [{ category: "OBC_NCL", maxAgeRelaxationYears: 3 }],
    pwbdMaxAgeRelaxationYears: 5,
    exServicemenMaxAgeRelaxationYears: null,
  },
  education: {
    requiredDegrees: ["B.Tech"],
    requiredBranches: null,
    minGraduationPercentage: 60,
    maxActiveBacklogs: 0,
    allowPursuing: false,
    allowExtendedDuration: true,
  },
};

async function grantConsentAndProfile(app: ReturnType<typeof createApp>) {
  const consent = await auth(request(app).post("/api/v1/me/consents")).send({
    version: DPDP_CONSENT_VERSION,
    accepted: true,
  });
  expect(consent.status).toBe(200);

  const profile = await auth(request(app).patch("/api/v1/me/profile")).send({
    dateOfBirth: "1990-01-01",
    category: "OBC_NCL",
    degree: "B.Tech",
    branch: "CSE",
    graduationPercentage: 75,
    completionStatus: "completed",
    courseDurationYears: 5,
    standardDurationYears: 4,
    activeBacklogs: 0,
    pwbdApplicable: true,
  });
  expect(profile.status).toBe(200);
}

describe("Phase 3 eligibility endpoints", () => {
  it("allows only admins to publish rule versions and validates the payload", async () => {
    const { app, notificationId, eligibility } = setupApp();

    const forbidden = await auth(
      request(app).post(
        `/api/v1/admin/notifications/${notificationId}/eligibility-rules`,
      ),
      "user",
    ).send(ruleV1);
    expect(forbidden.status).toBe(403);
    expect(eligibility.rules).toHaveLength(0);

    const invalid = await auth(
      request(app).post(
        `/api/v1/admin/notifications/${notificationId}/eligibility-rules`,
      ),
      "admin",
    ).send({ ...ruleV1, minAgeYears: 40, maxAgeYears: 30 });
    expect(invalid.status).toBe(400);

    const created = await auth(
      request(app).post(
        `/api/v1/admin/notifications/${notificationId}/eligibility-rules`,
      ),
      "admin",
    ).send(ruleV1);
    expect(created.status).toBe(201);
    const parsed = EligibilityRuleVersionResponseSchema.parse(created.body);
    expect(parsed.ruleVersion.versionNumber).toBe(1);
    expect(parsed.ruleVersion.cutoffDate).toBe("2027-01-01");

    const publicList = await request(app).get(
      `/api/v1/notifications/${notificationId}/eligibility-rules`,
    );
    expect(publicList.status).toBe(200);
    const list = EligibilityRuleVersionListResponseSchema.parse(publicList.body);
    expect(list.items).toHaveLength(1);
  });

  it("requires active DPDP consent and confirmed email before processing profile data", async () => {
    const { app, notificationId } = setupApp();

    const created = await auth(
      request(app).post(
        `/api/v1/admin/notifications/${notificationId}/eligibility-rules`,
      ),
      "admin",
    ).send(ruleV1);
    expect(created.status).toBe(201);

    const noConsent = await auth(
      request(app).post(
        `/api/v1/notifications/${notificationId}/check-eligibility`,
      ),
    );
    expect(noConsent.status).toBe(403);
    expect(ApiErrorSchema.parse(noConsent.body).error.code).toBe(
      "CONSENT_REQUIRED",
    );

    const unconfirmed = await auth(
      request(app).post(
        `/api/v1/notifications/${notificationId}/check-eligibility`,
      ),
      "unconfirmed",
    );
    expect(unconfirmed.status).toBe(403);
  });

  it("checks eligibility and preserves past evaluations when a new rule version is published", async () => {
    const { app, notificationId, eligibility } = setupApp();

    const v1 = await auth(
      request(app).post(
        `/api/v1/admin/notifications/${notificationId}/eligibility-rules`,
      ),
      "admin",
    ).send(ruleV1);
    expect(v1.status).toBe(201);
    const v1Id = EligibilityRuleVersionResponseSchema.parse(v1.body).ruleVersion
      .id;

    await grantConsentAndProfile(app);

    const firstCheck = await auth(
      request(app).post(
        `/api/v1/notifications/${notificationId}/check-eligibility`,
      ),
    );
    expect(firstCheck.status).toBe(200);
    const firstResult = EligibilityCheckResponseSchema.parse(firstCheck.body);
    expect(firstResult.result.status).toBe("eligible");
    expect(firstResult.result.ruleVersionId).toBe(v1Id);
    expect(firstResult.result.ruleVersionNumber).toBe(1);

    const v2 = await auth(
      request(app).post(
        `/api/v1/admin/notifications/${notificationId}/eligibility-rules`,
      ),
      "admin",
    ).send({
      cutoffDate: "2027-01-01",
      minAgeYears: 21,
      maxAgeYears: 25,
      ageRelaxations: {
        categories: [],
        pwbdMaxAgeRelaxationYears: null,
        exServicemenMaxAgeRelaxationYears: null,
      },
      education: ruleV1.education,
    });
    expect(v2.status).toBe(201);
    const v2Id = EligibilityRuleVersionResponseSchema.parse(v2.body).ruleVersion
      .id;

    const secondCheck = await auth(
      request(app).post(
        `/api/v1/notifications/${notificationId}/check-eligibility`,
      ),
    );
    expect(secondCheck.status).toBe(200);
    const secondResult = EligibilityCheckResponseSchema.parse(secondCheck.body);
    expect(secondResult.result.status).toBe("not_eligible");
    expect(secondResult.result.decidingRule).toBe("age.maximum");
    expect(secondResult.result.ruleVersionNumber).toBe(2);
    expect(secondResult.result.ruleVersionId).toBe(v2Id);

    const list = await request(app).get(
      `/api/v1/notifications/${notificationId}/eligibility-rules`,
    );
    const versions = EligibilityRuleVersionListResponseSchema.parse(list.body);
    expect(versions.items.map((item) => item.versionNumber)).toEqual([2, 1]);

    expect(eligibility.evaluations).toHaveLength(2);
    expect(eligibility.evaluations[0]?.ruleVersionId).toBe(v1Id);
    expect(eligibility.evaluations[0]?.result.status).toBe("eligible");
    expect(eligibility.evaluations[1]?.ruleVersionId).toBe(v2Id);
    expect(eligibility.evaluations[1]?.result.status).toBe("not_eligible");
  });

  it("returns cannot determine for notifications without rules and supports batch checks", async () => {
    const { app, notificationId, eligibility } = setupApp();

    await grantConsentAndProfile(app);

    const withoutRule = await auth(
      request(app).post(
        `/api/v1/notifications/${notificationId}/check-eligibility`,
      ),
    );
    expect(withoutRule.status).toBe(200);
    expect(
      EligibilityCheckResponseSchema.parse(withoutRule.body).result.status,
    ).toBe("cannot_determine");

    const noRulesNotification = randomUUID();
    eligibility.notifications.add(noRulesNotification);

    const batch = await auth(
      request(app).post("/api/v1/notifications/check-eligibility"),
    ).send({ notificationIds: [notificationId, noRulesNotification] });
    expect(batch.status).toBe(200);
    const parsed = EligibilityBatchCheckResponseSchema.parse(batch.body);
    expect(parsed.results).toHaveLength(2);
    expect(parsed.results[0]?.status).toBe("cannot_determine");
    expect(parsed.results[0]?.decidingRule).toBe("rule_version");
    expect(parsed.results[1]?.notificationId).toBe(noRulesNotification);

    const duplicate = await auth(
      request(app).post("/api/v1/notifications/check-eligibility"),
    ).send({ notificationIds: [notificationId, notificationId] });
    expect(duplicate.status).toBe(400);

    const batchMissing = await auth(
      request(app).post("/api/v1/notifications/check-eligibility"),
    ).send({ notificationIds: [notificationId, randomUUID()] });
    expect(batchMissing.status).toBe(404);
  });

  it("returns 404 for unknown notifications", async () => {
    const { app } = setupApp();
    const missingId = randomUUID();

    const consent = await auth(
      request(app).post("/api/v1/me/consents"),
    ).send({
      version: DPDP_CONSENT_VERSION,
      accepted: true,
    });
    expect(consent.status).toBe(200);

    const single = await auth(
      request(app).post(
        `/api/v1/notifications/${missingId}/check-eligibility`,
      ),
    );
    expect(single.status).toBe(404);

    const rules = await request(app).get(
      `/api/v1/notifications/${missingId}/eligibility-rules`,
    );
    expect(rules.status).toBe(404);
  });
});
