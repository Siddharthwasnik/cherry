import cors, { type CorsOptions } from "cors";
import express, { type Router } from "express";
import helmet from "helmet";
import type { TokenVerifier } from "./auth/token-verifier.js";
import {
  createRateLimiters,
  type RateLimitOverrides,
} from "./config/rate-limit.js";
import { ApiError } from "./errors/api-error.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { requestLogger } from "./middleware/request-logger.js";
import type { AccountRepository } from "./repositories/account.repository.js";
import type { EligibilityRepository } from "./repositories/eligibility.repository.js";
import type { HealthDatabase } from "./repositories/health.repository.js";
import type { ProfileRepository } from "./repositories/profile.repository.js";
import type { RecruitmentRepository } from "./repositories/recruitment.repository.js";
import type { ReminderRepository } from "./repositories/reminder.repository.js";
import type { TrackerRepository } from "./repositories/tracker.repository.js";
import { adminRecruitmentRouter } from "./routes/admin-recruitment.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { meRouter } from "./routes/me.routes.js";
import { notificationsRouter } from "./routes/notifications.routes.js";
import { recruitmentRouter } from "./routes/recruitment.routes.js";
import { remindersRouter } from "./routes/reminders.routes.js";

export interface AppConfig {
  corsOrigins: readonly string[];
  trustProxy: boolean;
  clientUrl?: string | undefined;
  rateLimits?: RateLimitOverrides;
}

export interface AppDependencies {
  health: HealthDatabase;
  auth: TokenVerifier;
  accounts: AccountRepository;
  profiles?: ProfileRepository;
  tracker?: TrackerRepository;
  recruitment?: RecruitmentRepository;
  eligibility?: EligibilityRepository;
  reminders?: ReminderRepository;
  extractions?: Router;
  recommendations?: Router;
  config: AppConfig;
}

function createCorsOptions(allowedOrigins: readonly string[]): CorsOptions {
  return {
    credentials: true,
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new ApiError(403, "FORBIDDEN", "Origin not allowed"));
    },
  };
}

export function createApp(dependencies: AppDependencies) {
  const {
    health,
    auth,
    accounts,
    profiles,
    tracker,
    recruitment,
    eligibility,
    reminders,
    extractions,
    recommendations,
    config,
  } = dependencies;
  const app = express();
  const limiters = createRateLimiters(config.rateLimits);

  app.disable("x-powered-by");

  if (config.trustProxy) {
    app.set("trust proxy", 1);
  }

  app.use(helmet());
  app.use(cors(createCorsOptions(config.corsOrigins)));
  app.use(requestLogger);
  // Health checks (including Render's platform health checker) must not be
  // subject to the global API rate limit.
  app.use("/api/v1", healthRouter(health));
  app.use(limiters.global);
  app.use(express.json({ limit: "100kb" }));
  app.use(
    "/api/v1/me",
    meRouter({
      auth,
      accounts,
      profiles,
      tracker,
      consentLimiter: limiters.consent,
      exportLimiter: limiters.export,
      deleteLimiter: limiters.delete,
    }),
  );
  if (recruitment) {
    app.use(
      "/api/v1/recruitment",
      recruitmentRouter(recruitment, {
        ...(config.clientUrl ? { clientUrl: config.clientUrl } : {}),
      }),
    );
    app.use(
      "/api/v1/admin",
      adminRecruitmentRouter(auth, recruitment, eligibility, reminders),
    );
  }
  if (reminders) {
    app.use(
      "/api/v1/reminders",
      remindersRouter({
        auth,
        accounts,
        reminders,
        ...(config.clientUrl ? { clientUrl: config.clientUrl } : {}),
      }),
    );
  }
  if (eligibility && profiles) {
    app.use(
      "/api/v1/notifications",
      notificationsRouter({ auth, eligibility, profiles, accounts }),
    );
  }
  if (extractions) {
    app.use("/api/v1", extractions);
  }
  if (recommendations) {
    app.use("/api/v1/recommendations", recommendations);
  }
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
