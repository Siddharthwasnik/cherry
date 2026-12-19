import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { TokenVerifier } from "./auth/token-verifier.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { requestLogger } from "./middleware/request-logger.js";
import type { HealthDatabase } from "./repositories/health.repository.js";
import { healthRouter } from "./routes/health.routes.js";

export interface AppConfig {
  clientUrl: string;
  trustProxy: boolean;
}

export interface AppDependencies {
  health: HealthDatabase;
  auth: TokenVerifier;
  config: AppConfig;
}

export function createApp(dependencies: AppDependencies) {
  const { health, config } = dependencies;
  const app = express();

  app.disable("x-powered-by");

  if (config.trustProxy) {
    app.set("trust proxy", 1);
  }

  app.use(helmet());
  app.use(cors({ origin: config.clientUrl, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(requestLogger);
  app.use("/api/v1", healthRouter(health));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
