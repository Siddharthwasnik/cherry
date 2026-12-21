import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const PROD_BUILD_DIR = resolve(import.meta.dirname, "../.next");
const FORBIDDEN_PATTERNS = [
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "DATABASE_URL",
  "DIRECT_URL",
];

function collectFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (/\.(js|mjs|html|json|txt)$/u.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe("production build secret scan", () => {
  it("fails if server secrets appear in web build output", () => {
    const files = [
      ...collectFiles(join(PROD_BUILD_DIR, "static")),
      ...collectFiles(join(PROD_BUILD_DIR, "server/app")),
    ];

    const leaks: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (content.includes(pattern)) {
          leaks.push(`${pattern} in ${file}`);
        }
      }
    }

    expect(leaks).toEqual([]);
  });
});
