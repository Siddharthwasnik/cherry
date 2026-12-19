import type { RequestHandler } from "express";

/**
 * Logs method, path (without query string), status and duration only.
 * Request bodies, headers and query strings are deliberately never logged.
 */
export const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = performance.now();

  res.on("finish", () => {
    const durationMs = Math.round(performance.now() - startedAt);
    const path = req.originalUrl.split("?")[0] ?? req.path;
    process.stdout.write(
      `${req.method} ${path} ${res.statusCode} ${durationMs}ms\n`,
    );
  });

  next();
};
