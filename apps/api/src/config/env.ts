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
});

export type Env = z.infer<typeof EnvSchema> & {
  supabaseJwtIssuer: string;
};

function normalizeIssuer(value: string): string {
  return value.replace(/\/+$/, "");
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

  return {
    ...result.data,
    supabaseJwtIssuer: normalizeIssuer(issuer),
  };
}
