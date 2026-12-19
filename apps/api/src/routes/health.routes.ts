import { HealthResponseSchema } from "@cherry/shared";
import { Router } from "express";
import type { HealthDatabase } from "../repositories/health.repository.js";
import { checkHealth } from "../services/health.service.js";

export function healthRouter(db: HealthDatabase): Router {
  const router = Router();

  router.get("/health", async (_req, res) => {
    const result = await checkHealth(db);
    const body = HealthResponseSchema.parse(result);

    res.status(body.status === "ok" ? 200 : 503).json(body);
  });

  return router;
}
