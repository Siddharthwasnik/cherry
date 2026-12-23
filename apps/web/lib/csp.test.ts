import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./csp";

describe("buildContentSecurityPolicy", () => {
  const production = buildContentSecurityPolicy({
    isDev: false,
    supabaseUrl: "https://kctsdobkjvtyvpvwnlll.supabase.co",
    apiUrl: "https://cherry-api-s7mv.onrender.com/api/v1",
  });

  it("allows static Next.js inline scripts without nonces", () => {
    expect(production).toContain("script-src 'self' 'unsafe-inline'");
    expect(production).not.toContain("nonce");
    expect(production).not.toContain("strict-dynamic");
    expect(production).not.toContain("__NONCE__");
    expect(production).not.toContain("'unsafe-eval'");
  });

  it("allows styles, images, and hardening directives", () => {
    expect(production).toContain("style-src 'self' 'unsafe-inline'");
    expect(production).toContain("img-src 'self' blob: data:");
    expect(production).toContain("font-src 'self'");
    expect(production).toContain("default-src 'self'");
    expect(production).toContain("object-src 'none'");
    expect(production).toContain("base-uri 'self'");
    expect(production).toContain("frame-ancestors 'none'");
    expect(production).toContain("form-action 'self'");
    expect(production).toContain("upgrade-insecure-requests");
  });

  it("allows auth and API origins in connect-src", () => {
    expect(production).toContain(
      "connect-src 'self' https://kctsdobkjvtyvpvwnlll.supabase.co https://cherry-api-s7mv.onrender.com",
    );
  });

  it("allows dev eval and websocket connections without upgrading insecure requests", () => {
    const dev = buildContentSecurityPolicy({
      isDev: true,
      supabaseUrl: "http://127.0.0.1:54321",
      apiUrl: "http://localhost:5000/api/v1",
    });

    expect(dev).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(dev).toContain(
      "connect-src 'self' http://127.0.0.1:54321 http://localhost:5000 ws: wss:",
    );
    expect(dev).not.toContain("upgrade-insecure-requests");
  });

  it("ignores missing or non-http URLs", () => {
    const csp = buildContentSecurityPolicy({
      isDev: false,
      supabaseUrl: "javascript:alert(1)",
      apiUrl: "not a url",
    });

    expect(csp).toContain("connect-src 'self';");
  });
});
