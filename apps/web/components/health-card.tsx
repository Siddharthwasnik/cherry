"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchHealth } from "@/lib/api";

export function HealthCard() {
  const query = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    retry: false,
  });

  if (query.isPending) {
    return (
      <section
        aria-live="polite"
        className="rounded-xl border border-neutral-200 bg-white p-6"
      >
        <h2 className="text-base font-semibold">Checking the API…</h2>
        <p className="mt-2 text-sm text-neutral-600">
          Loading the latest health status.
        </p>
      </section>
    );
  }

  if (query.isError) {
    return (
      <section
        aria-live="polite"
        className="rounded-xl border border-red-200 bg-red-50 p-6"
      >
        <h2 className="text-base font-semibold text-red-900">
          Health check failed
        </h2>
        <p className="mt-2 text-sm text-red-800">
          {query.error instanceof Error
            ? query.error.message
            : "An unknown error occurred."}
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className="mt-4 rounded-md bg-red-900 px-3 py-2 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 disabled:opacity-60"
        >
          {query.isFetching ? "Retrying…" : "Try again"}
        </button>
      </section>
    );
  }

  const connected = query.data.status === "ok";

  return (
    <section
      aria-live="polite"
      className={`rounded-xl border p-6 ${
        connected
          ? "border-emerald-200 bg-emerald-50"
          : "border-amber-200 bg-amber-50"
      }`}
    >
      <h2
        className={`text-base font-semibold ${
          connected ? "text-emerald-900" : "text-amber-900"
        }`}
      >
        {connected ? "API and database are connected" : "Database is unreachable"}
      </h2>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-neutral-600">API status</dt>
        <dd className="font-medium">{query.data.status}</dd>
        <dt className="text-neutral-600">Database</dt>
        <dd className="font-medium">{query.data.database}</dd>
        <dt className="text-neutral-600">Checked at</dt>
        <dd className="font-medium">
          <time dateTime={query.data.checkedAt}>
            {new Date(query.data.checkedAt).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}
          </time>
        </dd>
      </dl>
    </section>
  );
}
