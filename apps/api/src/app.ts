import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { originCheck } from "./middleware/originCheck";
import { piiSafeLogger } from "./middleware/piiSafeLogger";
import { ApiErrors } from "./utils/errors";
import { authRouter } from "./routes/auth.routes";
import { analyticsRouter } from "./routes/analytics.routes";
import { applicationRouter } from "./routes/applications.routes";
import { dashboardRouter } from "./routes/dashboard.routes";
import { eligibilityRouter } from "./routes/eligibility.routes";
import { opportunityRouter } from "./routes/opportunity.routes";
import { plannerRouter } from "./routes/planner.routes";
import { profileRouter } from "./routes/profile.routes";
import { storageRouter } from "./routes/storage.routes";
import { syllabusRouter } from "./routes/syllabus.routes";

export function createApp() {
  const app = express();

  app.set("trust proxy", env.TRUST_PROXY);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    })
  );
  app.use(piiSafeLogger);
  app.use(originCheck);
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/v1/health", (_req, res) => {
    res.json({ status: "ok", service: "cherry-api" });
  });

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/profile", profileRouter);
  app.use("/api/v1/opportunities", opportunityRouter);
  app.use("/api/v1/eligibility", eligibilityRouter);
  app.use("/api/v1/dashboard", dashboardRouter);
  app.use("/api/v1/syllabus", syllabusRouter);
  app.use("/api/v1/planner", plannerRouter);
  app.use("/api/v1/applications", applicationRouter);
  app.use("/api/v1/analytics", analyticsRouter);
  app.use("/api/v1/storage", storageRouter);

  app.use((_req, _res, next) => {
    next(ApiErrors.notFound("Route not found"));
  });

  app.use(errorHandler);
  return app;
}
