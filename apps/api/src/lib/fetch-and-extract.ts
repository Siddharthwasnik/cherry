/**
 * Phase 6: Fetcher + AI extraction service.
 *
 * Pipeline: SSRF-protected fetch (allowlist + private-network/DNS blocking +
 * manual redirect re-validation) -> robots.txt check -> per-host rate limiting
 * -> ETag/hash cache -> Google Gemini structured extraction -> quote
 * verification -> DB persistence + audit log.
 *
 * Configuration is read from the environment at call time so tests and
 * runtime overrides take effect without module reloads.
 */

import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import {
  extractWithGemini,
  GeminiExtractionError,
  verifyExtractionQuotes,
  type GeminiExtractionResponse,
  type VerifiedExtractedDate,
} from "./gemini.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_REDIRECTS = 5;
const MAX_ROBOTS_BYTES = 500_000;
const MAX_DOCUMENT_CHARS = 2_000_000;
const ROBOTS_CACHE_TTL_MS = 60 * 60 * 1000;

export const DEFAULT_EXTRACTION_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_PROMPT_VERSION = "extraction-v1";
const BOT_USER_AGENT = "Cherry-Extraction-Agent/1.0 (Educational Research)";

export type ExtractionDocumentStatus =
  | "pending"
  | "extracted"
  | "approved"
  | "rejected";

export type ExtractionFailureCode =
  | "NOT_FOUND"
  | "SCHEDULER_DISABLED"
  | "MISSING_API_KEY"
  | "SSRF_BLOCKED"
  | "ROBOTS_DISALLOWED"
  | "RATE_LIMITED"
  | "HTTP_ERROR"
  | "UNSUPPORTED_CONTENT"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "DAILY_CAP_EXCEEDED"
  | "INVALID_RESPONSE"
  | "BLOCKED"
  | "QUOTE_VERIFICATION_FAILED"
  | "RETRY_NOT_DUE"
  | "UNKNOWN_ERROR";

export class ExtractionFetchError extends Error {
  readonly code: ExtractionFailureCode;
  readonly retryable: boolean;
  readonly statusCode: number | undefined;
  readonly retryAfterMs: number | undefined;

  constructor(
    code: ExtractionFailureCode,
    message: string,
    options: {
      retryable?: boolean;
      statusCode?: number;
      retryAfterMs?: number;
    } = {},
  ) {
    super(message);
    this.name = "ExtractionFetchError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.statusCode = options.statusCode;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export interface ExtractionConfig {
  allowedHosts: Set<string>;
  geminiApiKey: string;
  model: string;
  promptVersion: string;
  maxRetries: number;
  retryMinDelayMs: number;
  retryMaxDelayMs: number;
  timeoutMs: number;
  cacheTtlMs: number;
  rateLimitPerMinute: number;
  dailyCapCents: number;
  maxPromptChars: number;
}

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseAllowedHosts(): Set<string> {
  const raw =
    process.env.ALLOWED_HOSTS ?? process.env.EXTRACTION_HOST_ALLOWLIST ?? "";
  return new Set(
    raw
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter((host) => host.length > 0),
  );
}

/** Runtime allowlist additions (admin tooling/tests). */
const runtimeAllowedHosts = new Set<string>();

/** robots.txt rules cache keyed by origin. */
const robotsCache = new Map<
  string,
  { rules: RobotsRules; expiresAt: number }
>();

/** Last outbound request timestamp per hostname for rate limiting. */
const lastHostRequestAt = new Map<string, number>();

export function clearExtractionCaches(): void {
  robotsCache.clear();
  lastHostRequestAt.clear();
}

export function isSchedulerEnabled(): boolean {
  return process.env.EXTRACTION_SCHEDULER_ENABLED === "true";
}

export function defaultCostPerExtractionCents(): Record<string, number> {
  return {
    [DEFAULT_EXTRACTION_MODEL]: 1,
    "gemini-3.8-flash": 2,
    default: 1,
  };
}

export function getCostPerExtractionCents(): Record<string, number> {
  const raw = process.env.COST_PER_EXTRACTION_CENTS;
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const costs: Record<string, number> = { default: 1 };
        for (const [key, value] of Object.entries(
          parsed as Record<string, unknown>,
        )) {
          if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
            costs[key] = value;
          }
        }
        return costs;
      }
    } catch {
      // Invalid JSON falls back to defaults.
    }
  }
  return defaultCostPerExtractionCents();
}

export function estimateCostCents(
  model: string,
  costs: Record<string, number> = getCostPerExtractionCents(),
): number {
  return costs[model] ?? costs.default ?? 1;
}

export function resolveExtractionConfig(
  options: {
    model?: string;
    promptVersion?: string;
    maxRetries?: number;
  } = {},
): ExtractionConfig {
  return {
    allowedHosts: parseAllowedHosts(),
    geminiApiKey: process.env.GEMINI_API_KEY ?? "",
    model: options.model ?? process.env.EXTRACTION_MODEL ?? DEFAULT_EXTRACTION_MODEL,
    promptVersion:
      options.promptVersion ??
      process.env.EXTRACTION_PROMPT_VERSION ??
      DEFAULT_PROMPT_VERSION,
    maxRetries: Math.min(
      Math.max(options.maxRetries ?? envNumber("EXTRACTION_MAX_RETRIES", 3), 0),
      3,
    ),
    retryMinDelayMs: Math.max(
      envNumber("EXTRACTION_RETRY_MIN_DELAY_MS", 30_000),
      0,
    ),
    retryMaxDelayMs: Math.max(
      envNumber("EXTRACTION_RETRY_MAX_DELAY_MS", 86_400_000),
      0,
    ),
    timeoutMs: Math.max(
      envNumber(
        "EXTRACTION_FETCH_TIMEOUT_MS",
        envNumber("EXTRACTION_FETCH_TIMEOUT", 30_000),
      ),
      1_000,
    ),
    cacheTtlMs: Math.max(
      envNumber("EXTRACTION_CACHE_TTL_DAYS", 7),
      0,
    ) * MS_PER_DAY,
    rateLimitPerMinute: Math.max(
      envNumber("EXTRACTION_RATE_LIMIT_PER_MINUTE", 10),
      1,
    ),
    dailyCapCents: Math.max(
      envNumber("EXTRACTION_DAILY_COST_CAP_CENTS", 500),
      0,
    ),
    maxPromptChars: Math.max(
      envNumber("EXTRACTION_MAX_PROMPT_CHARS", 32_000),
      1_000,
    ),
  };
}

export function computeExtractionHash(
  content: string,
  model: string,
  promptVersion: string,
): string {
  return createHash("sha256")
    .update(`${content}\n${model}\n${promptVersion}`, "utf8")
    .digest("hex");
}

// ---------------------------------------------------------------------------
// SSRF protection
// ---------------------------------------------------------------------------

function isBlockedIpv4(host: string): boolean {
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4) {
    return false;
  }
  const octets = ipv4.slice(1).map(Number);
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return true;
  }
  const [first = 0, second = 0] = octets;
  if (first === 0 || first === 10 || first === 127) return true;
  if (first === 100 && second >= 64 && second <= 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 0) return true;
  if (first === 192 && second === 168) return true;
  if (first === 198 && (second === 18 || second === 19)) return true;
  if (first >= 224) return true;
  return false;
}

function isBlockedIpv6(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!normalized.includes(":")) {
    return false;
  }
  if (normalized === "::" || normalized === "::1") {
    return true;
  }
  // IPv4-mapped IPv6 (::ffff:127.0.0.1)
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(normalized);
  if (mapped?.[1]) {
    return isBlockedIpv4(mapped[1]);
  }
  const firstHextet = normalized.split(":")[0] ?? "";
  if (/^f[cd][0-9a-f]{0,2}$/.test(firstHextet)) return true; // fc00::/7
  if (/^fe[89ab][0-9a-f]?$/.test(firstHextet)) return true; // fe80::/10
  return false;
}

export function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")) {
    return true;
  }
  if (host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  return isBlockedIpv4(host) || isBlockedIpv6(host);
}

function allowedHostSet(config: ExtractionConfig): Set<string> {
  return new Set([...config.allowedHosts, ...runtimeAllowedHosts]);
}

export function isHostAllowed(
  hostname: string,
  config: ExtractionConfig = resolveExtractionConfig(),
): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isBlockedHost(host)) {
    return false;
  }
  const allowlist = allowedHostSet(config);
  if (allowlist.size === 0) {
    return false;
  }
  return allowlist.has(host);
}

function validateUrlSyntax(rawUrl: string, config: ExtractionConfig): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new ExtractionFetchError("SSRF_BLOCKED", "Invalid source URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ExtractionFetchError(
      "SSRF_BLOCKED",
      `Unsupported URL protocol "${url.protocol}"`,
    );
  }
  if (url.username || url.password) {
    throw new ExtractionFetchError(
      "SSRF_BLOCKED",
      "URLs with embedded credentials are not allowed",
    );
  }
  if (!isHostAllowed(url.hostname, config)) {
    throw new ExtractionFetchError(
      "SSRF_BLOCKED",
      `Host "${url.hostname}" is not allowed for extraction fetches`,
    );
  }
  return url;
}

async function resolveAndValidateUrl(
  rawUrl: string,
  config: ExtractionConfig,
  lookupImpl: HostLookup = defaultHostLookup,
): Promise<URL> {
  const url = validateUrlSyntax(rawUrl, config);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  // IP literals were already checked; hostnames are resolved to block DNS
  // rebinding to private/loopback addresses.
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !host.includes(":")) {
    let addresses: Array<{ address: string; family: number }>;
    try {
      addresses = await lookupImpl(host, { all: true });
    } catch {
      throw new ExtractionFetchError(
        "NETWORK_ERROR",
        `Could not resolve host "${host}"`,
        { retryable: true },
      );
    }
    if (addresses.length === 0) {
      throw new ExtractionFetchError(
        "NETWORK_ERROR",
        `Could not resolve host "${host}"`,
        { retryable: true },
      );
    }
    for (const entry of addresses) {
      if (isBlockedHost(entry.address)) {
        throw new ExtractionFetchError(
          "SSRF_BLOCKED",
          `Host "${host}" resolves to a blocked private/loopback address`,
        );
      }
    }
  }

  return url;
}

// ---------------------------------------------------------------------------
// robots.txt handling
// ---------------------------------------------------------------------------

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

export interface RobotsRules {
  rules: RobotsRule[];
  crawlDelaySeconds: number | null;
  disallowAll: boolean;
}

export function parseRobotsTxt(text: string, userAgent = BOT_USER_AGENT): RobotsRules {
  const agentToken = userAgent.toLowerCase();
  let groupAgents: string[] = [];
  let inRules = false;
  const matchingGroups: Array<{ rules: RobotsRule[]; crawlDelay: number | null }> = [];
  let currentRules: RobotsRule[] = [];
  let currentCrawlDelay: number | null = null;

  const flushGroup = () => {
    if (groupAgents.length === 0) {
      return;
    }
    const matches = groupAgents.some(
      (agent) =>
        agent === "*" ||
        agentToken.includes(agent) ||
        agent.includes(agentToken.split("/")[0] ?? agentToken),
    );
    if (matches) {
      matchingGroups.push({ rules: currentRules, crawlDelay: currentCrawlDelay });
    }
    groupAgents = [];
    currentRules = [];
    currentCrawlDelay = null;
    inRules = false;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      continue;
    }
    const separator = line.indexOf(":");
    if (separator < 0) {
      continue;
    }
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (field === "user-agent") {
      if (inRules) {
        flushGroup();
      }
      groupAgents.push(value.toLowerCase());
      continue;
    }

    if (groupAgents.length === 0) {
      continue;
    }

    if (field === "disallow" || field === "allow") {
      inRules = true;
      if (value === "") {
        continue;
      }
      currentRules.push({ allow: field === "allow", pattern: value });
    } else if (field === "crawl-delay") {
      inRules = true;
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed >= 0) {
        currentCrawlDelay = parsed;
      }
    }
  }
  flushGroup();

  if (matchingGroups.length === 0) {
    return { rules: [], crawlDelaySeconds: null, disallowAll: false };
  }

  const rules = matchingGroups.flatMap((group) => group.rules);
  const delays = matchingGroups
    .map((group) => group.crawlDelay)
    .filter((delay): delay is number => delay !== null);
  const crawlDelaySeconds = delays.length > 0 ? Math.max(...delays) : null;
  const disallowAll =
    rules.some(
      (rule) => !rule.allow && (rule.pattern === "/" || rule.pattern === "*"),
    ) && !rules.some((rule) => rule.allow);

  return { rules, crawlDelaySeconds, disallowAll };
}

function robotsPatternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  const regex = new RegExp(`^${escaped}${anchored ? "$" : ""}`);
  return regex.test(path);
}

export function isPathAllowedByRobots(
  rules: RobotsRules,
  path: string,
): boolean {
  if (rules.disallowAll) {
    return false;
  }
  let bestMatch: RobotsRule | null = null;
  for (const rule of rules.rules) {
    if (!robotsPatternMatches(rule.pattern, path)) {
      continue;
    }
    if (
      !bestMatch ||
      rule.pattern.length > bestMatch.pattern.length ||
      (rule.pattern.length === bestMatch.pattern.length && rule.allow)
    ) {
      bestMatch = rule;
    }
  }
  return bestMatch ? bestMatch.allow : true;
}

async function loadRobotsRules(
  url: URL,
  config: ExtractionConfig,
  fetchImpl: typeof fetch,
  nowMs: number,
): Promise<RobotsRules> {
  const origin = url.origin;
  const cached = robotsCache.get(origin);
  if (cached && cached.expiresAt > nowMs) {
    return cached.rules;
  }

  const robotsUrl = new URL("/robots.txt", origin);
  await enforceHostRateLimit(url.hostname, config, null);
  let rules: RobotsRules;
  try {
    const response = await fetchImpl(robotsUrl.href, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": BOT_USER_AGENT, Accept: "text/plain" },
      signal: AbortSignal.timeout(config.timeoutMs),
    });

    if (response.status >= 200 && response.status < 300) {
      const text = (await response.text()).slice(0, MAX_ROBOTS_BYTES);
      rules = parseRobotsTxt(text);
    } else if (response.status >= 400 && response.status < 500) {
      // RFC 9309: unavailable (4xx) robots.txt means crawling is allowed.
      rules = { rules: [], crawlDelaySeconds: null, disallowAll: false };
    } else {
      // 5xx or redirect: treat as unavailable and disallow for safety.
      rules = { rules: [], crawlDelaySeconds: null, disallowAll: true };
    }
  } catch {
    rules = { rules: [], crawlDelaySeconds: null, disallowAll: true };
  }

  robotsCache.set(origin, { rules, expiresAt: nowMs + ROBOTS_CACHE_TTL_MS });
  return rules;
}

// ---------------------------------------------------------------------------
// Per-host rate limiting
// ---------------------------------------------------------------------------

async function enforceHostRateLimit(
  hostname: string,
  config: ExtractionConfig,
  crawlDelaySeconds: number | null,
): Promise<void> {
  const configuredIntervalMs = Math.ceil(60_000 / config.rateLimitPerMinute);
  const crawlDelayMs =
    crawlDelaySeconds !== null ? Math.ceil(crawlDelaySeconds * 1000) : 0;
  const intervalMs = Math.max(configuredIntervalMs, crawlDelayMs, 1);
  const last = lastHostRequestAt.get(hostname);
  const now = Date.now();
  if (last !== undefined) {
    const waitMs = last + intervalMs - now;
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  lastHostRequestAt.set(hostname, Date.now());
}

// ---------------------------------------------------------------------------
// Fetch content
// ---------------------------------------------------------------------------

export interface HostLookupAddress {
  address: string;
  family: number;
}

export type HostLookup = (
  hostname: string,
  options: { all: true },
) => Promise<HostLookupAddress[]>;

const defaultHostLookup: HostLookup = (hostname, options) =>
  lookup(hostname, options);

export interface FetchDocumentOptions {
  config: ExtractionConfig;
  fetchImpl?: typeof fetch;
  lookupImpl?: HostLookup;
  ifNoneMatch?: string | null;
  nowMs?: number;
}

export interface FetchDocumentResult {
  notModified: boolean;
  content: string;
  etag: string | null;
  finalUrl: string;
}

function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return undefined;
}

export async function fetchDocumentContent(
  rawUrl: string,
  options: FetchDocumentOptions,
): Promise<FetchDocumentResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const lookupImpl = options.lookupImpl ?? defaultHostLookup;
  const config = options.config;
  const nowMs = options.nowMs ?? Date.now();
  let currentUrl = validateUrlSyntax(rawUrl, config);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    currentUrl = await resolveAndValidateUrl(
      currentUrl.href,
      config,
      lookupImpl,
    );

    const rules = await loadRobotsRules(currentUrl, config, fetchImpl, nowMs);
    if (!isPathAllowedByRobots(rules, `${currentUrl.pathname}${currentUrl.search}`)) {
      throw new ExtractionFetchError(
        "ROBOTS_DISALLOWED",
        `robots.txt disallows fetching ${currentUrl.href}`,
      );
    }

    await enforceHostRateLimit(
      currentUrl.hostname,
      config,
      rules.crawlDelaySeconds,
    );

    const headers: Record<string, string> = {
      "User-Agent": BOT_USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/json,application/xml,text/plain",
    };
    if (hop === 0 && options.ifNoneMatch) {
      headers["If-None-Match"] = options.ifNoneMatch;
    }

    let response: Response;
    try {
      response = await fetchImpl(currentUrl.href, {
        method: "GET",
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch (error) {
      const isTimeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      throw new ExtractionFetchError(
        isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        isTimeout
          ? "Document fetch timed out"
          : "Document fetch failed before a response was received",
        { retryable: true },
      );
    }

    if (
      [301, 302, 303, 307, 308].includes(response.status) &&
      response.headers.get("location")
    ) {
      if (hop === MAX_REDIRECTS) {
        throw new ExtractionFetchError(
          "HTTP_ERROR",
          "Too many redirects while fetching document",
        );
      }
      const location = response.headers.get("location") ?? "";
      currentUrl = new URL(location, currentUrl);
      continue;
    }

    if (response.status === 304) {
      return {
        notModified: true,
        content: "",
        etag: response.headers.get("etag") ?? options.ifNoneMatch ?? null,
        finalUrl: currentUrl.href,
      };
    }

    if (response.status === 429 || response.status >= 500) {
      const retryAfterMs = parseRetryAfterMs(
        response.headers.get("retry-after"),
      );
      throw new ExtractionFetchError(
        response.status === 429 ? "RATE_LIMITED" : "HTTP_ERROR",
        `Document fetch responded with HTTP ${response.status}`,
        {
          retryable: true,
          statusCode: response.status,
          ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
        },
      );
    }

    if (!response.ok) {
      throw new ExtractionFetchError(
        "HTTP_ERROR",
        `Document fetch responded with HTTP ${response.status}`,
        { statusCode: response.status },
      );
    }

    const contentType = (
      response.headers.get("content-type") ?? ""
    ).toLowerCase();
    if (contentType.includes("application/pdf")) {
      throw new ExtractionFetchError(
        "UNSUPPORTED_CONTENT",
        "PDF source documents are not supported by the text extraction pipeline yet",
      );
    }

    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_DOCUMENT_CHARS * 4) {
      throw new ExtractionFetchError(
        "UNSUPPORTED_CONTENT",
        "Source document is too large to extract",
      );
    }

    const content = (await response.text()).slice(0, MAX_DOCUMENT_CHARS);
    return {
      notModified: false,
      content,
      etag: response.headers.get("etag")?.slice(0, 128) ?? null,
      finalUrl: currentUrl.href,
    };
  }

  throw new ExtractionFetchError(
    "HTTP_ERROR",
    "Too many redirects while fetching document",
  );
}

// ---------------------------------------------------------------------------
// Extraction result types
// ---------------------------------------------------------------------------

export interface FetchResult {
  success: boolean;
  documentId: string;
  status: ExtractionDocumentStatus | "failed";
  documentStatus?: ExtractionDocumentStatus;
  code?: ExtractionFailureCode;
  cached?: boolean;
  skipped?: boolean;
  extractionHash?: string;
  extractionModel?: string;
  extractionVersion?: string;
  extractionCostCents?: number;
  extractionRetries?: number;
  nextRetryAt?: string;
  error?: string;
  result?: {
    quote: string;
    quotePage: number;
    quoteLine: number;
  };
  dates?: VerifiedExtractedDate[];
}

export interface ExtractDocumentOptions {
  model?: string;
  promptVersion?: string;
  maxRetries?: number;
  /** Manual admin start: bypass cache and retry backoff. */
  force?: boolean;
  /** Scheduler path: honor retry backoff and skip documents not yet due. */
  respectBackoff?: boolean;
  /** Admin actor recorded on extraction audit rows when available. */
  actorId?: string;
  now?: Date;
  fetchImpl?: typeof fetch;
  geminiFetchImpl?: typeof fetch;
  lookupImpl?: HostLookup;
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function sliceNote(note: string): string {
  return note.length > 2000 ? `${note.slice(0, 2000)}...` : note;
}

export function computeRetryDelayMs(
  retries: number,
  config: Pick<ExtractionConfig, "retryMinDelayMs" | "retryMaxDelayMs">,
  retryAfterMs?: number,
): number {
  const exponent = Math.max(retries - 1, 0);
  const base = config.retryMinDelayMs * Math.pow(2, exponent);
  const delay = Math.max(base, retryAfterMs ?? 0);
  return Math.min(delay, config.retryMaxDelayMs);
}

export function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export async function getDailyExtractionCostCents(
  prisma: PrismaClient,
  now: Date,
): Promise<number> {
  const aggregate = await prisma.extractionLog.aggregate({
    _sum: { costCents: true },
    where: { changeAt: { gte: startOfUtcDay(now) } },
  });
  return aggregate._sum.costCents ?? 0;
}

export function readStoredExtractionDates(
  extractionResult: Prisma.JsonValue | null,
): VerifiedExtractedDate[] {
  if (!extractionResult || typeof extractionResult !== "object") {
    return [];
  }
  const record = extractionResult as { dates?: unknown };
  if (!Array.isArray(record.dates)) {
    return [];
  }
  const dates: VerifiedExtractedDate[] = [];
  for (const entry of record.dates) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const item = entry as Record<string, unknown>;
    if (
      typeof item.label === "string" &&
      typeof item.dateType === "string" &&
      (typeof item.dateValue === "string" || item.dateValue === null) &&
      typeof item.status === "string" &&
      typeof item.quote === "string" &&
      typeof item.quotePage === "number" &&
      typeof item.quoteLine === "number"
    ) {
      dates.push({
        label: item.label,
        dateType: item.dateType as VerifiedExtractedDate["dateType"],
        dateValue: item.dateValue,
        status: item.status as VerifiedExtractedDate["status"],
        quote: item.quote,
        quotePage: item.quotePage,
        quoteLine: item.quoteLine,
      });
    }
  }
  return dates;
}

function resultFromDocument(
  document: {
    id: string;
    extractionStatus: string;
    extractionHash: string | null;
    extractionModel: string;
    extractionVersion: string;
    extractionResult: Prisma.JsonValue | null;
  },
  cached: boolean,
): FetchResult {
  const dates = readStoredExtractionDates(document.extractionResult);
  const first = dates[0];
  return {
    success: true,
    documentId: document.id,
    status:
      document.extractionStatus === "approved"
        ? "approved"
        : document.extractionStatus === "rejected"
          ? "rejected"
          : "extracted",
    documentStatus:
      document.extractionStatus === "approved"
        ? "approved"
        : document.extractionStatus === "rejected"
          ? "rejected"
          : "extracted",
    cached,
    ...(document.extractionHash
      ? { extractionHash: document.extractionHash }
      : {}),
    extractionModel: document.extractionModel,
    extractionVersion: document.extractionVersion,
    extractionCostCents: 0,
    extractionRetries: 0,
    ...(first
      ? {
          result: {
            quote: first.quote,
            quotePage: first.quotePage,
            quoteLine: first.quoteLine,
          },
        }
      : {}),
    dates,
  };
}

interface PersistFailureParams {
  prisma: PrismaClient;
  documentId: string;
  previousStatus: string;
  currentRetries: number;
  code: ExtractionFailureCode;
  message: string;
  retryable: boolean;
  costCents: number;
  model: string;
  promptVersion: string;
  config: ExtractionConfig;
  now: Date;
  actorId?: string;
  retryAfterMs?: number;
}

async function persistFailure(
  params: PersistFailureParams,
): Promise<{
  documentStatus: ExtractionDocumentStatus;
  retries: number;
  nextRetryAt?: string;
}> {
  const {
    prisma,
    documentId,
    previousStatus,
    currentRetries,
    code,
    message,
    retryable,
    costCents,
    model,
    promptVersion,
    config,
    now,
  } = params;

  const canRetry = retryable && currentRetries < config.maxRetries;
  const nextStatus: ExtractionDocumentStatus = canRetry ? "pending" : "rejected";
  const nextRetries = canRetry ? currentRetries + 1 : currentRetries;

  let nextRetryAt: string | undefined;
  let retryMetadata: Prisma.InputJsonValue | null = null;
  if (canRetry) {
    const baseDelay = computeRetryDelayMs(nextRetries, config);
    const delay = computeRetryDelayMs(
      nextRetries,
      config,
      params.retryAfterMs,
    );
    nextRetryAt = new Date(now.getTime() + delay).toISOString();
    if (delay > baseDelay) {
      // Preserve a server-supplied Retry-After that is longer than the normal
      // exponential backoff so scheduler ticks do not retry too early.
      retryMetadata = toJsonValue({ nextRetryAt });
    }
  }

  await prisma.sourceDocument.update({
    where: { id: documentId },
    data: {
      extractionStatus: nextStatus,
      extractionRetries: nextRetries,
      extractionLastAttempt: now,
      extractionModel: model,
      extractionVersion: promptVersion,
      extractionHash: null,
      extractionEtag: null,
      extractionApprovedBy: null,
      extractionApprovedAt: null,
      extractionEvidenceSnippet: null,
      extractionEvidencePage: null,
      extractionResult: retryMetadata ?? Prisma.DbNull,
      ...(costCents > 0
        ? { extractionCostCents: { increment: costCents } }
        : {}),
    },
  });

  await prisma.extractionLog.create({
    data: {
      documentId,
      status: nextStatus,
      previousStatus,
      changeAt: now,
      costCents,
      model,
      promptVersion,
      notes: sliceNote(`${code}: ${message}`),
      ...(params.actorId ? { changeById: params.actorId } : {}),
    },
  });

  return {
    documentStatus: nextStatus,
    retries: nextRetries,
    ...(nextRetryAt ? { nextRetryAt } : {}),
  };
}

function failureResult(
  documentId: string,
  code: ExtractionFailureCode,
  error: string,
  extra: Partial<FetchResult> = {},
): FetchResult {
  return {
    success: false,
    documentId,
    status: "failed",
    code,
    error,
    ...extra,
  };
}

function isCacheFresh(
  lastAttempt: Date | null,
  now: Date,
  config: ExtractionConfig,
): boolean {
  if (config.cacheTtlMs <= 0 || !lastAttempt) {
    return false;
  }
  return now.getTime() - lastAttempt.getTime() <= config.cacheTtlMs;
}

function readPersistedNextRetryAt(
  extractionResult: Prisma.JsonValue | null,
): Date | null {
  if (
    !extractionResult ||
    typeof extractionResult !== "object" ||
    Array.isArray(extractionResult)
  ) {
    return null;
  }
  const raw = (extractionResult as { nextRetryAt?: unknown }).nextRetryAt;
  if (typeof raw !== "string") {
    return null;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// ---------------------------------------------------------------------------
// Main extraction pipeline
// ---------------------------------------------------------------------------

export async function extractDocument(
  prisma: PrismaClient,
  documentId: string,
  options: ExtractDocumentOptions = {},
): Promise<FetchResult> {
  const config = resolveExtractionConfig({
    ...(options.model !== undefined ? { model: options.model } : {}),
    ...(options.promptVersion !== undefined
      ? { promptVersion: options.promptVersion }
      : {}),
    ...(options.maxRetries !== undefined
      ? { maxRetries: options.maxRetries }
      : {}),
  });
  const model = config.model;
  const promptVersion = config.promptVersion;
  const now = options.now ?? new Date();

  if (!isSchedulerEnabled()) {
    return failureResult(
      documentId,
      "SCHEDULER_DISABLED",
      "Extraction is disabled. Set EXTRACTION_SCHEDULER_ENABLED=true to enable.",
    );
  }

  const document = await prisma.sourceDocument.findUnique({
    where: { id: documentId },
  });
  if (!document) {
    return failureResult(documentId, "NOT_FOUND", "Source document not found");
  }

  if (
    options.respectBackoff &&
    !options.force &&
    document.extractionRetries > 0 &&
    document.extractionLastAttempt
  ) {
    const delay = computeRetryDelayMs(document.extractionRetries, config);
    const computedNextRetryAt = new Date(
      document.extractionLastAttempt.getTime() + delay,
    );
    const persistedNextRetryAt = readPersistedNextRetryAt(
      document.extractionResult,
    );
    const nextRetryAt =
      persistedNextRetryAt &&
      persistedNextRetryAt.getTime() > computedNextRetryAt.getTime()
        ? persistedNextRetryAt
        : computedNextRetryAt;
    if (now.getTime() < nextRetryAt.getTime()) {
      return {
        success: false,
        documentId,
        status: "pending",
        documentStatus:
          document.extractionStatus as ExtractionDocumentStatus,
        code: "RETRY_NOT_DUE",
        skipped: true,
        error: "Retry backoff window has not elapsed yet",
        nextRetryAt: nextRetryAt.toISOString(),
      };
    }
  }

  if (!config.geminiApiKey) {
    return failureResult(
      documentId,
      "MISSING_API_KEY",
      "GEMINI_API_KEY is not configured",
      {
        documentStatus:
          document.extractionStatus as ExtractionDocumentStatus,
      },
    );
  }

  const canUseCache =
    !options.force &&
    (document.extractionStatus === "extracted" ||
      document.extractionStatus === "approved") &&
    document.extractionHash !== null &&
    document.extractionResult !== null &&
    isCacheFresh(document.extractionLastAttempt, now, config);

  const attemptCostCents = estimateCostCents(model);
  const checkDailyCap = async (): Promise<FetchResult | null> => {
    if (config.dailyCapCents <= 0) {
      return null;
    }
    const spentToday = await getDailyExtractionCostCents(prisma, now);
    if (spentToday + attemptCostCents <= config.dailyCapCents) {
      return null;
    }
    return failureResult(
      documentId,
      "DAILY_CAP_EXCEEDED",
      `Daily extraction cost cap of ${config.dailyCapCents} cents reached`,
      {
        documentStatus: document.extractionStatus as ExtractionDocumentStatus,
        nextRetryAt: startOfUtcDay(
          new Date(now.getTime() + MS_PER_DAY),
        ).toISOString(),
      },
    );
  };

  // Pending/stale documents cannot produce a cached result, so stop before
  // making any outbound request once the daily AI spend cap is reached.
  if (!canUseCache) {
    const capFailure = await checkDailyCap();
    if (capFailure) {
      return capFailure;
    }
  }

  const fetchOptions: FetchDocumentOptions = {
    config,
    nowMs: now.getTime(),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.lookupImpl ? { lookupImpl: options.lookupImpl } : {}),
    ...(canUseCache && document.extractionEtag
      ? { ifNoneMatch: document.extractionEtag }
      : {}),
  };

  let fetched: FetchDocumentResult;
  try {
    fetched = await fetchDocumentContent(document.sourceUrl, fetchOptions);
  } catch (error) {
    const fetchError =
      error instanceof ExtractionFetchError
        ? error
        : new ExtractionFetchError("NETWORK_ERROR", "Document fetch failed", {
            retryable: true,
          });

    const persisted = await persistFailure({
      prisma,
      documentId,
      previousStatus: document.extractionStatus,
      currentRetries: document.extractionRetries,
      code: fetchError.code,
      message: fetchError.message,
      retryable: fetchError.retryable,
      costCents: 0,
      model,
      promptVersion,
      config,
      now,
      ...(options.actorId ? { actorId: options.actorId } : {}),
      ...(fetchError.retryAfterMs !== undefined
        ? { retryAfterMs: fetchError.retryAfterMs }
        : {}),
    });

    return failureResult(documentId, fetchError.code, fetchError.message, {
      documentStatus: persisted.documentStatus,
      extractionModel: model,
      extractionVersion: promptVersion,
      extractionRetries: persisted.retries,
      ...(persisted.nextRetryAt ? { nextRetryAt: persisted.nextRetryAt } : {}),
    });
  }

  if (fetched.notModified && canUseCache) {
    await prisma.sourceDocument.update({
      where: { id: documentId },
      data: {
        extractionLastAttempt: now,
        ...(fetched.etag ? { extractionEtag: fetched.etag } : {}),
      },
    });
    return resultFromDocument(document, true);
  }

  const hash = computeExtractionHash(fetched.content, model, promptVersion);
  if (!options.force && canUseCache && document.extractionHash === hash) {
    await prisma.sourceDocument.update({
      where: { id: documentId },
      data: {
        extractionLastAttempt: now,
        extractionEtag: fetched.etag,
      },
    });
    return resultFromDocument(document, true);
  }

  if (canUseCache) {
    // The document changed within its cache window; re-check the cap before
    // spending on a fresh Gemini call.
    const capFailure = await checkDailyCap();
    if (capFailure) {
      return capFailure;
    }
  }

  let geminiResponse: GeminiExtractionResponse;
  try {
    geminiResponse = await extractWithGemini({
      apiKey: config.geminiApiKey,
      model,
      promptVersion,
      sourceUrl: fetched.finalUrl,
      content: fetched.content,
      maxPromptChars: config.maxPromptChars,
      timeoutMs: config.timeoutMs,
      ...(options.geminiFetchImpl ? { fetchImpl: options.geminiFetchImpl } : {}),
    });
  } catch (error) {
    const geminiError =
      error instanceof GeminiExtractionError
        ? error
        : new GeminiExtractionError("NETWORK_ERROR", "Gemini extraction failed", {
            retryable: true,
          });

    const mapCode = (): ExtractionFailureCode => {
      if (geminiError.code === "INVALID_RESPONSE") return "INVALID_RESPONSE";
      if (geminiError.code === "BLOCKED") return "BLOCKED";
      if (geminiError.code === "RATE_LIMITED") return "RATE_LIMITED";
      if (geminiError.code === "TIMEOUT") return "TIMEOUT";
      if (geminiError.code === "MISSING_API_KEY") return "MISSING_API_KEY";
      return "NETWORK_ERROR";
    };

    const costIncurred =
      geminiError.code === "INVALID_RESPONSE" || geminiError.code === "BLOCKED"
        ? attemptCostCents
        : 0;

    const persisted = await persistFailure({
      prisma,
      documentId,
      previousStatus: document.extractionStatus,
      currentRetries: document.extractionRetries,
      code: mapCode(),
      message: geminiError.message,
      retryable: geminiError.retryable,
      costCents: costIncurred,
      model,
      promptVersion,
      config,
      now,
      ...(options.actorId ? { actorId: options.actorId } : {}),
      ...(geminiError.retryAfterMs !== undefined
        ? { retryAfterMs: geminiError.retryAfterMs }
        : {}),
    });

    return failureResult(documentId, mapCode(), geminiError.message, {
      documentStatus: persisted.documentStatus,
      extractionCostCents: costIncurred,
      extractionModel: model,
      extractionVersion: promptVersion,
      extractionRetries: persisted.retries,
      ...(persisted.nextRetryAt ? { nextRetryAt: persisted.nextRetryAt } : {}),
    });
  }

  const verified = verifyExtractionQuotes(geminiResponse.result, fetched.content);
  if (!verified.ok) {
    const message = verified.errors.join("; ");
    const persisted = await persistFailure({
      prisma,
      documentId,
      previousStatus: document.extractionStatus,
      currentRetries: document.extractionRetries,
      code: "QUOTE_VERIFICATION_FAILED",
      message,
      retryable: false,
      costCents: attemptCostCents,
      model,
      promptVersion,
      config,
      now,
      ...(options.actorId ? { actorId: options.actorId } : {}),
    });

    return failureResult(documentId, "QUOTE_VERIFICATION_FAILED", message, {
      documentStatus: persisted.documentStatus,
      extractionCostCents: attemptCostCents,
      extractionModel: model,
      extractionVersion: promptVersion,
      extractionRetries: persisted.retries,
    });
  }

  const dates = verified.result.dates;
  const firstDate = dates[0];
  const evidenceSnippet = firstDate
    ? dates
        .map((date) => date.quote)
        .join(" ")
        .slice(0, 500)
    : null;
  const evidencePage = firstDate?.quotePage ?? null;
  const storedResult = {
    dates,
    usage: geminiResponse.usage,
    sourceUrl: fetched.finalUrl,
    model,
    promptVersion,
  };

  await prisma.sourceDocument.update({
    where: { id: documentId },
    data: {
      extractionStatus: "extracted",
      extractionHash: hash,
      extractionEtag: fetched.etag,
      extractionModel: model,
      extractionVersion: promptVersion,
      extractionCostCents: { increment: attemptCostCents },
      extractionRetries: 0,
      extractionLastAttempt: now,
      extractionApprovedBy: null,
      extractionApprovedAt: null,
      extractionEvidenceSnippet: evidenceSnippet,
      extractionEvidencePage: evidencePage,
      extractionResult: toJsonValue(storedResult),
    },
  });

  await prisma.extractionLog.create({
    data: {
      documentId,
      status: "extracted",
      previousStatus: document.extractionStatus,
      changeAt: now,
      costCents: attemptCostCents,
      model,
      promptVersion,
      quoteSnippet: firstDate?.quote ?? null,
      evidencePage,
      evidenceSnippet,
      notes: `Extracted ${dates.length} date(s)`,
      ...(options.actorId ? { changeById: options.actorId } : {}),
    },
  });

  return {
    success: true,
    documentId,
    status: "extracted",
    documentStatus: "extracted",
    cached: false,
    extractionHash: hash,
    extractionModel: model,
    extractionVersion: promptVersion,
    extractionCostCents: attemptCostCents,
    extractionRetries: 0,
    ...(firstDate
      ? {
          result: {
            quote: firstDate.quote,
            quotePage: firstDate.quotePage,
            quoteLine: firstDate.quoteLine,
          },
        }
      : {}),
    dates,
  };
}

/**
 * Compatibility wrapper: resolve the document URL and run a full extraction
 * attempt through the shared pipeline (requires a Prisma client for caching,
 * daily-cap accounting, and audit logging).
 */
export async function extractDocumentById(
  prisma: PrismaClient,
  documentId: string,
  options?: ExtractDocumentOptions,
): Promise<FetchResult> {
  return extractDocument(prisma, documentId, options);
}

export interface ProcessDueExtractionsOptions {
  limit?: number;
  now?: Date;
  fetchImpl?: typeof fetch;
  geminiFetchImpl?: typeof fetch;
  lookupImpl?: HostLookup;
}

export interface ProcessDueExtractionsSummary {
  processed: number;
  extracted: number;
  failed: number;
  skipped: number;
  capReached: boolean;
}

export async function processDueExtractions(
  prisma: PrismaClient,
  options: ProcessDueExtractionsOptions = {},
): Promise<ProcessDueExtractionsSummary> {
  const summary: ProcessDueExtractionsSummary = {
    processed: 0,
    extracted: 0,
    failed: 0,
    skipped: 0,
    capReached: false,
  };

  if (!isSchedulerEnabled()) {
    return summary;
  }

  const now = options.now ?? new Date();
  const pending = await prisma.sourceDocument.findMany({
    where: { extractionStatus: "pending" },
    orderBy: [{ extractionLastAttempt: "asc" }, { creationAt: "asc" }],
    take: options.limit ?? 10,
  });

  for (const document of pending) {
    const result = await extractDocument(prisma, document.id, {
      respectBackoff: true,
      now,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.geminiFetchImpl
        ? { geminiFetchImpl: options.geminiFetchImpl }
        : {}),
      ...(options.lookupImpl ? { lookupImpl: options.lookupImpl } : {}),
    });

    if (result.code === "DAILY_CAP_EXCEEDED") {
      summary.capReached = true;
      break;
    }
    if (result.skipped || result.code === "RETRY_NOT_DUE") {
      summary.skipped += 1;
      continue;
    }

    summary.processed += 1;
    if (result.success) {
      summary.extracted += 1;
    } else {
      summary.failed += 1;
    }
  }

  return summary;
}

export interface ExtractionSchedulerOptions {
  prisma: PrismaClient;
  intervalMs?: number;
  limit?: number;
  now?: () => Date;
  onError?: (error: unknown) => void;
}

export interface ExtractionScheduler {
  runOnce(): Promise<ProcessDueExtractionsSummary>;
  start(): void;
  stop(): void;
}

/**
 * Periodic scheduler for due pending extractions. Off unless explicitly
 * started by the server when EXTRACTION_SCHEDULER_ENABLED=true.
 */
export function createExtractionScheduler(
  options: ExtractionSchedulerOptions,
): ExtractionScheduler {
  const intervalMs = Math.max(options.intervalMs ?? 60_000, 1_000);
  const now = options.now ?? (() => new Date());
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function runOnce(): Promise<ProcessDueExtractionsSummary> {
    return processDueExtractions(options.prisma, {
      now: now(),
      ...(options.limit !== undefined ? { limit: options.limit } : {}),
    });
  }

  function tick(): void {
    if (running) {
      return;
    }
    running = true;
    void runOnce()
      .catch((error: unknown) => {
        options.onError?.(error);
      })
      .finally(() => {
        running = false;
      });
  }

  return {
    runOnce,
    start() {
      if (timer) {
        return;
      }
      tick();
      timer = setInterval(tick, intervalMs);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}

export function getAllowlist(): string[] {
  return Array.from(allowedHostSet(resolveExtractionConfig()));
}

export function addToAllowlist(hostname: string): void {
  runtimeAllowedHosts.add(hostname.toLowerCase());
}

export function removeFromAllowlist(hostname: string): void {
  runtimeAllowedHosts.delete(hostname.toLowerCase());
}
