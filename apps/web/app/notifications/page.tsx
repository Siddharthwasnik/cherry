"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { listNotifications } from "@/lib/api";

export default function NotificationsPage() {
  const query = useQuery({
    queryKey: ["recruitment-notifications"],
    queryFn: listNotifications,
  });

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <header>
        <h1 className="text-xl font-semibold text-neutral-900">
          Recruitment Notifications
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Verified recruitment notifications, source documents, and key dates.
          Expected dates are always labeled as estimates.
        </p>
      </header>

      {query.isPending ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading notifications...
        </div>
      ) : query.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
        >
          {query.error.message}
        </div>
      ) : query.data.items.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          No recruitment notifications published yet.
        </div>
      ) : (
        <ul className="space-y-3">
          {query.data.items.map((item) => (
            <li
              key={item.id}
              className="rounded-xl border border-neutral-200 bg-white p-5 transition-colors hover:border-neutral-300"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link
                    href={`/notifications/${item.id}`}
                    className="text-base font-semibold text-neutral-900 underline-offset-2 hover:underline"
                  >
                    {item.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-neutral-600">
                    {item.organisationName ? `${item.organisationName} · ` : ""}
                    {item.examName ?? ""}
                    {item.advtNumber ? ` · Advt: ${item.advtNumber}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-neutral-700">
                    Rev {item.currentRevisionNumber}
                  </span>
                  {item.isVerified ? (
                    <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-900">
                      Verified
                    </span>
                  ) : (
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                      Unverified
                    </span>
                  )}
                </div>
              </div>

              {item.nextDate ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-neutral-700">
                  <span>
                    {item.nextDate.label}:{" "}
                    <span className="font-medium text-neutral-900">
                      {item.nextDate.dateValue ?? "TBA"}
                    </span>
                  </span>
                  {item.nextDate.isEstimate ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">
                      Expected (Estimate)
                    </span>
                  ) : (
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700">
                      {item.nextDate.status}
                    </span>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
