import { describe, expect, it } from "vitest";
import { SlidingWindowRateLimiter } from "../utils/rateLimiter";

describe("SlidingWindowRateLimiter", () => {
  it("allows up to maxRequests within the window", () => {
    const limiter = new SlidingWindowRateLimiter({
      windowMs: 1_000,
      maxRequests: 2,
      now: () => 10_000,
    });

    expect(limiter.consume("1.2.3.4")).toEqual({ allowed: true, remaining: 1 });
    expect(limiter.consume("1.2.3.4")).toEqual({ allowed: true, remaining: 0 });
  });

  it("blocks beyond the limit and reports when the oldest hit expires", () => {
    let now = 10_000;
    const limiter = new SlidingWindowRateLimiter({
      windowMs: 1_000,
      maxRequests: 2,
      now: () => now,
    });

    limiter.consume("ip");
    now += 100;
    limiter.consume("ip");
    now += 100;

    expect(limiter.consume("ip")).toEqual({ allowed: false, retryAfterMs: 800 });
  });

  it("slides: capacity returns as the oldest hit leaves the window", () => {
    let now = 10_000;
    const limiter = new SlidingWindowRateLimiter({
      windowMs: 1_000,
      maxRequests: 2,
      now: () => now,
    });

    limiter.consume("ip"); // t = 10_000
    now = 10_100;
    limiter.consume("ip"); // t = 10_100
    now = 10_200;
    expect(limiter.consume("ip").allowed).toBe(false);

    // At t = 11_000 the first hit is exactly windowMs old and no longer counts.
    now = 11_000;
    expect(limiter.consume("ip")).toEqual({ allowed: true, remaining: 0 });
    // The hit from 10_100 still counts, so the next one is blocked.
    expect(limiter.consume("ip")).toEqual({ allowed: false, retryAfterMs: 100 });
  });

  it("tracks keys independently", () => {
    const limiter = new SlidingWindowRateLimiter({
      windowMs: 1_000,
      maxRequests: 1,
      now: () => 5_000,
    });

    expect(limiter.consume("a").allowed).toBe(true);
    expect(limiter.consume("a").allowed).toBe(false);
    expect(limiter.consume("b").allowed).toBe(true);
  });

  it("sweeps stale keys once they fall out of the window", () => {
    let now = 10_000;
    const limiter = new SlidingWindowRateLimiter({
      windowMs: 1_000,
      maxRequests: 1,
      now: () => now,
      maxTrackedKeys: 2,
    });

    limiter.consume("a");
    limiter.consume("b");
    limiter.consume("c"); // triggers a sweep at t = 10_000; nothing is stale yet
    expect(limiter.trackedKeys).toBe(3);

    now = 11_500;
    limiter.consume("d"); // sweep drops a, b and c (all <= cutoff 10_500)
    expect(limiter.trackedKeys).toBe(1);
  });

  it("rejects invalid configuration", () => {
    expect(
      () => new SlidingWindowRateLimiter({ windowMs: 0, maxRequests: 1 })
    ).toThrow();
    expect(
      () => new SlidingWindowRateLimiter({ windowMs: 1000, maxRequests: 0 })
    ).toThrow();
  });
});
