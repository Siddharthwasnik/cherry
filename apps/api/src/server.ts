import "dotenv/config";
import { createApp } from "./app.js";
import { createSupabaseTokenVerifier } from "./auth/token-verifier.js";
import { parseEnv } from "./config/env.js";
import { createPrismaClient } from "./lib/prisma.js";
import { createPrismaAccountRepository } from "./repositories/account.repository.js";
import { createPrismaEligibilityRepository } from "./repositories/eligibility.repository.js";
import { createPrismaProfileRepository } from "./repositories/profile.repository.js";
import { createPrismaRecruitmentRepository } from "./repositories/recruitment.repository.js";
import { createPrismaTrackerRepository } from "./repositories/tracker.repository.js";

const env = parseEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const app = createApp({
  health: prisma,
  auth: createSupabaseTokenVerifier({
    jwksUrl: env.SUPABASE_JWKS_URL,
    issuer: env.supabaseJwtIssuer,
    audience: env.SUPABASE_JWT_AUDIENCE,
  }),
  accounts: createPrismaAccountRepository(prisma),
  profiles: createPrismaProfileRepository(prisma),
  tracker: createPrismaTrackerRepository(prisma),
  recruitment: createPrismaRecruitmentRepository(prisma),
  eligibility: createPrismaEligibilityRepository(prisma),
  config: {
    corsOrigins: env.corsOrigins,
    trustProxy: env.TRUST_PROXY === "true",
  },
});

const server = app.listen(env.PORT, () => {
  process.stdout.write(
    `Cherry API listening on http://localhost:${env.PORT}\n`,
  );
});

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  process.stdout.write(`Received ${signal}, shutting down\n`);

  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });

  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
