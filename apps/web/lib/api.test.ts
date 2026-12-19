import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchHealth } from "./api";

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

afterEach(() => {
  vi.unstubAllGlobals();

  if (originalApiUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_URL;
  } else {
    process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  }
});

function mockFetch(response: {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("fetchHealth", () => {
  it("returns a parsed connected response", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://api.test/api/v1";
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          status: "ok",
          database: "connected",
          checkedAt: "2026-12-19T10:00:00.000Z",
        }),
    });

    await expect(fetchHealth()).resolves.toEqual({
      status: "ok",
      database: "connected",
      checkedAt: "2026-12-19T10:00:00.000Z",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://api.test/api/v1/health",
      expect.anything(),
    );
  });

  it("throws a helpful error when the database is disconnected", async () => {
    mockFetch({
      ok: false,
      status: 503,
      json: () =>
        Promise.resolve({
          status: "degraded",
          database: "disconnected",
          checkedAt: "2026-12-19T10:00:00.000Z",
        }),
    });

    await expect(fetchHealth()).rejects.toThrow(/cannot reach the database/i);
  });

  it("rejects an unexpected response shape", async () => {
    mockFetch({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ status: "ok" }),
    });

    await expect(fetchHealth()).rejects.toThrow(/unexpected health response/i);
  });

  it("rejects a non-JSON response", async () => {
    mockFetch({
      ok: false,
      status: 502,
      json: () => Promise.reject(new SyntaxError("bad json")),
    });

    await expect(fetchHealth()).rejects.toThrow(/non-JSON response/i);
  });
});
