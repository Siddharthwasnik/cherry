import { HealthResponseSchema, type HealthResponse } from "@cherry/shared";

const DEFAULT_API_URL = "http://localhost:5000/api/v1";

export function apiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiBaseUrl()}/health`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(
      `The API returned a non-JSON response (${response.status}).`,
    );
  }

  const parsed = HealthResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error("The API returned an unexpected health response.");
  }

  if (!response.ok) {
    throw new Error(
      parsed.data.database === "disconnected"
        ? "The API is running but cannot reach the database."
        : `The health check failed (${response.status}).`,
    );
  }

  return parsed.data;
}
