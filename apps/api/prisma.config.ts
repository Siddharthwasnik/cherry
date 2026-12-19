import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Prisma CLI commands (migrations, db execute) need a direct/session
    // connection; the API runtime uses the pooled DATABASE_URL instead.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
