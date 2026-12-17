import { describe, expect, it } from "vitest";
import { isAllowedOrigin } from "../utils/origin";

const CLIENT = "http://localhost:3000";

describe("isAllowedOrigin", () => {
  it("allows requests without an Origin or Referer (non-browser clients)", () => {
    expect(isAllowedOrigin(undefined, CLIENT)).toBe(true);
    expect(isAllowedOrigin(null, CLIENT)).toBe(true);
    expect(isAllowedOrigin("", CLIENT)).toBe(true);
  });

  it("allows the exact configured origin", () => {
    expect(isAllowedOrigin("http://localhost:3000", CLIENT)).toBe(true);
    expect(isAllowedOrigin("http://localhost:3000/opportunities/123", CLIENT)).toBe(true);
  });

  it("rejects a different origin, scheme, port or subdomain", () => {
    expect(isAllowedOrigin("https://evil.example", CLIENT)).toBe(false);
    expect(isAllowedOrigin("http://localhost:3001", CLIENT)).toBe(false);
    expect(isAllowedOrigin("https://localhost:3000", CLIENT)).toBe(false);
    expect(isAllowedOrigin("http://evil.localhost:3000", CLIENT)).toBe(false);
    expect(isAllowedOrigin("http://localhost:3000.evil.example", CLIENT)).toBe(false);
  });

  it("rejects malformed and opaque origins", () => {
    expect(isAllowedOrigin("not a url", CLIENT)).toBe(false);
    expect(isAllowedOrigin("null", CLIENT)).toBe(false);
    expect(isAllowedOrigin("http://localhost:3000", "not a url")).toBe(false);
  });

  it("compares origins ignoring a trailing slash or path in CLIENT_URL", () => {
    expect(isAllowedOrigin("https://app.cherry.example", "https://app.cherry.example/")).toBe(true);
  });
});
