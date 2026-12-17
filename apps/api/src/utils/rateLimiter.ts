export type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterMs: number };

export interface SlidingWindowOptions {
  windowMs: number;
  maxRequests: number;
  /** Injectable clock for tests. */
  now?: () => number;
  /** Above this many tracked keys, stale entries are swept. */
  maxTrackedKeys?: number;
}

/**
 * In-memory sliding-window rate limiter keyed by caller (usually client IP).
 * Only hits inside the trailing `windowMs` count against `maxRequests`, so a
 * caller regains capacity as their oldest requests age out.
 */
export class SlidingWindowRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly now: () => number;
  private readonly maxTrackedKeys: number;
  private readonly hits = new Map<string, number[]>();
  private lastSweepAt = 0;

  constructor(options: SlidingWindowOptions) {
    if (options.windowMs <= 0) throw new Error("windowMs must be positive");
    if (options.maxRequests <= 0) throw new Error("maxRequests must be positive");

    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.now = options.now ?? Date.now;
    this.maxTrackedKeys = options.maxTrackedKeys ?? 10_000;
  }

  consume(key: string): RateLimitResult {
    const now = this.now();
    this.sweepIfNeeded(now);

    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((timestamp) => timestamp > cutoff);

    if (recent.length >= this.maxRequests) {
      this.hits.set(key, recent);
      return {
        allowed: false,
        retryAfterMs: Math.max(1, recent[0] + this.windowMs - now),
      };
    }

    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, remaining: this.maxRequests - recent.length };
  }

  get trackedKeys(): number {
    return this.hits.size;
  }

  private sweepIfNeeded(now: number): void {
    const shouldSweep =
      this.hits.size >= this.maxTrackedKeys || now - this.lastSweepAt >= this.windowMs;
    if (!shouldSweep) return;

    this.lastSweepAt = now;
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.hits) {
      if (timestamps.every((timestamp) => timestamp <= cutoff)) {
        this.hits.delete(key);
      }
    }
  }
}
