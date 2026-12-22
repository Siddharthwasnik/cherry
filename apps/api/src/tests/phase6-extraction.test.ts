import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearExtractionCaches,
  computeRetryDelayMs,
  createExtractionScheduler,
  defaultCostPerExtractionCents,
  estimateCostCents,
  extractDocument,
  fetchDocumentContent,
  getCostPerExtractionCents,
  isBlockedHost,
  isHostAllowed,
  isPathAllowedByRobots,
  isSchedulerEnabled,
  parseRobotsTxt,
  processDueExtractions,
  readStoredExtractionDates,
  resolveExtractionConfig,
  startOfUtcDay,
} from "../lib/fetch-and-extract.js";
import {
  createFakeExtractionPrisma,
  requestUrl,
  seedFakeSourceDocument,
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

beforeEach(() => {
  savedEnv = {};
  for (const key of MANAGED_ENV_KEYS) {
    savedEnv[key] = process.env[key];
  }
  process.env.EXTRACTION_SCHEDULER_ENABLED = "true";
  process.env.GEMINI_API_KEY = "test-gemini-key";
  process.env.ALLOWED_HOSTS =
    "203.0.113.10,example.gov.in,cdn.example.gov.in,internal.example.gov.in";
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
  vi.useRealTimers();
});

function robotsResponse(body = "User-agent: *\nAllow: /\n"): Response {
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
}

function geminiSuccessResponse(input: {
  quote: string;
  dateValue?: string;
  status?: string;
  label?: string;
}): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  dates: [
                    {
                      label: input.label ?? "Application deadline",
                      dateType: "application_end",
                      dateValue: input.dateValue ?? "2027-03-15",
                      status: input.status ?? "announced",
                      quote: input.quote,
                    },
                  ],
                }),
              },
            ],
          },
        },
      ],
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 30,
        thoughtsTokenCount: 0,
        totalTokenCount: 130,
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

const NOTIFICATION_URL = "https://203.0.113.10/notification";
const NOTIFICATION_CONTENT =
  "Recruitment notice. Application deadline is 15 March 2027. Apply online at the portal.";
const VALID_QUOTE = "Application deadline is 15 March 2027";

describe("extraction configuration", () => {
  it("pins the default Gemini model, prompt version, and cost map", () => {
    expect(resolveExtractionConfig().model).toBe("gemini-3.5-flash-lite");
    expect(resolveExtractionConfig().promptVersion).toBe("extraction-v1");
    expect(defaultCostPerExtractionCents()).toEqual({
      "gemini-3.5-flash-lite": 1,
      "gemini-3.8-flash": 2,
      default: 1,
    });
    expect(estimateCostCents("gemini-3.8-flash")).toBe(2);
    expect(estimateCostCents("unknown-model")).toBe(1);
  });

  it("reads custom cost maps and falls back on invalid JSON", () => {
    process.env.COST_PER_EXTRACTION_CENTS = JSON.stringify({
      "gemini-3.5-flash-lite": 3,
      default: 2,
    });
    expect(getCostPerExtractionCents()["gemini-3.5-flash-lite"]).toBe(3);
    expect(estimateCostCents("gemini-3.8-flash")).toBe(2);

    process.env.COST_PER_EXTRACTION_CENTS = "{bad json";
    expect(getCostPerExtractionCents()).toEqual(defaultCostPerExtractionCents());
  });

  it("treats the scheduler flag as opt-in and only true when explicitly set", () => {
    process.env.EXTRACTION_SCHEDULER_ENABLED = "false";
    expect(isSchedulerEnabled()).toBe(false);
    process.env.EXTRACTION_SCHEDULER_ENABLED = "TRUE";
    expect(isSchedulerEnabled()).toBe(false);
    process.env.EXTRACTION_SCHEDULER_ENABLED = "true";
    expect(isSchedulerEnabled()).toBe(true);
  });

  it("computes capped exponential retry delays and honors Retry-After", () => {
    const config = resolveExtractionConfig();
    expect(computeRetryDelayMs(1, config)).toBe(30_000);
    expect(computeRetryDelayMs(2, config)).toBe(60_000);
    expect(computeRetryDelayMs(3, config)).toBe(120_000);
    expect(computeRetryDelayMs(1, config, 120_000)).toBe(120_000);
    expect(computeRetryDelayMs(1, config, 999_999_999)).toBe(86_400_000);
    expect(
      computeRetryDelayMs(20, {
        retryMinDelayMs: 30_000,
        retryMaxDelayMs: 86_400_000,
      }),
    ).toBe(86_400_000);
  });

  it("starts the UTC day boundary at midnight", () => {
    expect(
      startOfUtcDay(new Date("2026-12-22T18:45:12.123Z")).toISOString(),
    ).toBe("2026-12-22T00:00:00.000Z");
  });
});

describe("SSRF and allowlist protection", () => {
  it("blocks localhost, private, link-local, and metadata addresses", () => {
    expect(isBlockedHost("localhost")).toBe(true);
    expect(isBlockedHost("api.localhost")).toBe(true);
    expect(isBlockedHost("printer.local")).toBe(true);
    expect(isBlockedHost("127.0.0.1")).toBe(true);
    expect(isBlockedHost("10.0.0.4")).toBe(true);
    expect(isBlockedHost("172.16.5.4")).toBe(true);
    expect(isBlockedHost("192.168.1.5")).toBe(true);
    expect(isBlockedHost("169.254.169.254")).toBe(true);
    expect(isBlockedHost("100.64.1.5")).toBe(true);
    expect(isBlockedHost("0.0.0.0")).toBe(true);
    expect(isBlockedHost("::1")).toBe(true);
    expect(isBlockedHost("[::1]")).toBe(true);
    expect(isBlockedHost("fc00::1")).toBe(true);
    expect(isBlockedHost("fe80::1")).toBe(true);
    expect(isBlockedHost("::ffff:127.0.0.1")).toBe(true);
    expect(isBlockedHost("203.0.113.10")).toBe(false);
  });

  it("requires an explicit allowlist and never allows blocked hosts even if listed", () => {
    const config = resolveExtractionConfig();
    expect(isHostAllowed("example.gov.in", config)).toBe(true);
    expect(isHostAllowed("other.gov.in", config)).toBe(false);

    const localConfig = {
      ...config,
      allowedHosts: new Set(["localhost", "127.0.0.1", "example.gov.in"]),
    };
    expect(isHostAllowed("localhost", localConfig)).toBe(false);
    expect(isHostAllowed("127.0.0.1", localConfig)).toBe(false);

    process.env.ALLOWED_HOSTS = "";
    expect(isHostAllowed("example.gov.in", resolveExtractionConfig())).toBe(
      false,
    );
  });

  it("rejects unsupported schemes, credentials, and non-allowlisted hosts before fetching", async () => {
    const config = resolveExtractionConfig();
    const fetchMock = vi.fn();

    await expect(
      fetchDocumentContent("file:///etc/passwd", {
        config,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });

    await expect(
      fetchDocumentContent("https://user:pass@203.0.113.10/notification", {
        config,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });

    await expect(
      fetchDocumentContent("https://evil.example/notification", {
        config,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });

    await expect(
      fetchDocumentContent("http://127.0.0.1/notification", {
        config,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks hostnames that resolve to private or loopback addresses", async () => {
    const fetchMock = vi.fn();
    const lookupImpl = vi.fn(() =>
      Promise.resolve([
        { address: "203.0.113.44", family: 4 },
        { address: "10.0.0.12", family: 4 },
      ]),
    );

    await expect(
      fetchDocumentContent("https://internal.example.gov/notification", {
        config: {
          ...resolveExtractionConfig(),
          allowedHosts: new Set(["internal.example.gov"]),
        },
        fetchImpl: fetchMock,
        lookupImpl,
      }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });

    expect(lookupImpl).toHaveBeenCalledWith("internal.example.gov", {
      all: true,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("re-validates each manual redirect hop and blocks allowlist escapes", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      requestedUrls.push(url);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { Location: "https://169.254.169.254/latest/meta-data" },
        }),
      );
    });

    await expect(
      fetchDocumentContent(NOTIFICATION_URL, {
        config: resolveExtractionConfig(),
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });

    expect(requestedUrls).toEqual([
      "https://203.0.113.10/robots.txt",
      NOTIFICATION_URL,
    ]);
  });

  it("follows redirects between allowlisted hosts after re-validation", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      requestedUrls.push(url);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      if (url === NOTIFICATION_URL) {
        return Promise.resolve(
          new Response(null, {
            status: 301,
            headers: { Location: "https://cdn.example.gov.in/final" },
          }),
        );
      }
      return Promise.resolve(
        new Response("<html>final notice</html>", {
          status: 200,
          headers: { "Content-Type": "text/html", ETag: '"final-etag"' },
        }),
      );
    });

    const lookupImpl = vi.fn(() =>
      Promise.resolve([{ address: "203.0.113.20", family: 4 }]),
    );
    const result = await fetchDocumentContent(NOTIFICATION_URL, {
      config: resolveExtractionConfig(),
      fetchImpl: fetchMock,
      lookupImpl,
    });

    expect(result).toMatchObject({
      notModified: false,
      content: "<html>final notice</html>",
      etag: '"final-etag"',
      finalUrl: "https://cdn.example.gov.in/final",
    });
    expect(lookupImpl).toHaveBeenCalledWith("cdn.example.gov.in", {
      all: true,
    });
    expect(requestedUrls).toContain("https://cdn.example.gov.in/final");
  });

  it("stops after too many redirects", async () => {
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { Location: "https://203.0.113.10/loop" },
        }),
      );
    });

    await expect(
      fetchDocumentContent(NOTIFICATION_URL, {
        config: resolveExtractionConfig(),
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({ code: "HTTP_ERROR", retryable: false });
  });
});

describe("robots.txt and fetcher behavior", () => {
  it("parses groups, wildcards, crawl delays, and allow overrides", () => {
    const rules = parseRobotsTxt(
      [
        "User-agent: OtherBot",
        "Disallow: /",
        "",
        "User-agent: *",
        "Disallow: /",
        "Allow: /notifications",
        "Disallow: /private",
        "Crawl-delay: 2",
        "Allow: /private/public$",
      ].join("\n"),
    );

    expect(rules.crawlDelaySeconds).toBe(2);
    expect(rules.disallowAll).toBe(false);
    expect(isPathAllowedByRobots(rules, "/notifications/2027")).toBe(true);
    expect(isPathAllowedByRobots(rules, "/private/secret")).toBe(false);
    expect(isPathAllowedByRobots(rules, "/private/public")).toBe(true);
    expect(isPathAllowedByRobots(rules, "/private/public/extra")).toBe(false);
    expect(isPathAllowedByRobots(rules, "/other")).toBe(false);
  });

  it("flags a root-only wildcard disallow as disallowAll", () => {
    const rules = parseRobotsTxt("User-agent: *\nDisallow: /\n");
    expect(rules.disallowAll).toBe(true);
    expect(isPathAllowedByRobots(rules, "/anything")).toBe(false);
  });

  it("refuses paths disallowed by robots.txt without fetching the document", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      requestedUrls.push(url);
      return Promise.resolve(
        robotsResponse("User-agent: *\nDisallow: /secret\n"),
      );
    });

    await expect(
      fetchDocumentContent("https://203.0.113.10/secret/page", {
        config: resolveExtractionConfig(),
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({ code: "ROBOTS_DISALLOWED", retryable: false });

    expect(requestedUrls).toEqual(["https://203.0.113.10/robots.txt"]);
  });

  it("treats missing robots.txt as allowed but server errors as disallow-all", async () => {
    const missingRobotsFetch = vi.fn(
      (input: Parameters<typeof fetch>[0]) => {
        const url = requestUrl(input);
        if (url.endsWith("/robots.txt")) {
          return Promise.resolve(new Response("not found", { status: 404 }));
        }
        return Promise.resolve(
          new Response("notice body", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          }),
        );
      },
    );

    const allowed = await fetchDocumentContent(NOTIFICATION_URL, {
      config: resolveExtractionConfig(),
      fetchImpl: missingRobotsFetch,
    });
    expect(allowed.content).toBe("notice body");

    clearExtractionCaches();
    const errorRobotsFetch = vi.fn(
      (input: Parameters<typeof fetch>[0]) => {
        const url = requestUrl(input);
        if (url.endsWith("/robots.txt")) {
          return Promise.resolve(new Response("error", { status: 503 }));
        }
        return Promise.resolve(new Response("notice body", { status: 200 }));
      },
    );
    await expect(
      fetchDocumentContent(NOTIFICATION_URL, {
        config: resolveExtractionConfig(),
        fetchImpl: errorRobotsFetch,
      }),
    ).rejects.toMatchObject({ code: "ROBOTS_DISALLOWED" });
    expect(errorRobotsFetch).toHaveBeenCalledTimes(1);
  });

  it("caches robots.txt per origin", async () => {
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(new Response("notice", { status: 200 }));
    });

    await fetchDocumentContent(NOTIFICATION_URL, {
      config: resolveExtractionConfig(),
      fetchImpl: fetchMock,
    });
    await fetchDocumentContent(NOTIFICATION_URL, {
      config: resolveExtractionConfig(),
      fetchImpl: fetchMock,
    });

    const robotsCalls = fetchMock.mock.calls.filter(([input]) =>
      requestUrl(input).endsWith("/robots.txt"),
    );
    expect(robotsCalls).toHaveLength(1);
  });

  it("paces outbound requests per host according to the configured rate limit", async () => {
    const timestamps: number[] = [];
    const config = {
      ...resolveExtractionConfig(),
      rateLimitPerMinute: 6000, // 10ms minimum spacing
    };
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      timestamps.push(Date.now());
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(new Response("notice", { status: 200 }));
    });

    await fetchDocumentContent(NOTIFICATION_URL, {
      config,
      fetchImpl: fetchMock,
    });

    expect(timestamps).toHaveLength(2);
    expect((timestamps[1] ?? 0) - (timestamps[0] ?? 0)).toBeGreaterThanOrEqual(
      8,
    );
  });

  it("returns etag, handles 304, and reports HTTP/content errors", async () => {
    const config = resolveExtractionConfig();
    const notModifiedFetch = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response(null, {
          status: 304,
          headers: { ETag: '"v1"' },
        }),
      );
    });
    const cached = await fetchDocumentContent(NOTIFICATION_URL, {
      config,
      fetchImpl: notModifiedFetch,
      ifNoneMatch: '"v1"',
    });
    expect(cached).toEqual({
      notModified: true,
      content: "",
      etag: '"v1"',
      finalUrl: NOTIFICATION_URL,
    });

    clearExtractionCaches();
    const rateLimitedFetch = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response("slow down", {
          status: 429,
          headers: { "Retry-After": "45" },
        }),
      );
    });
    await expect(
      fetchDocumentContent(NOTIFICATION_URL, {
        config,
        fetchImpl: rateLimitedFetch,
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryable: true,
      statusCode: 429,
      retryAfterMs: 45_000,
    });

    clearExtractionCaches();
    const pdfFetch = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response("%PDF", {
          status: 200,
          headers: { "Content-Type": "application/pdf" },
        }),
      );
    });
    await expect(
      fetchDocumentContent(NOTIFICATION_URL, {
        config,
        fetchImpl: pdfFetch,
      }),
    ).rejects.toMatchObject({
      code: "UNSUPPORTED_CONTENT",
      retryable: false,
    });

    clearExtractionCaches();
    const timeoutFetch = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      throw new DOMException("timed out", "TimeoutError");
    });
    await expect(
      fetchDocumentContent(NOTIFICATION_URL, {
        config,
        fetchImpl: timeoutFetch,
      }),
    ).rejects.toMatchObject({ code: "TIMEOUT", retryable: true });
  });
});

describe("extractDocument pipeline", () => {
  const fixedNow = new Date("2026-12-22T10:00:00.000Z");

  function createSiteFetch(options: {
    content?: string;
    etag?: string | null;
    onDoc?: (init: RequestInit | undefined) => Response | null;
    docCalls?: RequestInit[];
  } = {}) {
    const content = options.content ?? NOTIFICATION_CONTENT;
    const docCalls = options.docCalls ?? [];
    return vi.fn(
      (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/robots.txt")) {
          return Promise.resolve(robotsResponse());
        }
        docCalls.push(init ?? {});
        const custom = options.onDoc?.(init);
        if (custom) {
          return Promise.resolve(custom);
        }
        return Promise.resolve(
          new Response(content, {
            status: 200,
            headers: {
              "Content-Type": "text/html",
              ...(options.etag ? { ETag: options.etag } : {}),
            },
          }),
        );
      },
    );
  }

  it("extracts, verifies quotes, stores evidence/model/version, and logs audit data", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const fetchMock = createSiteFetch({ etag: '"etag-v1"' });
    const geminiFetchMock = vi.fn(() =>
      Promise.resolve(geminiSuccessResponse({ quote: VALID_QUOTE })),
    );

    const result = await extractDocument(prisma, document.id, {
      now: fixedNow,
      actorId: randomUUID(),
      fetchImpl: fetchMock,
      geminiFetchImpl: geminiFetchMock,
    });

    expect(result).toMatchObject({
      success: true,
      documentId: document.id,
      status: "extracted",
      documentStatus: "extracted",
      cached: false,
      extractionModel: "gemini-3.5-flash-lite",
      extractionVersion: "extraction-v1",
      extractionCostCents: 1,
      extractionRetries: 0,
      result: {
        quote: VALID_QUOTE,
        quotePage: 1,
        quoteLine: 1,
      },
    });
    expect(result.extractionHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.dates?.[0]).toMatchObject({
      label: "Application deadline",
      dateType: "application_end",
      dateValue: "2027-03-15",
      status: "announced",
      quote: VALID_QUOTE,
      quotePage: 1,
    });

    const stored = state.sourceDocuments.get(document.id);
    expect(stored).toMatchObject({
      extractionStatus: "extracted",
      extractionHash: result.extractionHash,
      extractionEtag: '"etag-v1"',
      extractionModel: "gemini-3.5-flash-lite",
      extractionVersion: "extraction-v1",
      extractionCostCents: 1,
      extractionRetries: 0,
      extractionLastAttempt: fixedNow,
      extractionEvidenceSnippet: VALID_QUOTE,
      extractionEvidencePage: 1,
      extractionApprovedBy: null,
      extractionApprovedAt: null,
    });
    expect(readStoredExtractionDates(stored?.extractionResult as never)).toEqual(
      result.dates,
    );
    expect(stored?.extractionResult).toMatchObject({
      model: "gemini-3.5-flash-lite",
      promptVersion: "extraction-v1",
      sourceUrl: NOTIFICATION_URL,
    });

    expect(state.extractionLogs).toHaveLength(1);
    expect(state.extractionLogs[0]).toMatchObject({
      documentId: document.id,
      status: "extracted",
      previousStatus: "pending",
      costCents: 1,
      model: "gemini-3.5-flash-lite",
      promptVersion: "extraction-v1",
      quoteSnippet: VALID_QUOTE,
      evidencePage: 1,
      evidenceSnippet: VALID_QUOTE,
      notes: "Extracted 1 date(s)",
    });
    expect(geminiFetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses ETag/304 and content-hash caching without calling Gemini twice", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const docCalls: RequestInit[] = [];
    const fetchMock = vi.fn(
      (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/robots.txt")) {
          return Promise.resolve(robotsResponse());
        }
        docCalls.push(init ?? {});
        if (
          new Headers(init?.headers).get("if-none-match") === '"etag-v1"'
        ) {
          return Promise.resolve(
            new Response(null, {
              status: 304,
              headers: { ETag: '"etag-v1"' },
            }),
          );
        }
        return Promise.resolve(
          new Response(NOTIFICATION_CONTENT, {
            status: 200,
            headers: { "Content-Type": "text/html", ETag: '"etag-v1"' },
          }),
        );
      },
    );
    const geminiFetchMock = vi.fn(() =>
      Promise.resolve(geminiSuccessResponse({ quote: VALID_QUOTE })),
    );
    const fetchImpl = fetchMock;
    const geminiFetchImpl = geminiFetchMock;

    const first = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl,
      geminiFetchImpl,
    });
    const secondNow = new Date(fixedNow.getTime() + 60 * 60 * 1000);
    const second = await extractDocument(prisma, document.id, {
      now: secondNow,
      fetchImpl,
      geminiFetchImpl,
    });

    expect(first.cached).toBe(false);
    expect(second).toMatchObject({
      success: true,
      cached: true,
      extractionCostCents: 0,
      status: "extracted",
    });
    expect(second.dates?.[0]?.quote).toBe(VALID_QUOTE);
    expect(docCalls).toHaveLength(2);
    expect(
      new Headers(docCalls[1]?.headers).get("if-none-match"),
    ).toBe('"etag-v1"');
    expect(geminiFetchMock).toHaveBeenCalledTimes(1);
    expect(state.sourceDocuments.get(document.id)?.extractionCostCents).toBe(1);
    expect(state.sourceDocuments.get(document.id)?.extractionLastAttempt).toEqual(
      secondNow,
    );
    expect(state.extractionLogs).toHaveLength(1);
  });

  it("re-extracts when fetched content changes even within the cache window", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    let content = NOTIFICATION_CONTENT;
    let etag = '"v1"';
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response(content, {
          status: 200,
          headers: { "Content-Type": "text/html", ETag: etag },
        }),
      );
    });
    const geminiFetchMock = vi.fn(() =>
      Promise.resolve(geminiSuccessResponse({ quote: VALID_QUOTE })),
    );
    const fetchImpl = fetchMock;
    const geminiFetchImpl = geminiFetchMock;

    const first = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl,
      geminiFetchImpl,
    });

    const newContent =
      "Revised notice. Application deadline is 15 March 2027. Apply online now.";
    content = newContent;
    etag = '"v2"';
    const second = await extractDocument(prisma, document.id, {
      now: new Date(fixedNow.getTime() + 60 * 60 * 1000),
      fetchImpl,
      geminiFetchImpl,
    });

    expect(second.success).toBe(true);
    expect(second.cached).toBe(false);
    expect(second.extractionHash).not.toBe(first.extractionHash);
    expect(geminiFetchMock).toHaveBeenCalledTimes(2);
    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionEtag: '"v2"',
      extractionCostCents: 2,
    });
    expect(state.extractionLogs).toHaveLength(2);
  });

  it("rejects schema-invalid Gemini output and logs the invalid response", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const fetchMock = createSiteFetch();
    const geminiFetchMock = vi.fn(() =>
      Promise.resolve(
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
                            label: "Bad date",
                            dateType: "application_end",
                            dateValue: "2027-02-30",
                            status: "confirmed",
                            quote: VALID_QUOTE,
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const result = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl: fetchMock,
      geminiFetchImpl: geminiFetchMock,
    });

    expect(result).toMatchObject({
      success: false,
      status: "failed",
      code: "INVALID_RESPONSE",
      documentStatus: "rejected",
      extractionCostCents: 1,
    });
    const stored = state.sourceDocuments.get(document.id);
    expect(stored).toMatchObject({
      extractionStatus: "rejected",
      extractionHash: null,
      extractionEtag: null,
      extractionResult: null,
      extractionEvidenceSnippet: null,
      extractionEvidencePage: null,
      extractionCostCents: 1,
    });
    expect(state.extractionLogs[0]).toMatchObject({
      status: "rejected",
      costCents: 1,
    });
    expect(state.extractionLogs[0]?.notes).toContain("INVALID_RESPONSE");
  });

  it("rejects unverifiable quotes and records cost/audit evidence", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const fetchMock = createSiteFetch();
    const geminiFetchMock = vi.fn(() =>
      Promise.resolve(
        geminiSuccessResponse({ quote: "This quote is not in the page" }),
      ),
    );

    const result = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl: fetchMock,
      geminiFetchImpl: geminiFetchMock,
    });

    expect(result).toMatchObject({
      success: false,
      code: "QUOTE_VERIFICATION_FAILED",
      documentStatus: "rejected",
      extractionCostCents: 1,
    });
    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionStatus: "rejected",
      extractionResult: null,
      extractionCostCents: 1,
    });
    expect(state.extractionLogs[0]).toMatchObject({
      status: "rejected",
      costCents: 1,
    });
    expect(state.extractionLogs[0]?.notes).toContain(
      "QUOTE_VERIFICATION_FAILED",
    );
  });

  it("does not fetch or spend when GEMINI_API_KEY is missing", async () => {
    process.env.GEMINI_API_KEY = "";
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const fetchMock = vi.fn();
    const geminiFetchMock = vi.fn();

    const result = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl: fetchMock,
      geminiFetchImpl: geminiFetchMock,
    });

    expect(result).toMatchObject({
      success: false,
      code: "MISSING_API_KEY",
      documentStatus: "pending",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(geminiFetchMock).not.toHaveBeenCalled();
    expect(state.extractionLogs).toHaveLength(0);
    expect(state.sourceDocuments.get(document.id)?.extractionStatus).toBe(
      "pending",
    );
  });

  it("skips extraction when the scheduler feature flag is off", async () => {
    process.env.EXTRACTION_SCHEDULER_ENABLED = "false";
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const fetchMock = vi.fn();

    const result = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl: fetchMock,
    });

    expect(result).toMatchObject({
      success: false,
      code: "SCHEDULER_DISABLED",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("enforces the daily extraction cost cap before calling Gemini", async () => {
    process.env.EXTRACTION_DAILY_COST_CAP_CENTS = "1";
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    state.extractionLogs.push({
      id: randomUUID(),
      documentId: randomUUID(),
      status: "extracted",
      previousStatus: "pending",
      changeById: null,
      changeAt: new Date("2026-12-22T01:00:00.000Z"),
      costCents: 1,
      model: "gemini-3.5-flash-lite",
      promptVersion: "extraction-v1",
      quoteSnippet: null,
      evidencePage: null,
      evidenceSnippet: null,
      notes: "seed",
    });
    const fetchMock = createSiteFetch();
    const geminiFetchMock = vi.fn();

    const result = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl: fetchMock,
      geminiFetchImpl: geminiFetchMock,
    });

    expect(result).toMatchObject({
      success: false,
      code: "DAILY_CAP_EXCEEDED",
      documentStatus: "pending",
      nextRetryAt: "2026-12-23T00:00:00.000Z",
    });
    expect(geminiFetchMock).not.toHaveBeenCalled();
    expect(state.sourceDocuments.get(document.id)?.extractionStatus).toBe(
      "pending",
    );
    expect(state.extractionLogs).toHaveLength(1);
  });

  it("persists Retry-After backoff and does not retry scheduler ticks early", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const docCalls: RequestInit[] = [];
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      docCalls.push({});
      return Promise.resolve(
        new Response("slow down", {
          status: 429,
          headers: { "Retry-After": "120" },
        }),
      );
    });

    const first = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl: fetchMock,
    });

    const expectedRetryAt = new Date(
      fixedNow.getTime() + 120_000,
    ).toISOString();
    expect(first).toMatchObject({
      success: false,
      code: "RATE_LIMITED",
      documentStatus: "pending",
      extractionRetries: 1,
      nextRetryAt: expectedRetryAt,
    });
    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionStatus: "pending",
      extractionRetries: 1,
      extractionLastAttempt: fixedNow,
      extractionCostCents: 0,
    });
    expect(state.extractionLogs[0]).toMatchObject({
      status: "pending",
      previousStatus: "pending",
      costCents: 0,
    });
    expect(state.extractionLogs[0]?.notes).toContain("RATE_LIMITED");

    const callsBefore = fetchMock.mock.calls.length;
    const skipped = await extractDocument(prisma, document.id, {
      now: new Date(fixedNow.getTime() + 60_000),
      respectBackoff: true,
      fetchImpl: fetchMock,
    });
    expect(skipped).toMatchObject({
      success: false,
      status: "pending",
      documentStatus: "pending",
      code: "RETRY_NOT_DUE",
      skipped: true,
      nextRetryAt: expectedRetryAt,
    });
    expect(fetchMock.mock.calls.length).toBe(callsBefore);

    clearExtractionCaches();
    const successFetch = createSiteFetch();
    const successGemini = vi.fn(() =>
      Promise.resolve(geminiSuccessResponse({ quote: VALID_QUOTE })),
    );
    const retry = await extractDocument(prisma, document.id, {
      now: new Date(fixedNow.getTime() + 120_000),
      respectBackoff: true,
      fetchImpl: successFetch,
      geminiFetchImpl: successGemini,
    });
    expect(retry).toMatchObject({
      success: true,
      status: "extracted",
      extractionRetries: 0,
    });
    expect(state.sourceDocuments.get(document.id)?.extractionStatus).toBe(
      "extracted",
    );
  });

  it("moves a document to rejected after exhausting retries", async () => {
    process.env.EXTRACTION_MAX_RETRIES = "2";
    const { prisma, state } = createFakeExtractionPrisma();
    const document = seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response("server error", { status: 500 }),
      );
    });
    const fetchImpl = fetchMock;

    const first = await extractDocument(prisma, document.id, {
      now: fixedNow,
      fetchImpl,
    });
    expect(first).toMatchObject({
      success: false,
      code: "HTTP_ERROR",
      documentStatus: "pending",
      extractionRetries: 1,
    });

    const secondTime = new Date(fixedNow.getTime() + 31_000);
    const second = await extractDocument(prisma, document.id, {
      now: secondTime,
      respectBackoff: true,
      fetchImpl,
    });
    expect(second).toMatchObject({
      success: false,
      code: "HTTP_ERROR",
      documentStatus: "pending",
      extractionRetries: 2,
    });

    const thirdTime = new Date(secondTime.getTime() + 61_000);
    const third = await extractDocument(prisma, document.id, {
      now: thirdTime,
      respectBackoff: true,
      fetchImpl,
    });
    expect(third).toMatchObject({
      success: false,
      code: "HTTP_ERROR",
      documentStatus: "rejected",
      extractionRetries: 2,
    });
    expect(state.sourceDocuments.get(document.id)).toMatchObject({
      extractionStatus: "rejected",
      extractionRetries: 2,
      extractionResult: null,
      extractionHash: null,
      extractionEtag: null,
    });
    expect(state.extractionLogs.map((row) => row.status)).toEqual([
      "pending",
      "pending",
      "rejected",
    ]);
  });
});

describe("processDueExtractions and scheduler", () => {
  const fixedNow = new Date("2026-12-22T10:00:00.000Z");

  it("does not process anything when the feature flag is off", async () => {
    process.env.EXTRACTION_SCHEDULER_ENABLED = "false";
    const { prisma, state } = createFakeExtractionPrisma();
    seedFakeSourceDocument(state, {
      sourceUrl: NOTIFICATION_URL,
    });
    const fetchMock = vi.fn();

    const summary = await processDueExtractions(prisma, {
      now: fixedNow,
      fetchImpl: fetchMock,
    });

    expect(summary).toEqual({
      processed: 0,
      extracted: 0,
      failed: 0,
      skipped: 0,
      capReached: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("processes due pending documents with retry persistence and limits", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    const firstDoc = seedFakeSourceDocument(state, {
      sourceUrl: "https://203.0.113.10/notice-1",
    });
    const secondDoc = seedFakeSourceDocument(state, {
      sourceUrl: "https://203.0.113.10/notice-2",
    });
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      return Promise.resolve(
        new Response("server error", { status: 500 }),
      );
    });
    const fetchImpl = fetchMock;

    const limited = await processDueExtractions(prisma, {
      now: fixedNow,
      limit: 1,
      fetchImpl,
    });
    expect(limited).toEqual({
      processed: 1,
      extracted: 0,
      failed: 1,
      skipped: 0,
      capReached: false,
    });

    const remaining = await processDueExtractions(prisma, {
      now: fixedNow,
      fetchImpl,
    });
    expect(remaining).toMatchObject({
      processed: 1,
      failed: 1,
      skipped: 1,
    });
    expect(state.sourceDocuments.get(firstDoc.id)).toMatchObject({
      extractionStatus: "pending",
      extractionRetries: 1,
    });
    expect(state.sourceDocuments.get(secondDoc.id)).toMatchObject({
      extractionStatus: "pending",
      extractionRetries: 1,
    });
    expect(state.extractionLogs).toHaveLength(2);

    // A third tick before the backoff window elapses skips both documents.
    const skipped = await processDueExtractions(prisma, {
      now: new Date(fixedNow.getTime() + 1_000),
      fetchImpl,
    });
    expect(skipped).toMatchObject({
      processed: 0,
      skipped: 2,
    });
    expect(state.extractionLogs).toHaveLength(2);
  });

  it("stops processing and reports capReached when the daily cap is hit", async () => {
    process.env.EXTRACTION_DAILY_COST_CAP_CENTS = "1";
    const { prisma, state } = createFakeExtractionPrisma();
    seedFakeSourceDocument(state, { sourceUrl: NOTIFICATION_URL });
    seedFakeSourceDocument(state, { sourceUrl: NOTIFICATION_URL });
    state.extractionLogs.push({
      id: randomUUID(),
      documentId: randomUUID(),
      status: "extracted",
      previousStatus: "pending",
      changeById: null,
      changeAt: new Date("2026-12-22T02:00:00.000Z"),
      costCents: 1,
      model: "gemini-3.5-flash-lite",
      promptVersion: "extraction-v1",
      quoteSnippet: null,
      evidencePage: null,
      evidenceSnippet: null,
      notes: "seed",
    });
    const docCalls: string[] = [];
    const fetchMock = vi.fn((input: Parameters<typeof fetch>[0]) => {
      const url = requestUrl(input);
      if (url.endsWith("/robots.txt")) {
        return Promise.resolve(robotsResponse());
      }
      docCalls.push(url);
      return Promise.resolve(
        new Response(NOTIFICATION_CONTENT, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
      );
    });

    const summary = await processDueExtractions(prisma, {
      now: fixedNow,
      fetchImpl: fetchMock,
    });

    expect(summary).toEqual({
      processed: 0,
      extracted: 0,
      failed: 0,
      skipped: 0,
      capReached: true,
    });
    // The cap is checked before any outbound fetch for pending documents.
    expect(docCalls).toHaveLength(0);
  });

  it("creates a scheduler that can run once and stop cleanly", async () => {
    const { prisma, state } = createFakeExtractionPrisma();
    seedFakeSourceDocument(state, {
      sourceUrl: "http://127.0.0.1/blocked",
    });
    const onError = vi.fn();
    const scheduler = createExtractionScheduler({
      prisma,
      intervalMs: 1_000,
      now: () => fixedNow,
      onError,
    });

    const summary = await scheduler.runOnce();
    expect(summary).toMatchObject({ processed: 1, failed: 1 });
    scheduler.start();
    scheduler.stop();
    scheduler.stop();
    expect(onError).not.toHaveBeenCalled();
  });
});
