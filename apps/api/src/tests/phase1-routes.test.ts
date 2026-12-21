import {
  DPDP_CONSENT_VERSION,
  DataExportSchema,
  ProfileResponseSchema,
  SyllabusMutationResponseSchema,
  TrackedExamDateResponseSchema,
  TrackedExamListResponseSchema,
  TrackedExamResponseSchema,
} from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import type { VerifiedToken } from "../auth/token-verifier.js";
import {
  createFakeAccounts,
  createFakeProfiles,
  createFakeTracker,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";

const userA = randomUUID();
const userB = randomUUID();
const tokenA = "token-user-a";
const tokenB = "token-user-b";
const unconfirmedToken = "token-unconfirmed";

const tokens: Record<string, VerifiedToken> = {
  [tokenA]: { userId: userA, emailVerified: true, isAnonymous: false },
  [tokenB]: { userId: userB, emailVerified: true, isAnonymous: false },
  [unconfirmedToken]: {
    userId: userA,
    emailVerified: false,
    isAnonymous: false,
  },
};

function setupApp() {
  const accounts = createFakeAccounts();
  const profiles = createFakeProfiles();
  const tracker = createFakeTracker();

  const app = createApp({
    health: createStubHealth(),
    auth: createFakeVerifier(tokens),
    accounts: accounts.repository,
    profiles: profiles.repository,
    tracker: tracker.repository,
    config: {
      corsOrigins: ["http://localhost:3000"],
      trustProxy: false,
    },
  });

  return { app, accounts, profiles, tracker };
}

function auth(req: request.Test, token = tokenA): request.Test {
  return req.set("Authorization", `Bearer ${token}`);
}

describe("Phase 1 profile, tracker, isolation, and DPDP compliance", () => {
  it("requires confirmed email for profile, tracker, export, and delete", async () => {
    const { app } = setupApp();

    const [profileRes, examsRes, exportRes, deleteRes] = await Promise.all([
      auth(request(app).get("/api/v1/me/profile"), unconfirmedToken),
      auth(request(app).get("/api/v1/me/exams"), unconfirmedToken),
      auth(request(app).get("/api/v1/me/export"), unconfirmedToken),
      auth(
        request(app).delete("/api/v1/me").send({ confirmation: "DELETE" }),
        unconfirmedToken,
      ),
    ]);

    expect(profileRes.status).toBe(403);
    expect(examsRes.status).toBe(403);
    expect(exportRes.status).toBe(403);
    expect(deleteRes.status).toBe(403);
  });

  it("blocks saving profile without DPDP consent and allows after consent", async () => {
    const { app } = setupApp();

    const denied = await auth(request(app).patch("/api/v1/me/profile")).send({
      dateOfBirth: "1999-05-15",
      category: "OBC_NCL",
      degree: "B.Tech CSE",
      stateDomicile: "Karnataka",
    });

    expect(denied.status).toBe(403);
    expect(denied.body).toEqual({
      error: {
        code: "CONSENT_REQUIRED",
        message:
          "DPDP consent is required before storing or processing profile data",
      },
    });

    const consentRes = await auth(request(app).post("/api/v1/me/consents")).send({
      version: DPDP_CONSENT_VERSION,
      accepted: true,
    });
    expect(consentRes.status).toBe(200);

    const saved = await auth(request(app).patch("/api/v1/me/profile")).send({
      dateOfBirth: "1999-05-15",
      category: "OBC_NCL",
      degree: "B.Tech CSE",
      stateDomicile: "Karnataka",
      pwbdApplicable: true,
      pwbdPercentage: 45,
      annualFamilyIncomeInr: 250000,
    });

    expect(saved.status).toBe(200);
    const parsed = ProfileResponseSchema.parse(saved.body);
    expect(parsed.profile?.dateOfBirth).toBe("1999-05-15");
    expect(parsed.profile?.category).toBe("OBC_NCL");
    expect(parsed.profile?.pwbdPercentage).toBe(45);
    expect(parsed.profile?.annualFamilyIncomeInr).toBe(250000);

    const fetched = await auth(request(app).get("/api/v1/me/profile"));
    expect(fetched.status).toBe(200);
    expect(ProfileResponseSchema.parse(fetched.body).profile?.degree).toBe(
      "B.Tech CSE",
    );
  });

  it("never logs sensitive profile fields in stdout or stderr", async () => {
    const { app } = setupApp();
    const stdoutSpy = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const stderrSpy = vi.spyOn(process.stderr, "write").mockReturnValue(true);

    try {
      await auth(request(app).post("/api/v1/me/consents")).send({
        version: DPDP_CONSENT_VERSION,
        accepted: true,
      });

      await auth(request(app).patch("/api/v1/me/profile")).send({
        dateOfBirth: "1998-11-23",
        category: "SC",
        pwbdApplicable: true,
        pwbdPercentage: 60,
        annualFamilyIncomeInr: 185000,
      });

      // Trigger a validation error with sensitive-looking values too
      await auth(request(app).patch("/api/v1/me/profile")).send({
        dateOfBirth: "1998-11-23",
        pwbdApplicable: false,
        pwbdPercentage: 60,
      });

      const logged = [
        ...stdoutSpy.mock.calls.map(([chunk]) => String(chunk)),
        ...stderrSpy.mock.calls.map(([chunk]) => String(chunk)),
      ].join("\n");

      expect(logged).not.toContain("1998-11-23");
      expect(logged).not.toContain("185000");
      expect(logged).not.toContain("OBC_NCL");
      expect(logged).not.toContain("pwbdPercentage");
    } finally {
      stdoutSpy.mockRestore();
      stderrSpy.mockRestore();
    }
  });

  it("supports tracked exams, dates, syllabus checklist, and progress", async () => {
    const { app } = setupApp();

    const createdRes = await auth(request(app).post("/api/v1/me/exams")).send({
      name: "ISRO Scientist/Engineer SC",
      organization: "ISRO",
      status: "preparing",
      notes: "Focus on OS and CN",
    });
    expect(createdRes.status).toBe(201);
    const created = TrackedExamResponseSchema.parse(createdRes.body);
    const examId = created.exam.id;

    // Add an expected date (no source needed) and a confirmed date (source required)
    const expectedDateRes = await auth(
      request(app).post(`/api/v1/me/exams/${examId}/dates`),
    ).send({
      label: "Expected Notification",
      dateType: "notification_release",
      dateValue: "2027-01-15",
      status: "expected",
    });
    expect(expectedDateRes.status).toBe(201);
    expect(
      TrackedExamDateResponseSchema.parse(expectedDateRes.body).date.status,
    ).toBe("expected");

    const invalidConfirmed = await auth(
      request(app).post(`/api/v1/me/exams/${examId}/dates`),
    ).send({
      label: "Exam Date",
      dateType: "exam_date",
      dateValue: "2027-03-01",
      status: "confirmed",
    });
    expect(invalidConfirmed.status).toBe(400);

    const confirmedDateRes = await auth(
      request(app).post(`/api/v1/me/exams/${examId}/dates`),
    ).send({
      label: "Exam Date",
      dateType: "exam_date",
      dateValue: "2027-03-01",
      status: "confirmed",
      source: "https://www.isro.gov.in/careers",
    });
    expect(confirmedDateRes.status).toBe(201);

    // Syllabus items & progress
    const item1Res = await auth(
      request(app).post(`/api/v1/me/exams/${examId}/syllabus`),
    ).send({ title: "Operating Systems" });
    expect(item1Res.status).toBe(201);
    const item1 = SyllabusMutationResponseSchema.parse(item1Res.body);
    expect(item1.progress).toEqual({ completed: 0, total: 1 });

    const item2Res = await auth(
      request(app).post(`/api/v1/me/exams/${examId}/syllabus`),
    ).send({ title: "Computer Networks" });
    expect(item2Res.status).toBe(201);

    const toggleRes = await auth(
      request(app).patch(
        `/api/v1/me/exams/${examId}/syllabus/${item1.item.id}`,
      ),
    ).send({ isCompleted: true });
    expect(toggleRes.status).toBe(200);
    expect(
      SyllabusMutationResponseSchema.parse(toggleRes.body).progress,
    ).toEqual({ completed: 1, total: 2 });

    const listRes = await auth(request(app).get("/api/v1/me/exams?limit=10"));
    expect(listRes.status).toBe(200);
    const listed = TrackedExamListResponseSchema.parse(listRes.body);
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]?.syllabusProgress).toEqual({
      completed: 1,
      total: 2,
    });
  });

  it("enforces strict cross-user isolation on every private endpoint", async () => {
    const { app } = setupApp();

    // User A creates consent, profile, exam, date, and syllabus item
    await auth(request(app).post("/api/v1/me/consents"), tokenA).send({
      version: DPDP_CONSENT_VERSION,
      accepted: true,
    });
    await auth(request(app).patch("/api/v1/me/profile"), tokenA).send({
      degree: "B.Tech",
    });

    const examRes = await auth(request(app).post("/api/v1/me/exams"), tokenA).send(
      { name: "GATE CS" },
    );
    const examId = TrackedExamResponseSchema.parse(examRes.body).exam.id;

    const dateRes = await auth(
      request(app).post(`/api/v1/me/exams/${examId}/dates`),
      tokenA,
    ).send({
      label: "Apply By",
      dateType: "application_end",
      dateValue: "2027-02-01",
      status: "expected",
    });
    const dateId = TrackedExamDateResponseSchema.parse(dateRes.body).date.id;

    const itemRes = await auth(
      request(app).post(`/api/v1/me/exams/${examId}/syllabus`),
      tokenA,
    ).send({ title: "Algorithms" });
    const itemId = SyllabusMutationResponseSchema.parse(itemRes.body).item.id;

    // User B cannot see User A's profile, exams, or export
    const bProfile = await auth(
      request(app).get("/api/v1/me/profile"),
      tokenB,
    );
    expect(bProfile.status).toBe(200);
    expect(ProfileResponseSchema.parse(bProfile.body).profile).toBeNull();

    const bList = await auth(request(app).get("/api/v1/me/exams"), tokenB);
    expect(bList.status).toBe(200);
    expect(TrackedExamListResponseSchema.parse(bList.body).items).toHaveLength(
      0,
    );

    const bExport = await auth(request(app).get("/api/v1/me/export"), tokenB);
    expect(bExport.status).toBe(200);
    const parsedExport = DataExportSchema.parse(bExport.body);
    expect(parsedExport.profile).toBeNull();
    expect(parsedExport.trackedExams).toHaveLength(0);

    // User B gets 404 on every direct reference to User A's exam/date/syllabus IDs
    const forbiddenReadsAndWrites = await Promise.all([
      auth(request(app).get(`/api/v1/me/exams/${examId}`), tokenB),
      auth(request(app).patch(`/api/v1/me/exams/${examId}`), tokenB).send({
        name: "Hacked",
      }),
      auth(request(app).delete(`/api/v1/me/exams/${examId}`), tokenB),
      auth(request(app).post(`/api/v1/me/exams/${examId}/dates`), tokenB).send({
        label: "Hack",
        dateType: "custom",
        status: "expected",
      }),
      auth(
        request(app).patch(`/api/v1/me/exams/${examId}/dates/${dateId}`),
        tokenB,
      ).send({ label: "Hack" }),
      auth(
        request(app).delete(`/api/v1/me/exams/${examId}/dates/${dateId}`),
        tokenB,
      ),
      auth(
        request(app).post(`/api/v1/me/exams/${examId}/syllabus`),
        tokenB,
      ).send({ title: "Hack" }),
      auth(
        request(app).patch(`/api/v1/me/exams/${examId}/syllabus/${itemId}`),
        tokenB,
      ).send({ isCompleted: true }),
      auth(
        request(app).delete(`/api/v1/me/exams/${examId}/syllabus/${itemId}`),
        tokenB,
      ),
    ]);

    for (const res of forbiddenReadsAndWrites) {
      expect(res.status).toBe(404);
    }
  });

  it("exports user data and deletes account upon explicit confirmation", async () => {
    const { app } = setupApp();

    await auth(request(app).post("/api/v1/me/consents")).send({
      version: DPDP_CONSENT_VERSION,
      accepted: true,
    });
    await auth(request(app).post("/api/v1/me/exams")).send({
      name: "NIELIT Scientist B",
    });

    const exportRes = await auth(request(app).get("/api/v1/me/export"));
    expect(exportRes.status).toBe(200);
    const exported = DataExportSchema.parse(exportRes.body);
    expect(exported.user.id).toBe(userA);
    expect(exported.consents).toHaveLength(1);
    expect(exported.trackedExams).toHaveLength(1);

    const badDelete = await auth(request(app).delete("/api/v1/me")).send({
      confirmation: "NO",
    });
    expect(badDelete.status).toBe(400);

    const goodDelete = await auth(request(app).delete("/api/v1/me")).send({
      confirmation: "DELETE",
    });
    expect(goodDelete.status).toBe(204);
  });
});
