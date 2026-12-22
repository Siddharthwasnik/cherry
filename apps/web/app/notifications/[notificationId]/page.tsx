"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { EligibilityCard } from "@/components/eligibility-card";
import { ReminderCard } from "@/components/reminder-card";
import { getNotification } from "@/lib/api";

export default function NotificationDetailPage() {
  const params = useParams<{ notificationId: string }>();
  const notificationId = params.notificationId;

  const query = useQuery({
    queryKey: ["recruitment-notification", notificationId],
    queryFn: () => getNotification(notificationId),
    enabled: Boolean(notificationId),
  });

  if (query.isPending) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading notification...
        </div>
      </main>
    );
  }

  if (query.isError) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
        >
          {query.error.message}
        </div>
      </main>
    );
  }

  const notif = query.data.notification;
  const currentRev = notif.revisions.find(
    (r) => r.revisionNumber === notif.currentRevisionNumber,
  );

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <div>
        <Link
          href="/notifications"
          className="text-sm text-neutral-600 underline underline-offset-2 hover:text-neutral-900"
        >
          &larr; All notifications
        </Link>
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">
              {notif.title}
            </h1>
            <p className="mt-1 text-xs text-neutral-600">
              {notif.organisationName ? `${notif.organisationName} · ` : ""}
              {notif.examName ?? ""}
              {notif.advtNumber ? ` · Advt: ${notif.advtNumber}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-neutral-700">
              Rev {notif.currentRevisionNumber}
            </span>
            {notif.isVerified ? (
              <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-900">
                Verified
              </span>
            ) : (
              <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                Pending verification
              </span>
            )}
          </div>
        </div>

        {currentRev?.summary ? (
          <p className="mt-4 text-sm leading-6 text-neutral-700">
            {currentRev.summary}
          </p>
        ) : null}

        {currentRev?.rulesSummary ? (
          <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm text-neutral-700">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Rules summary
            </p>
            <p className="mt-1">{currentRev.rulesSummary}</p>
          </div>
        ) : null}
      </section>

      <EligibilityCard notificationId={notificationId} />

      <ReminderCard
        notificationId={notificationId}
        examId={notif.examId}
      />

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <h2 className="text-base font-semibold text-neutral-900">
          Recruitment dates
        </h2>
        {notif.dates.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">No dates recorded.</p>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-200">
            {notif.dates.map((d) => (
              <li key={d.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-neutral-900">
                    {d.label}
                  </span>
                  <span className="font-mono text-xs text-neutral-900">
                    {d.dateValue ?? "TBA"}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                  {d.isEstimate ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">
                      Expected (Estimate)
                    </span>
                  ) : (
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700">
                      {d.status}
                    </span>
                  )}
                  <span>
                    {d.verifiedBy ? `Verified by ${d.verifiedBy}` : "Unverified"}
                  </span>
                  {d.source ? <span>· Source: {d.source}</span> : null}
                  {d.sourceDocumentId ? (
                    <span>· Linked doc: {d.sourceDocumentId.slice(0, 8)}</span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <h2 className="text-base font-semibold text-neutral-900">
          Source documents
        </h2>
        {notif.sourceDocuments.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">
            No source documents linked yet.
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {notif.sourceDocuments.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs uppercase text-neutral-700">
                  {doc.documentType}
                </span>
                <a
                  href={doc.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-neutral-900 underline underline-offset-2"
                >
                  {doc.title}
                </a>
                <span className="text-xs text-neutral-500">
                  Fetched {doc.fetchedAt.slice(0, 10)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <h2 className="text-base font-semibold text-neutral-900">
          Revision history
        </h2>
        <ul className="mt-3 divide-y divide-neutral-200 text-sm">
          {notif.revisions.map((rev) => (
            <li key={rev.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-neutral-900">
                  Revision {rev.revisionNumber}: {rev.title}
                </span>
                <span className="text-xs text-neutral-600">
                  {rev.isVerified ? "Verified" : "Unverified"} ·{" "}
                  {rev.createdAt.slice(0, 10)}
                </span>
              </div>
              {rev.summary ? (
                <p className="mt-1 text-xs text-neutral-600">{rev.summary}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
