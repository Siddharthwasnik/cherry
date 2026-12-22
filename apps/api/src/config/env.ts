import { z } from "zod";

const postgresUrl = z
  .string()
  .min(1)
  .refine(
    (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
    "must be a PostgreSQL connection URL",
  );

export const exactOriginSchema = z
  .string()
  .min(1)
  .superRefine((value, ctx) => {
    if (value.includes("*")) {
      ctx.addIssue({
        code: "custom",
        message: "must be an exact origin without wildcards",
      });
      return;
    }

    let url: URL;
    try {
      url = new URL(value);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "must be a valid http(s) origin",
      });
      return;
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      ctx.addIssue({
        code: "custom",
        message: "must use http or https",
      });
      return;
    }

    if (url.origin !== value) {
      ctx.addIssue({
        code: "custom",
        message:
          "must be an exact origin without a path, trailing slash, query, fragment or credentials",
      });
    }
  });

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().max(65535).default(5000),
  DATABASE_URL: postgresUrl,
  DIRECT_URL: postgresUrl.optional(),
  CLIENT_URL: exactOriginSchema.default("http://localhost:3000"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  SUPABASE_URL: z.url().optional(),
  SUPABASE_JWKS_URL: z.url(),
  SUPABASE_JWT_ISSUER: z.url().optional(),
  SUPABASE_JWT_AUDIENCE: z.string().min(1).max(100).default("authenticated"),
  CORS_ORIGINS: z.string().optional(),
  REMINDER_EMAIL_API_KEY: z.string().min(1).optional(),
  REMINDER_EMAIL_FROM: z.string().min(1).optional(),
  REMINDER_SCHEDULER_ENABLED: z.enum(["true", "false"]).default("true"),
  REMINDER_SCHEDULER_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(3_600_000)
    .default(60_000),
  EXTRACTION_SCHEDULER_ENABLED: z.enum(["true", "false"]).default("false"),
  EXTRACTION_SCHEDULER_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(86_400_000)
    .default(60_000),
  GEMINI_API_KEY: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().min(1).optional(),
  ),
  EXTRACTION_MODEL: z.string().min(1).max(100).default("gemini-3.5-flash-lite"),
  EXTRACTION_PROMPT_VERSION: z.string().min(1).max(20).default("extraction-v1"),
  EXTRACTION_DAILY_COST_CAP_CENTS: z.coerce.number().int().min(0).default(500),
  EXTRACTION_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(3),
  EXTRACTION_RETRY_MIN_DELAY_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(86_400_000)
    .default(30_000),
  EXTRACTION_RETRY_MAX_DELAY_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(86_400_000)
    .default(86_400_000),
  EXTRACTION_FETCH_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120_000)
    .default(30_000),
  EXTRACTION_CACHE_TTL_DAYS: z.coerce
    .number()
    .int()
    .min(0)
    .max(365)
    .default(7),
  EXTRACTION_RATE_LIMIT_PER_MINUTE: z.coerce
    .number()
    .int()
    .min(1)
    .max(600)
    .default(10),
  EXTRACTION_MAX_PROMPT_CHARS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(200_000)
    .default(32_000),
  ALLOWED_HOSTS: z.string().optional(),
  COST_PER_EXTRACTION_CENTS: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema> & {
  supabaseJwtIssuer: string;
  corsOrigins: string[];
};

function normalizeIssuer(value: string): string {
  return value.replace(/\/+$/, "");
}

function parseCorsOrigins(
  raw: string | undefined,
  clientUrl: string,
): string[] {
  if (raw === undefined || raw.trim() === "") {
    return [clientUrl];
  }

  const candidates = raw.split(",").map((value) => value.trim());
  if (candidates.some((value) => value === "")) {
    throw new Error(
      "Invalid environment configuration: CORS_ORIGINS: must be a comma-separated list of exact origins",
    );
  }

  const origins: string[] = [];
  for (const candidate of candidates) {
    const parsed = exactOriginSchema.safeParse(candidate);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "invalid origin";
      throw new Error(`Invalid environment configuration: CORS_ORIGINS: ${message}`);
    }
    if (!origins.includes(parsed.data)) {
      origins.push(parsed.data);
    }
  }

  return origins;
}

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const issuer =
    result.data.SUPABASE_JWT_ISSUER ??
    (result.data.SUPABASE_URL
      ? `${normalizeIssuer(result.data.SUPABASE_URL)}/auth/v1`
      : undefined);

  if (!issuer) {
    throw new Error(
      "Invalid environment configuration: SUPABASE_JWT_ISSUER is required (or set SUPABASE_URL to derive it)",
    );
  }

  if (
    Boolean(result.data.REMINDER_EMAIL_API_KEY) !==
    Boolean(result.data.REMINDER_EMAIL_FROM)
  ) {
    throw new Error(
      "Invalid environment configuration: REMINDER_EMAIL_API_KEY and REMINDER_EMAIL_FROM must be set together",
    );
  }

  return {
    ...result.data,
    supabaseJwtIssuer: normalizeIssuer(issuer),
    corsOrigins: parseCorsOrigins(
      result.data.CORS_ORIGINS,
      result.data.CLIENT_URL,
    ),
  };
}
