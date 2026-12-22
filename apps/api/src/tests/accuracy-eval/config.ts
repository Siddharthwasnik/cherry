import { z } from "zod";

const coercedBoolean = z.preprocess((value) => {
  if (typeof value !== "string") {
    return value;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no" || normalized === "") {
    return false;
  }
  return value;
}, z.boolean());

export const EvaluationConfigSchema = z.object({
  liveEval: coercedBoolean.default(false),
  model: z.string().default("gemini-3.5-flash-lite"),
  promptVersion: z.string().default("extraction-v1"),
  maxRetries: z.number().default(3),
  retryMinDelayMs: z.number().default(30_000),
  retryMaxDelayMs: z.number().default(86_400_000),
  timeoutMs: z.number().default(30_000),
  dailyCapCents: z.number().default(500),
});

export type EvaluationConfig = z.infer<typeof EvaluationConfigSchema>;

export const defaultConfig: EvaluationConfig = {
  liveEval: false,
  model: "gemini-3.5-flash-lite",
  promptVersion: "extraction-v1",
  maxRetries: 3,
  retryMinDelayMs: 30_000,
  retryMaxDelayMs: 86_400_000,
  timeoutMs: 30_000,
  dailyCapCents: 500,
};
