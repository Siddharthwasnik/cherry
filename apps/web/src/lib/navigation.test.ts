import { describe, expect, it } from "vitest";
import { safeNextPath } from "./navigation";

describe("safeNextPath", () => {
  it("keeps internal relative paths", () => {
    expect(safeNextPath("/opportunities/abc")).toBe("/opportunities/abc");
    expect(safeNextPath("/eligibility?tab=eligible")).toBe("/eligibility?tab=eligible");
  });

  it("falls back to the dashboard for missing or unsafe values", () => {
    for (const value of [
      null,
      undefined,
      "",
      "https://evil.example",
      "//evil.example/path",
      "/\\evil.example",
      "javascript:alert(1)",
      "dashboard",
    ]) {
      expect(safeNextPath(value)).toBe("/dashboard");
    }
  });
});
