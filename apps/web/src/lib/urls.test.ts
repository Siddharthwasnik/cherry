import { describe, expect, it } from "vitest";
import { safeHttpUrl } from "./urls";

describe("safeHttpUrl", () => {
  it("keeps absolute http and https URLs", () => {
    expect(safeHttpUrl("https://upsc.gov.in/apply")).toBe("https://upsc.gov.in/apply");
    expect(safeHttpUrl("http://example.com/notification.pdf")).toBe(
      "http://example.com/notification.pdf"
    );
  });

  it("rejects missing values, non-web schemes and malformed input", () => {
    for (const value of [
      null,
      undefined,
      "",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "mailto:someone@example.com",
      "ftp://example.com/file",
      "not a url",
      "/relative/path",
    ]) {
      expect(safeHttpUrl(value)).toBeNull();
    }
  });
});
