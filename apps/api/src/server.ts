import "dotenv/config";
import { createApp } from "./app.js";
import { createSupabaseTokenVerifier } from "./auth/token-verifier.js";
import { parseEnv } from "./config/env.js";
import { createPrismaClient } from "./lib/prisma.js";
import { createPrismaAccountRepository } from "./repositories/account.repository.js";
import { createPrismaEligibilityRepository } from "./repositories/eligibility.repository.js";
import { createPrismaProfileRepository } from "./repositories/profile.repository.js";
import { createPrismaRecruitmentRepository } from "./repositories/recruitment.repository.js";
import { createPrismaReminderRepository } from "./repositories/reminder.repository.js";
import { createPrismaTrackerRepository } from "./repositories/tracker.repository.js";
import { createReminderScheduler, createResendEmailSender } from "./services/reminder-delivery.js";
import { createExtractionsRouter } from "./routes/extractions.routes.js";
import { createRecommendationsRouter } from "./routes/recommendations.routes.js";
import { createExtractionScheduler } from "./lib/fetch-and-extract.js";

const env = parseEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const reminders = createPrismaReminderRepository(prisma);
const tokenVerifier = createSupabaseTokenVerifier({
  jwksUrl: env.SUPABASE_JWKS_URL,
  issuer: env.supabaseJwtIssuer,
  audience: env.SUPABASE_JWT_AUDIENCE,
});
const app = createApp({
  health: prisma,
  auth: tokenVerifier,
  accounts: createPrismaAccountRepository(prisma),
  profiles: createPrismaProfileRepository(prisma),
  tracker: createPrismaTrackerRepository(prisma),
  recruitment: createPrismaRecruitmentRepository(prisma),
  eligibility: createPrismaEligibilityRepository(prisma),
  reminders,
  extractions: createExtractionsRouter({ auth: tokenVerifier, prisma }),
  recommendations: createRecommendationsRouter({
    auth: tokenVerifier,
    prisma,
  }),
  config: {
    corsOrigins: env.corsOrigins,
    trustProxy: env.TRUST_PROXY === "true",
    clientUrl: env.CLIENT_URL,
  },
});

const reminderSender =
  env.REMINDER_EMAIL_API_KEY && env.REMINDER_EMAIL_FROM
    ? createResendEmailSender({
        apiKey: env.REMINDER_EMAIL_API_KEY,
        from: env.REMINDER_EMAIL_FROM,
      })
    : null;

const reminderScheduler =
  reminderSender && env.REMINDER_SCHEDULER_ENABLED === "true"
    ? createReminderScheduler({
        repository: reminders,
        sender: reminderSender,
        intervalMs: env.REMINDER_SCHEDULER_INTERVAL_MS,
        clientUrl: env.CLIENT_URL,
        onError: () => {
          process.stderr.write("Reminder scheduler run failed\n");
        },
      })
    : null;

if (env.REMINDER_SCHEDULER_ENABLED === "true" && !reminderScheduler) {
  process.stdout.write(
    "Reminder scheduler disabled: REMINDER_EMAIL_API_KEY and REMINDER_EMAIL_FROM are not configured\n",
  );
} else {
  reminderScheduler?.start();
}

const extractionScheduler =
  env.EXTRACTION_SCHEDULER_ENABLED === "true" && env.GEMINI_API_KEY
    ? createExtractionScheduler({
        prisma,
        intervalMs: env.EXTRACTION_SCHEDULER_INTERVAL_MS,
        onError: () => {
          process.stderr.write("Extraction scheduler run failed\n");
        },
      })
    : null;

if (env.EXTRACTION_SCHEDULER_ENABLED === "true" && !extractionScheduler) {
  process.stdout.write(
    "Extraction scheduler disabled: GEMINI_API_KEY is not configured\n",
  );
} else {
  extractionScheduler?.start();
}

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
  reminderScheduler?.stop();
  extractionScheduler?.stop();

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