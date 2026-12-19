import { z } from "zod";

export const HealthStatusSchema = z.enum(["ok", "degraded"]);
export const DatabaseStatusSchema = z.enum(["connected", "disconnected"]);

export const HealthResponseSchema = z.object({
  status: HealthStatusSchema,
  database: DatabaseStatusSchema,
  checkedAt: z.iso.datetime(),
});

export type HealthStatus = z.infer<typeof HealthStatusSchema>;
export type DatabaseStatus = z.infer<typeof DatabaseStatusSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
