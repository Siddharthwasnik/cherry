import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const PROD_BUILD_DIR = resolve("apps/web/.next");

describe("production build secret scan", () => {
  it("fails if SUPABASE_SECRET_KEY appears in build output", () => {
    const files = [
      "index.html",
      "server/pages/index.js",
      "server/app/layout.js",
    ];

    let foundSecret = false;
    let foundInFile = "";

    for (const file of files) {
      const filePath = resolve(PROD_BUILD_DIR, file);
      try {
        const content = readFileSync(filePath, "utf8");
        if (content.includes("SUPABASE_SECRET_KEY")) {
          foundSecret = true;
          foundInFile = file;
          break;
        }
      } catch {
        // File may not exist in all builds
      }
    }

    expect(foundSecret).toBe(false);
    if (foundSecret) {
      throw new Error(
        `SUPABASE_SECRET_KEY found in ${foundInFile} - secret values must not appear in production build output`,
      );
    }
  });
});
