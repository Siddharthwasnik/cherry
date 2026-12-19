import type { HealthResponse } from "@cherry/shared";
import {
  pingDatabase,
  type HealthDatabase,
} from "../repositories/health.repository.js";

export async function checkHealth(db: HealthDatabase): Promise<HealthResponse> {
  const checkedAt = new Date().toISOString();

  try {
    await pingDatabase(db);
    return { status: "ok", database: "connected", checkedAt };
  } catch {
    return { status: "degraded", database: "disconnected", checkedAt };
  }
}
