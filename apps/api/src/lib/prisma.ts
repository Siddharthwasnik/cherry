import { PrismaClient } from "@prisma/client";
import { env } from "../config/env";

// Reuse a single client across hot reloads in development to avoid exhausting
// the connection pool.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    // "query" logging is deliberately excluded: query params can contain
    // sensitive profile fields (DOB, category, disability, income).
    log: env.isProd ? ["error"] : ["warn", "error"],
  });

if (!env.isProd) {
  globalForPrisma.prisma = prisma;
}
