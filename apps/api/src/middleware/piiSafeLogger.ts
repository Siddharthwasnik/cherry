import type { NextFunction, Request, Response } from "express";

/**
 * Request logger that is safe under DPDP Act 2023.
 *
 * Deliberately logs only method, path, status and duration:
 * - no request bodies (DOB, category, disability %, income live there)
 * - no query strings (search terms can contain personal identifiers)
 * - no headers (cookies / authorization tokens)
 */
export function piiSafeLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = process.hrtime.bigint();
  // Snapshot the path now, without the query string: Express rewrites
  // req.url/req.path while entering mounted routers, so reading it at
  // "finish" would log a truncated path.
  const path = req.originalUrl.split("?")[0];

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    console.info(`[api] ${req.method} ${path} ${res.statusCode} ${durationMs.toFixed(1)}ms`);
  });

  next();
}
