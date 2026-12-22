import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import type { VerifiedToken } from "../auth/token-verifier.js";
import { RecommendationsResponseSchema } from "../lib/recommendations.service.js";
import { clearExtractionCaches } from "../lib/fetch-and-extract.js";
import { createExtractionsRouter } from "../routes/extractions.routes.js";
import { createRecommendationsRouter } from "../routes/recommendations.routes.js";
import {
  createFakeAccounts,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";
import {
  createFakeExtractionPrisma,
  requestUrl,
  seedFakeSourceDocument,
  type FakeExtractionState,
  type FakeSourceDocumentRow,
} from "./helpers/fake-extractions.js";

const MANAGED_ENV_KEYS = [
  "EXTRACTION_SCHEDULER_ENABLED",
  "GEMINI_API_KEY",
  "ALLOWED_HOSTS",
  "EXTRACTION_HOST_ALLOWLIST",
  "EXTRACTION_MODEL",
  "EXTRACTION_PROMPT_VERSION",
  "EXTRACTION_MAX_RETRIES",
  "EXTRACTION_RETRY_MIN_DELAY_MS",
  "EXTRACTION_RETRY_MAX_DELAY_MS",
  "EXTRACTION_FETCH_TIMEOUT_MS",
  "EXTRACTION_FETCH_TIMEOUT",
  "EXTRACTION_CACHE_TTL_DAYS",
  "EXTRACTION_RATE_LIMIT_PER_MINUTE",
  "EXTRACTION_DAILY_COST_CAP_CENTS",
  "EXTRACTION_MAX_PROMPT_CHARS",
  "COST_PER_EXTRACTION_CENTS",
] as const;

let savedEnv: Record<string, string | undefined>;

const adminId = randomUUID();
const userId = randomUUID();
const adminToken = "admin-token";
const userToken = "user-token";
const anonymousToken = "anonymous-token";
const unconfirmedToken = "unconfirmed-token";

const tokens: Record<string, VerifiedToken> = {
  [adminToken]: {
    userId: adminId,
    emailVerified: true,
    isAnonymous: false,
    isAdmin: true,
  },
  [userToken]: {
    userId,
    emailVerified: true,
    isAnonymous: false,
  },
  [anonymousToken]: {
    userId: randomUUID(),
    emailVerified: false,
    isAnonymous: true,
  },
  [unconfirmedToken]: {
    userId: randomUUID(),
    emailVerified: false,
    isAnonymous: false,
  },
};

beforeEach(() => {
  savedEnv = {};
  for (const key of MANAGED_ENV_KEYS) {
    savedEnv[key] = process.env[key];
  }
  process.env.EXTRACTION_SCHEDULER_ENABLED = "true";
  process.env.GEMINI_API_KEY = "test-gemini-key";
  process.env.ALLOWED_HOSTS = "203.0.113.10";
  delete process.env.EXTRACTION_HOST_ALLOWLIST;
  delete process.env.EXTRACTION_MODEL;
  delete process.env.EXTRACTION_PROMPT_VERSION;
  process.env.EXTRACTION_MAX_RETRIES = "3";
  process.env.EXTRACTION_RETRY_MIN_DELAY_MS = "30000";
  process.env.EXTRACTION_RETRY_MAX_DELAY_MS = "86400000";
  process.env.EXTRACTION_FETCH_TIMEOUT_MS = "30000";
  delete process.env.EXTRACTION_FETCH_TIMEOUT;
  process.env.EXTRACTION_CACHE_TTL_DAYS = "7";
  process.env.EXTRACTION_RATE_LIMIT_PER_MINUTE = "60000";
  process.env.EXTRACTION_DAILY_COST_CAP_CENTS = "500";
  process.env.EXTRACTION_MAX_PROMPT_CHARS = "32000";
  delete process.env.COST_PER_EXTRACTION_CENTS;
  clearExtractionCaches();
});

afterEach(() => {
  for (const key of MANAGED_ENV_KEYS) {
    const original = savedEnv[key];
    if (original === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = original;
    }
  }
  clearExtractionCaches();
  vi.unstubAllGlobals();
});

function authenticated(
  testRequest: request.Test,
  token: string = adminToken,
): request.Test {
  return testRequest.set("Authorization", `Bearer ${token}`);
}

function responseData<T>(response: request.Response): T {
  return (response.body as { data: T }).data;
}

function apiError(response: request.Response): {
  code: string;
  message: string;
} {
  return (response.body as { error: { code: string; message: string } }).error;
}

function createTestApp() {
  const { prisma, state } = createFakeExtractionPrisma();
  const accounts = createFakeAccounts();
  const auth = createFakeVerifier(tokens);
  const app = createApp({
    health: createStubHealth(),
    auth,
    accounts: accounts.repository,
    extractions: createExtractionsRouter({ auth, prisma }),
    recommendations: createRecommendationsRouter({ auth, prisma }),
    config: {
      corsOrigins: ["http://localhost:3000"],
      trustProxy: false,
    },
  });
  return { app, state, prisma };
}

function seedNotification(state: FakeExtractionState): string {
  const notificationId = randomUUID();
  state.notifications.set(notificationId, {
    id: notificationId,
    currentRevisionNumber: 1,
  });
  return notificationId;
}

function storedExtractionResult() {
  return {
    dates: [
      {
        label: "Application deadline",
        dateType: "application_end",
        dateValue: "2027-03-15",
        status: "announced",
        quote: "Application deadline is 15 March 2027",
        quotePage: 1,
        quoteLine: 2,
      },
      {
        label: "Exam date",
        dateType: "exam_date",
        dateValue: "2027-04-20",
        status: "confirmed",
        quote: "Exam will be held on 20 April 2027",
        quotePage: 2,
        quoteLine: 4,
      },
    ],
    model: "gemini-3.5-flash-lite",
    promptVersion: "extraction-v1",
    sourceUrl: "https://203.0.113.10/notification",
  };
}

function seedExtractedDocument(
  state: FakeExtractionState,
  overrides: Partial<FakeSourceDocumentRow> = {},
): FakeSourceDocumentRow {
  const notificationId = overrides.notificationId ?? seedNotification(state);
  return seedFakeSourceDocument(state, {
    notificationId,
    sourceUrl: "https://203.0.113.10/notification",
    extractionStatus: "extracted",
    extractionHash: "a".repeat(64),
    extractionEtag: '"etag-v1"',
    extractionModel: "gemini-3.5-flash-lite",
    extractionVersion: "extraction-v1",
    extractionCostCents: 1,
    extractionEvidenceSnippet:
      "Application deadline is 15 March 2027 Exam will be held on 20 April 2027",
    extractionEvidencePage: 1,
    extractionResult: storedExtractionResult(),
    ...overrides,
  });
}

describe("extraction route gating and admin review endpoints", () => {
  it("requires authentication and admin privileges for admin extraction routes", async () => {
    const { app, state } = createTestApp();
    const document = seedExtractedDocument(state);

    expect(
      (await request(app).get("/api/v1/admin/extractions")).status,
    ).toBe(401);
    expect(
      (
        await authenticated(
          request(app).get("/api/v1/admin/extractions"),
          userToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await authenticated(
          request(app).post("/api/v1/admin/extractions/start").send({
            documentId: document.id,
          }),
          userToken,
        )
      ).status,
    ).toBe(403);
  });

  it("keeps review/read/PATCH endpoints usable while the feature flag is off", async () => {
    process.env.EXTRACTION_SCHEDULER_ENABLED = "false";
    const { app, state } = createTestApp();
    const document = seedExtractedDocument(state);
    const pendingDocument = seedFakeSourceDocument(state, {
      notificationId: document.notificationId,
      extractionStatus: "pending",
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const listResponse = await authenticated(
      request(app).get("/api/v1/admin/extractions?status=extracted"),
    );
    expect(listResponse.status).toBe(200);
    const listData = responseData<{
      total: number;
      page: number;
      limit: number;
      items: Array<{
        id: string;
        extractionStatus: string;
        extractionModel: string;
      }>;
    }>(listResponse);
    expect(listResponse.body).toMatchObject({
      success: true,
      data: {
        total: 1,
        page: 1,
        limit: 50,
      },
    });
    expect(listData.items).toHaveLength(1);
    expect(listData.items[0]).toMatchObject({
      id: document.id,
      extractionStatus: "extracted",
      extractionModel: "gemini-3.5-flash-lite",
    });

    const detailResponse = await authenticated(
      request(app).get(`/api/v1/admin/extractions/${document.id}`),
    );
    expect(detailResponse.status).toBe(200);
    expect(responseData<{ id: string }>(detailResponse).id).toBe(document.id);

    const missingResponse = await authenticated(
      request(app).get(`/api/v1/admin/extractions/${randomUUID()}`),
    );
    expect(missingResponse.status).toBe(404);

    const docsResponse = await authenticated(
      request(app).get(
        `/api/v1/notifications/${document.notificationId}/sourceDocuments`,
      ),
    );
    expect(docsResponse.status).toBe(200);
    const docsData = responseData<Array<{ id: string }>>(docsResponse);
    expect(docsData).toHaveLength(2);
    expect(docsData.map((item) => item.id)).toEqual(
      expect.arrayContaining([document.id, pendingDocument.id]),
    );

    expect(
      (
        await request(
          app,
        ).get(
          `/api/v1/notifications/${document.notificationId}/sourceDocuments`,
        )
      ).status,
    ).toBe(401);

    const invalidPatch = await authenticated(
      request(app)
        .patch(`/api/v1/sourceDocuments/${document.id}`)
        .send({ extractionEtag: "x".repeat(129) }),
    );
    expect(invalidPatch.status).toBe(400);

    const emptyPatch = await authenticated(
      request(app)
        .patch(`/api/v1/sourceDocuments/${document.id}`)
        .send({}),
    );
    expect(emptyPatch.status).toBe(400);

    const patchResponse = await authenticated(
      request(app)
        .patch(`/api/v1/sourceDocuments/${document.id}`)
        .send({ extractionEtag: '"etag-v2"', extractionCostCents: 2 }),
    );
    expect(patchResponse.status).toBe(200);
    expect(
      responseData<{
        id: string;
        extractionEtag: string;
        extractionCostCents: number;
      }>(patchResponse),
    ).toMatchObject({
      id: document.id,
      extractionEtag: '"etag-v2"',
      extractionCostCents: 2,
    });
    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionEtag: '"etag-v2"',
      extractionCostCents: 2,
    });

    const startResponse = await authenticated(
      request(app)
        .post("/api/v1/admin/extractions/start")
        .send({ documentId: document.id }),
    );
    expect(startResponse.status).toBe(403);
    expect(apiError(startResponse).code).toBe("FORBIDDEN");
    expect(apiError(startResponse).message).toContain("Scheduler disabled");

    const schedulerResponse = await authenticated(
      request(app).post("/api/v1/admin/extraction/scheduler").send({}),
    );
    expect(schedulerResponse.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("approves extracted dates, promotes official records, and writes audit logs even when the flag is off", async () => {
    process.env.EXTRACTION_SCHEDULER_ENABLED = "false";
    const { app, state } = createTestApp();
    const document = seedExtractedDocument(state);

    const response = await authenticated(
      request(app)
        .post(`/api/v1/admin/extractions/${document.id}/approve`)
        .send({ comments: "Checked official PDF" }),
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        message: "Extraction approved successfully",
        promotedDates: 2,
        comments: "Checked official PDF",
      },
    });

    expect(state.recruitmentDates).toHaveLength(2);
    const appEnd = state.recruitmentDates.find(
      (row) => row.dateType === "application_end",
    );
    expect(appEnd).toMatchObject({
      notificationId: document.notificationId,
      revisionNumber: 1,
      label: "Application deadline",
      dateValue: new Date("2027-03-15T00:00:00.000Z"),
      status: "announced",
      source: document.sourceUrl,
      sourceDocumentId: document.id,
      evidencePage: 1,
      evidenceQuote: "Application deadline is 15 March 2027",
      verifiedById: adminId,
    });
    expect(appEnd?.verifiedAt).toBeInstanceOf(Date);

    const approvedDocument = state.sourceDocuments.get(document.id);
    expect(approvedDocument).toMatchObject({
      extractionStatus: "approved",
      extractionApprovedBy: adminId,
    });
    expect(approvedDocument?.extractionApprovedAt).toBeInstanceOf(Date);
    expect(state.users.has(adminId)).toBe(true);
    expect(state.extractionLogs.at(-1)).toMatchObject({
      documentId: document.id,
      status: "approved",
      previousStatus: "extracted",
      changeById: adminId,
      model: "gemini-3.5-flash-lite",
      promptVersion: "extraction-v1",
      quoteSnippet: "Application deadline is 15 March 2027",
      evidencePage: 1,
      notes: "Checked official PDF",
    });
    expect(state.auditLogs.at(-1)).toMatchObject({
      actorId: adminId,
      entityType: "source_document",
      entityId: document.id,
      action: "approve",
    });
  });

  it("rejects approval for pending or malformed extraction results", async () => {
    const { app, state } = createTestApp();
    const pendingDocument = seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      extractionStatus: "pending",
    });
    const malformed = seedExtractedDocument(state);
    malformed.extractionResult = {
      dates: [
        {
          label: "Bad date",
          dateType: "application_end",
          dateValue: "2027-02-30",
          status: "confirmed",
          quote: "Bad date",
          quotePage: 1,
          quoteLine: 1,
        },
      ],
    };

    const pendingResponse = await authenticated(
      request(app).post(
        `/api/v1/admin/extractions/${pendingDocument.id}/approve`,
      ),
    );
    expect(pendingResponse.status).toBe(400);

    const malformedResponse = await authenticated(
      request(app).post(`/api/v1/admin/extractions/${malformed.id}/approve`),
    );
    expect(malformedResponse.status).toBe(400);
    expect(state.recruitmentDates).toHaveLength(0);
  });

  it("rejects an extraction, clears cached data, logs, and blocks later approval", async () => {
    const { app, state } = createTestApp();
    const document = seedExtractedDocument(state);

    const response = await authenticated(
      request(app)
        .post(`/api/v1/admin/extractions/${document.id}/reject`)
        .send({ comments: "Wrong notice version" }),
    );

    expect(response.status).toBe(200);
    expect(
      responseData<{ message: string; comments: string }>(response),
    ).toMatchObject({
      message: "Extraction rejected successfully",
      comments: "Wrong notice version",
    });
    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionStatus: "rejected",
      extractionApprovedBy: null,
      extractionApprovedAt: null,
      extractionHash: null,
      extractionEtag: null,
      extractionResult: null,
      extractionEvidenceSnippet: null,
      extractionEvidencePage: null,
    });
    expect(state.extractionLogs.at(-1)).toMatchObject({
      documentId: document.id,
      status: "rejected",
      previousStatus: "extracted",
      changeById: adminId,
      notes: "Wrong notice version",
    });
    expect(state.auditLogs.at(-1)).toMatchObject({
      actorId: adminId,
      action: "reject",
      entityId: document.id,
    });

    const approveAfterReject = await authenticated(
      request(app).post(`/api/v1/admin/extractions/${document.id}/approve`),
    );
    expect(approveAfterReject.status).toBe(400);
  });

  it("does not allow rejecting an already approved extraction", async () => {
    const { app, state } = createTestApp();
    const document = seedExtractedDocument(state, {
      extractionStatus: "approved",
      extractionApprovedBy: adminId,
      extractionApprovedAt: new Date(),
    });

    const response = await authenticated(
      request(app).post(`/api/v1/admin/extractions/${document.id}/reject`),
    );
    expect(response.status).toBe(400);
    expect(apiError(response).message).toContain(
      "Approved extractions cannot be rejected",
    );
  });
});

describe("AI-spending extraction routes", () => {
  it("runs manual extraction through the full fetcher/Gemini pipeline", async () => {
    const { app, state } = createTestApp();
    const notificationId = seedNotification(state);
    const document = seedFakeSourceDocument(state, {
      notificationId,
      sourceUrl: "https://203.0.113.10/notification",
      extractionStatus: "pending",
    });
    const requests: Array<{ url: string; apiKeyHeader: string | null }> = [];
    const fetchMock = vi.fn(
      (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const url = requestUrl(input);
        requests.push({
          url,
          apiKeyHeader: new Headers(init?.headers).get("x-goog-api-key"),
        });
        if (url.endsWith("/robots.txt")) {
          return Promise.resolve(
            new Response("User-agent: *\nAllow: /\n", { status: 200 }),
          );
        }
        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          text: JSON.stringify({
                            dates: [
                              {
                                label: "Application deadline",
                                dateType: "application_end",
                                dateValue: "2027-03-15",
                                status: "announced",
                                quote:
                                  "Application deadline is 15 March 2027",
                              },
                            ],
                          }),
                        },
                      ],
                    },
                  },
                ],
                usageMetadata: { promptTokenCount: 10, totalTokenCount: 20 },
              }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            "Recruitment notice. Application deadline is 15 March 2027. Apply online.",
            {
              status: 200,
              headers: { "Content-Type": "text/html", ETag: '"etag-v1"' },
            },
          ),
        );
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await authenticated(
      request(app)
        .post("/api/v1/admin/extractions/start")
        .send({ documentId: document.id }),
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        documentId: document.id,
        status: "extracted",
        documentStatus: "extracted",
        code: null,
        cached: false,
        extractionModel: "gemini-3.5-flash-lite",
        extractionVersion: "extraction-v1",
        extractionCostCents: 1,
        extractionRetries: 0,
        quote: "Application deadline is 15 March 2027",
        quotePage: 1,
      },
    });
    const extractedData = responseData<{
      extractionHash: string;
      dates: unknown[];
    }>(response);
    expect(extractedData.extractionHash).toMatch(/^[a-f0-9]{64}$/);
    expect(extractedData.dates).toHaveLength(1);

    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionStatus: "extracted",
      extractionEtag: '"etag-v1"',
      extractionModel: "gemini-3.5-flash-lite",
      extractionVersion: "extraction-v1",
    });
    expect(state.extractionLogs).toHaveLength(1);
    expect(state.extractionLogs[0]?.changeById).toBe(adminId);
    expect(state.auditLogs.at(-1)).toMatchObject({
      actorId: adminId,
      action: "extract",
      entityType: "source_document",
      entityId: document.id,
    });
    const geminiRequest = requests.find((entry) =>
      entry.url.includes("generativelanguage.googleapis.com"),
    );
    expect(geminiRequest?.url).toContain(
      "/models/gemini-3.5-flash-lite:generateContent",
    );
    expect(geminiRequest?.url).not.toContain("test-gemini-key");
    expect(geminiRequest?.apiKeyHeader).toBe("test-gemini-key");
  });

  it("returns 503 for manual start when GEMINI_API_KEY is missing", async () => {
    process.env.GEMINI_API_KEY = "";
    const { app, state } = createTestApp();
    const document = seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      sourceUrl: "https://203.0.113.10/notification",
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await authenticated(
      request(app)
        .post("/api/v1/admin/extractions/start")
        .send({ documentId: document.id }),
    );

    expect(response.status).toBe(503);
    expect(apiError(response)).toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "GEMINI_API_KEY is not configured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.auditLogs.at(-1)).toMatchObject({
      action: "extract",
      actorId: adminId,
      entityId: document.id,
    });
  });

  it("returns 429 daily_cap_exceeded when the daily spend guard trips", async () => {
    process.env.EXTRACTION_DAILY_COST_CAP_CENTS = "1";
    const { app, state } = createTestApp();
    const document = seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      sourceUrl: "https://203.0.113.10/notification",
    });
    state.extractionLogs.push({
      id: randomUUID(),
      documentId: randomUUID(),
      status: "extracted",
      previousStatus: "pending",
      changeById: null,
      changeAt: new Date(),
      costCents: 1,
      model: "gemini-3.5-flash-lite",
      promptVersion: "extraction-v1",
      quoteSnippet: null,
      evidencePage: null,
      evidenceSnippet: null,
      notes: "seed",
    });
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(
          new Response("User-agent: *\nAllow: /\n", { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response("Application deadline is 15 March 2027", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await authenticated(
      request(app)
        .post("/api/v1/admin/extractions/start")
        .send({ documentId: document.id }),
    );

    expect(response.status).toBe(429);
    expect(apiError(response).code).toBe("RATE_LIMITED");
    expect(apiError(response).message).toContain("daily_cap_exceeded");
    expect(apiError(response).message).toContain(
      "Daily extraction cost cap",
    );
    const calls = fetchMock.mock.calls.map(([input]) => requestUrl(input));
    expect(calls.some((url) => url.includes("generativelanguage"))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("runs the scheduler endpoint for due documents and validates the body", async () => {
    const { app, state } = createTestApp();
    const document = seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      sourceUrl: "https://203.0.113.10/notice",
    });
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(
          new Response("User-agent: *\nAllow: /\n", { status: 200 }),
        );
      }
      return Promise.resolve(new Response("server error", { status: 500 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const invalid = await authenticated(
      request(app).post("/api/v1/admin/extraction/scheduler").send({ limit: 0 }),
    );
    expect(invalid.status).toBe(400);

    const response = await authenticated(
      request(app).post("/api/v1/admin/extraction/scheduler").send({ limit: 5 }),
    );
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        processed: 1,
        extracted: 0,
        failed: 1,
        skipped: 0,
        capReached: false,
      },
    });
    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionStatus: "pending",
      extractionRetries: 1,
    });
    expect(state.extractionLogs).toHaveLength(1);
  });
});

describe("recommendations route", () => {
  it("requires a confirmed permanent account", async () => {
    const { app } = createTestApp();

    expect(
      (await request(app).get("/api/v1/recommendations")).status,
    ).toBe(401);
    const anonymous = await authenticated(
      request(app).get("/api/v1/recommendations"),
      anonymousToken,
    );
    expect(anonymous.status).toBe(403);
    expect(apiError(anonymous).message).toBe(
      "A permanent account is required",
    );
    const unconfirmed = await authenticated(
      request(app).get("/api/v1/recommendations"),
      unconfirmedToken,
    );
    expect(unconfirmed.status).toBe(403);
    expect(apiError(unconfirmed).message).toBe(
      "Email confirmation required",
    );
  });

  it("returns schema-valid recommendations derived from extracted/approved documents only", async () => {
    const { app, state } = createTestApp();
    const approvedDocument = seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      title: "ISRO ICRB 2027 Notification",
      extractionStatus: "approved",
      extractionEvidenceSnippet:
        "Requires Python and SQL knowledge. Application deadline is 15 March 2027.",
      extractionEvidencePage: 2,
      extractionResult: {
        dates: [
          {
            dateValue: "2027-03-15",
            dateType: "application_end",
            status: "announced",
            quote: "Application deadline is 15 March 2027",
            quoteLine: 3,
          },
        ],
      },
    });
    const extractedDocument = seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      title: "SSC CGL 2027 Notice",
      extractionStatus: "extracted",
      extractionEvidenceSnippet:
        "General studies and quantitative aptitude syllabus.",
      extractionEvidencePage: 1,
      extractionResult: {
        dates: [
          {
            dateValue: "2027-05-01",
            dateType: "exam_date",
            status: "expected",
            quote: "Exam likely on 1 May 2027",
            quoteLine: 5,
          },
        ],
      },
    });
    seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      title: "Pending document",
      extractionStatus: "pending",
    });
    seedFakeSourceDocument(state, {
      notificationId: seedNotification(state),
      title: "Rejected document",
      extractionStatus: "rejected",
    });

    const response = await authenticated(
      request(app).get("/api/v1/recommendations"),
      userToken,
    );

    expect(response.status).toBe(200);
    const parsed = RecommendationsResponseSchema.parse(response.body);
    expect(parsed.success).toBe(true);
    expect(parsed.recommendations.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          documentId: approvedDocument.id,
          title: "ISRO ICRB 2027 Notification",
          priority: 5,
        }),
        expect.objectContaining({
          documentId: extractedDocument.id,
          title: "SSC CGL 2027 Notice",
          priority: 3,
        }),
      ]),
    );
    expect(parsed.recommendations.sources).toHaveLength(2);
    expect(
      parsed.recommendations.skillGaps.map((gap) => gap.skill),
    ).toEqual(expect.arrayContaining(["python", "dbms"]));
    expect(parsed.recommendations.examPrep).toHaveLength(2);
    expect(parsed.generatedAt).toEqual(expect.any(String));
  });
});
