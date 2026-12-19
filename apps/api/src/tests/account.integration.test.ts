import "dotenv/config";
import {
  ApiErrorSchema,
  DPDP_CONSENT_VERSION,
  MeResponseSchema,
  WithdrawConsentResponseSchema,
} from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createPrismaClient } from "../lib/prisma.js";
import { createPrismaAccountRepository } from "../repositories/account.repository.js";
import {
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const databaseUrl = connectionString ?? "";

describe.skipIf(!connectionString)("account persistence", () => {
  let prisma: ReturnType<typeof createPrismaClient>;

  beforeAll(() => {
    prisma = createPrismaClient(databaseUrl);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  function createTestApp(userId: string) {
    const token = `token-${userId}`;
    const app = createApp({
      health: createStubHealth(),
      auth: createFakeVerifier({
        [token]: { userId, emailVerified: true, isAnonymous: false },
      }),
      accounts: createPrismaAccountRepository(prisma),
      config: { corsOrigins: ["http://localhost:3000"], trustProxy: false },
    });
    return { app, token };
  }

  it("creates the users row idempotently from the verified token subject", async () => {
    const userId = randomUUID();
    const { app, token } = createTestApp(userId);

    try {
      const first = await request(app)
        .get("/api/v1/me")
        .set("Authorization", `Bearer ${token}`);
      const [second, third] = await Promise.all([
        request(app)
          .get("/api/v1/me")
          .set("Authorization", `Bearer ${token}`),
        request(app)
          .get("/api/v1/me")
          .set("Authorization", `Bearer ${token}`),
      ]);

      for (const response of [first, second, third]) {
        expect(response.status).toBe(200);
        expect(MeResponseSchema.safeParse(response.body).success).toBe(true);
        expect(response.body).toMatchObject({
          user: { id: userId },
          consent: {
            requiredVersion: DPDP_CONSENT_VERSION,
            accepted: false,
            latest: null,
          },
        });
      }
      expect(first.body).toEqual(second.body);
      expect(first.body).toEqual(third.body);
      expect(
        await prisma.user.count({ where: { id: userId } }),
      ).toBe(1);
      expect(
        await prisma.dpdpConsent.count({ where: { userId } }),
      ).toBe(0);
    } finally {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });

  it("grants only the current version and withdraws while erasing sensitive profile fields", async () => {
    const userId = randomUUID();
    const { app, token } = createTestApp(userId);

    try {
      const created = await request(app)
        .get("/api/v1/me")
        .set("Authorization", `Bearer ${token}`);
      expect(created.status).toBe(200);

      const wrongVersion = await request(app)
        .post("/api/v1/me/consents")
        .set("Authorization", `Bearer ${token}`)
        .send({ version: "1999-01-01", accepted: true });
      const wrongBody: unknown = wrongVersion.body;

      expect(wrongVersion.status).toBe(400);
      expect(ApiErrorSchema.safeParse(wrongBody).success).toBe(true);
      expect(wrongBody).toMatchObject({
        error: {
          code: "BAD_REQUEST",
          message: "Unsupported consent version",
          details: { version: ["Use the current consent version"] },
        },
      });
      expect(
        await prisma.dpdpConsent.count({ where: { userId } }),
      ).toBe(0);

      const granted = await request(app)
        .post("/api/v1/me/consents")
        .set("Authorization", `Bearer ${token}`)
        .send({ version: DPDP_CONSENT_VERSION, accepted: true });
      const grantedBody: unknown = granted.body;

      expect(granted.status).toBe(200);
      expect(MeResponseSchema.safeParse(grantedBody).success).toBe(true);
      expect(grantedBody).toMatchObject({
        consent: {
          requiredVersion: DPDP_CONSENT_VERSION,
          accepted: true,
          latest: {
            version: DPDP_CONSENT_VERSION,
            action: "granted",
          },
        },
      });
      expect(
        await prisma.dpdpConsent.count({ where: { userId } }),
      ).toBe(1);

      await prisma.candidateProfile.create({
        data: {
          userId,
          dateOfBirth: new Date("2000-01-02T00:00:00.000Z"),
          gender: "female",
          category: "OBC_NCL",
          degree: "B.Tech",
          branch: "CSE",
          graduationPercentage: 75,
          completionStatus: "completed",
          courseDurationYears: 4,
          standardDurationYears: 4,
          completionYear: 2022,
          activeBacklogs: 0,
          workExperienceMonths: 0,
          skills: ["TypeScript"],
          pwbdApplicable: true,
          pwbdPercentage: 40,
          annualFamilyIncomeInr: 500_000n,
          stateDomicile: "Bihar",
          jobPreferences: { roles: ["developer"] },
          preparedExams: ["GATE"],
        },
      });

      const withdrawn = await request(app)
        .post("/api/v1/me/consents/withdraw")
        .set("Authorization", `Bearer ${token}`);
      const withdrawnBody: unknown = withdrawn.body;

      expect(withdrawn.status).toBe(200);
      expect(
        WithdrawConsentResponseSchema.safeParse(withdrawnBody).success,
      ).toBe(true);
      expect(withdrawnBody).toMatchObject({
        consent: {
          requiredVersion: DPDP_CONSENT_VERSION,
          accepted: false,
          latest: {
            version: DPDP_CONSENT_VERSION,
            action: "withdrawn",
          },
        },
      });

      const profile = await prisma.candidateProfile.findUniqueOrThrow({
        where: { userId },
      });
      expect(profile).toMatchObject({
        dateOfBirth: null,
        gender: null,
        category: null,
        pwbdApplicable: false,
        pwbdPercentage: null,
        annualFamilyIncomeInr: null,
        degree: "B.Tech",
        branch: "CSE",
        graduationPercentage: 75,
        completionStatus: "completed",
        activeBacklogs: 0,
        workExperienceMonths: 0,
        skills: ["TypeScript"],
        stateDomicile: "Bihar",
        preparedExams: ["GATE"],
        jobPreferences: { roles: ["developer"] },
      });

      const events = await prisma.dpdpConsent.findMany({
        where: { userId },
        orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      });
      expect(events).toHaveLength(2);
      expect(events.map((event) => event.action)).toEqual([
        "granted",
        "withdrawn",
      ]);
      expect(events.every((event) => event.version === DPDP_CONSENT_VERSION)).toBe(
        true,
      );
    } finally {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });

  it("withdraws even when the user has no candidate profile yet", async () => {
    const userId = randomUUID();
    const { app, token } = createTestApp(userId);

    try {
      expect(
        (
          await request(app)
            .get("/api/v1/me")
            .set("Authorization", `Bearer ${token}`)
        ).status,
      ).toBe(200);

      const withdrawn = await request(app)
        .post("/api/v1/me/consents/withdraw")
        .set("Authorization", `Bearer ${token}`);

      expect(withdrawn.status).toBe(200);
      expect(
        WithdrawConsentResponseSchema.safeParse(withdrawn.body).success,
      ).toBe(true);
      expect(
        await prisma.candidateProfile.findUnique({ where: { userId } }),
      ).toBeNull();
      expect(
        await prisma.dpdpConsent.count({
          where: { userId, action: "withdrawn" },
        }),
      ).toBe(1);
    } finally {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });
});
