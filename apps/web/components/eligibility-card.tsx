"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ApiClientError, checkEligibility } from "@/lib/api";
import { useSession } from "@/lib/use-session";

const statusStyles: Record<string, string> = {
  eligible: "bg-emerald-100 text-emerald-900",
  not_eligible: "bg-red-100 text-red-900",
  cannot_determine: "bg-amber-100 text-amber-900",
};

const statusLabels: Record<string, string> = {
  eligible: "Eligible",
  not_eligible: "Not Eligible",
  cannot_determine: "Cannot Determine",
};

const reasonStyles: Record<string, string> = {
  pass: "bg-emerald-50 text-emerald-800",
  fail: "bg-red-50 text-red-800",
  cannot_determine: "bg-amber-50 text-amber-800",
};

const reasonLabels: Record<string, string> = {
  pass: "Pass",
  fail: "Fail",
  cannot_determine: "Needs info",
};

export function EligibilityCard({
  notificationId,
}: {
  notificationId: string;
}) {
  const session = useSession();

  const query = useQuery({
    queryKey: ["eligibility", notificationId, session.accessToken],
    queryFn: () => checkEligibility(session.accessToken!, notificationId),
    enabled: Boolean(session.accessToken) && Boolean(notificationId),
    retry: false,
  });

  return (
    <section
      aria-label="Eligibility check"
      className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">
            Eligibility check
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            Evaluated against the published rule version and your profile, as
            on the notification cutoff date.
          </p>
        </div>
        {session.accessToken ? (
          <button
            type="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-60"
          >
            {query.isFetching ? "Checking..." : "Re-check"}
          </button>
        ) : null}
      </div>

      {session.loading ? (
        <p className="mt-4 text-sm text-neutral-600">Loading session...</p>
      ) : !session.accessToken ? (
        <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700">
          <p>Sign in to check your eligibility against this notification.</p>
          <Link
            href="/login"
            className="mt-3 inline-block rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white"
          >
            Sign in
          </Link>
        </div>
      ) : query.isPending ? (
        <p className="mt-4 text-sm text-neutral-600">
          Checking eligibility...
        </p>
      ) : query.isError ? (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {query.error instanceof ApiClientError &&
          query.error.code === "CONSENT_REQUIRED" ? (
            <>
              <p>
                DPDP consent is required before your profile can be used for an
                eligibility check.
              </p>
              <Link
                href="/profile"
                className="mt-2 inline-block font-medium underline underline-offset-2"
              >
                Manage consent and profile
              </Link>
            </>
          ) : (
            <p>{query.error.message}</p>
          )}
        </div>
      ) : (
        <EligibilityResultView result={query.data.result} />
      )}
    </section>
  );
}

function EligibilityResultView({
  result,
}: {
  result: {
    status: string;
    ruleVersionNumber: number | null;
    cutoffDate: string | null;
    decidingRule: string;
    reasons: Array<{ criterion: string; status: string; message: string }>;
  };
}) {
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            statusStyles[result.status] ?? "bg-neutral-100 text-neutral-800"
          }`}
        >
          {statusLabels[result.status] ?? result.status}
        </span>
        <span className="text-xs text-neutral-600">
          {result.ruleVersionNumber
            ? `Rule v${result.ruleVersionNumber}`
            : "No rule version"}
          {result.cutoffDate ? ` · Cutoff ${result.cutoffDate}` : ""}
        </span>
      </div>

      <p className="text-xs text-neutral-600">
        Deciding rule:{" "}
        <span className="font-mono text-neutral-900">
          {result.decidingRule}
        </span>
      </p>

      {result.status === "cannot_determine" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Some information is missing or unconfirmed in the rule or your
          profile, so Cherry will not guess.{" "}
          <Link
            href="/profile"
            className="font-medium underline underline-offset-2"
          >
            Review your profile
          </Link>
        </div>
      ) : null}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Rule-by-rule breakdown
        </h3>
        {result.reasons.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">
            No criteria were recorded for this rule version.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {result.reasons.map((reason, index) => (
              <li
                key={`${reason.criterion}-${index}`}
                className="rounded-lg border border-neutral-200 p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-neutral-800">
                    {reason.criterion}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      reasonStyles[reason.status] ??
                      "bg-neutral-100 text-neutral-700"
                    }`}
                  >
                    {reasonLabels[reason.status] ?? reason.status}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-5 text-neutral-700">
                  {reason.message}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
