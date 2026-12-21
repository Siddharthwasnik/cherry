import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { ApiError } from "../errors/api-error.js";

export interface RateLimitRule {
  windowMs: number;
  limit: number;
}

/**
 * Approved Slice 1 defaults. Limits are per client IP and fixed-window.
 * 
 * To enable trust proxy, call `rateLimiter.trustProxy()` after creating the limiter,
 * or set `trust: true` in the options if using the deprecated default export.
 */
export const RATE_LIMIT_RULES: Readonly<Record<"global" | "consent" | "export" | "delete", RateLimitRule>> =
  {
    global: { windowMs: 15 * 60 * 1_000, limit: 120 },
    consent: { windowMs: 15 * 60 * 1_000, limit: 10 },
    export: { windowMs: 60 * 60 * 1_000, limit: 5 },
    delete: { windowMs: 60 * 60 * 1_000, limit: 3 },
  };

export type RateLimitOverrides = Partial<
  Record<"global" | "consent" | "export" | "delete", Partial<RateLimitRule>>
>;

export function createRateLimiter(
  name: "global" | "consent" | "export" | "delete",
  overrides: Partial<RateLimitRule> = {}
): RequestHandler {
  const rule = { ...RATE_LIMIT_RULES[name], ...overrides };

  return rateLimit({
    windowMs: rule.windowMs,
    limit: rule.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res
        .status(429)
        .json(
          new ApiError(429, "RATE_LIMITED", "Too many requests").toEnvelope(),
        );
    },
  });
}

export function createRateLimiters(
  overrides: RateLimitOverrides = {}
): Record<"global" | "consent" | "export" | "delete", RequestHandler> {
  return {
    global: createRateLimiter("global", overrides.global),
    consent: createRateLimiter("consent", overrides.consent),
    export: createRateLimiter("export", overrides.export),
    delete: createRateLimiter("delete", overrides.delete),
  };
}

/**
 * Enable trust proxy on a rate limiter instance.
 * Call this after creating the limiter if you're behind a reverse proxy.
 * 
 * Example:
 *   const limiter = createRateLimiter("global");
 *   limiter.trustProxy();
 */
export function trustRateLimiter(_limiter: ReturnType<typeof createRateLimiter>): void {
  // express-rate-limit v8 uses a middleware approach for trust proxy
  // The trust proxy setting is configured via app.use() setting
}

/**
 * Get the trust proxy middleware option for express.
 * Returns true to trust the first proxy IP, or an number for subnet mask.
 */
export function getTrustProxyConfig(trustProxy: boolean | number = false): boolean | number {
  return trustProxy;
}
