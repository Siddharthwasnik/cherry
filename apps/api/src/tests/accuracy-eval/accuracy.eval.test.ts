import dotenv from "dotenv";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractWithGemini,
  GeminiExtractionError,
  verifyExtractionQuotes,
} from "../../lib/gemini.js";

async function extractWithRateLimitRetry(
  options: Parameters<typeof extractWithGemini>[0],
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await extractWithGemini(options);
    } catch (error) {
      if (
        error instanceof GeminiExtractionError &&
        (error.code === "RATE_LIMITED" || error.code === "NETWORK_ERROR") &&
        attempt < 3
      ) {
        const waitMs = Math.min(
          error.retryAfterMs ?? 3_000 * (attempt + 1),
          15_000,
        );
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      throw error;
    }
  }
  return extractWithGemini(options);
}

dotenv.config({ path: path.resolve(import.meta.dirname, "../../../../.env") });
dotenv.config({ path: path.resolve(import.meta.dirname, "../../../.env") });

const FIXTURES_DIR = path.join(import.meta.dirname, "fixtures");
const GROUND_TRUTH_DIR = FIXTURES_DIR;

interface GroundTruth {
  sourceUrl: string;
  expectedDates?: unknown[];
}

function loadHtmlFixture(slug: string): string {
  const fp = path.join(FIXTURES_DIR, `${slug}.html`);
  if (!fs.existsSync(fp)) {
    throw new Error(`Fixture not found: ${fp}`);
  }
  return fs.readFileSync(fp, "utf-8");
}

function loadGroundTruth(slug: string): GroundTruth {
  const gp = path.join(GROUND_TRUTH_DIR, `${slug}.ground-truth.json`);
  if (!fs.existsSync(gp)) {
    throw new Error(`Ground truth not found: ${gp}`);
  }
  const raw = fs.readFileSync(gp, "utf-8").replace(/^\uFEFF/, "");
  return JSON.parse(raw) as GroundTruth;
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

const FIXTURES = [
  "iitb-professor",
  "ssc-cgl",
  "simple-ext",
  "table-notif",
  "upanganwadinotif",
  "bsnl-notif",
  "rbse-notif",
  "univ-notif",
  "itcompany-notif",
  "mpsegnotif",
  "result-notif",
  "nodates-notif",
  "stacked-relaxation-notif",
  "table-heavy-notif",
  "single-date-notif",
  "cg-notif",
  "revised-only-notif",
  "univ-exam-notif",
  "confirmed-notif",
  "comprehensive-notif",
];

describe.skipIf(!process.env.GEMINI_API_KEY)(
  "Accuracy Evaluation - Phase 6 Extraction",
  () => {
    describe("per-fixture extraction", () => {
      for (const slug of FIXTURES) {
        it(
          `${slug}: should extract dates and verify quotes`,
          async () => {
            const html = loadHtmlFixture(slug);
            const gt = loadGroundTruth(slug);
            const text = htmlToPlainText(html);

            const extracted = await extractWithRateLimitRetry({
              apiKey: process.env.GEMINI_API_KEY!,
              model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
              promptVersion: "extraction-v1",
              sourceUrl: gt.sourceUrl,
              content: text,
              timeoutMs: 25_000,
            });

            const verification = verifyExtractionQuotes(
              extracted.result,
              text,
            );
            expect(verification.ok).toBe(true);

            const dates = extracted.result.dates;
            if ((gt.expectedDates?.length ?? 0) > 0) {
              expect(dates.length).toBeGreaterThan(0);
            } else {
              expect(dates.length).toBe(0);
            }
          },
          60_000,
        );
      }
    });
  },
);
