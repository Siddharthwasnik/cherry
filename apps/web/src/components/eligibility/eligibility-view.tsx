"use client";

import { ArrowRight, ChevronDown, ShieldAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { EligibilityChecks } from "./eligibility-checks";
import {
  CategoryBadge,
  OpportunityStatusBadge,
  VerdictBadge,
} from "@/components/ui/badges";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  countCheckStatuses,
  describeCheckCounts,
  describeEffectiveAgeLimit,
  describeVerdict,
} from "@/lib/eligibility-display";
import { useEligibilityIndex } from "@/lib/hooks/use-eligibility";
import type { EligibilityIndexItem, EligibilityVerdict } from "@/types";

type VerdictTab = "all" | EligibilityVerdict;

const VERDICT_TABS: ReadonlyArray<{ value: VerdictTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "eligible", label: "Eligible" },
  { value: "not_eligible", label: "Not eligible" },
  { value: "needs_review", label: "Needs review" },
];

const TAB_EMPTY_COPY: Record<
  Exclude<VerdictTab, "all">,
  { title: string; description: string }
> = {
  eligible: {
    title: "No eligible opportunities yet",
    description:
      "When your profile meets every verified criterion for an opportunity, it will appear here.",
  },
  not_eligible: {
    title: "No ineligible opportunities",
    description:
      "None of your checked opportunities currently fail a verified criterion.",
  },
  needs_review: {
    title: "Nothing needs review",
    description: "Every checked opportunity has a final result from a verified rule.",
  },
};

const EMPTY_ITEMS: EligibilityIndexItem[] = [];

const PRIMARY_LINK_CLASSES =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-sm font-medium text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:bg-red-600 dark:hover:bg-red-700 dark:focus-visible:outline-red-400";

const OUTLINE_LINK_CLASSES =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

function PageHeading() {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Eligibility</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          Which tracked opportunities you meet, based on your profile and each
          notification&apos;s verified criteria.
        </p>
      </div>
      <Link href="/profile" className={OUTLINE_LINK_CLASSES}>
        <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
        Update profile
      </Link>
    </div>
  );
}

export function EligibilityView() {
  const { data, isLoading, isError, error, refetch } = useEligibilityIndex();
  const [tab, setTab] = useState<VerdictTab>("all");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (isLoading) {
    return <EligibilitySkeleton />;
  }

  if (isError && error instanceof ApiClientError && error.code === "PROFILE_REQUIRED") {
    return (
      <div className="space-y-6">
        <PageHeading />
        <Card>
          <CardBody>
            <EmptyState
              title="Complete your profile to see eligibility"
              description="Cherry checks each opportunity's age, education and category criteria against your profile. It only takes a minute, and your details stay private to your account."
              action={
                <Link href="/profile" className={PRIMARY_LINK_CLASSES}>
                  Complete profile
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              }
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeading />
        <ErrorState
          title="We couldn't check your eligibility."
          description="Check your connection and try again."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const items = data?.items ?? EMPTY_ITEMS;
  const counts: Record<VerdictTab, number> = {
    all: items.length,
    eligible: 0,
    not_eligible: 0,
    needs_review: 0,
  };
  for (const item of items) {
    counts[item.evaluation.verdict] += 1;
  }

  const visibleItems =
    tab === "all" ? items : items.filter((item) => item.evaluation.verdict === tab);

  const noRules =
    items.length > 0 && items.every((item) => item.activeRuleVersion === null);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % VERDICT_TABS.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + VERDICT_TABS.length) % VERDICT_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = VERDICT_TABS.length - 1;

    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = VERDICT_TABS[nextIndex];
    if (!nextTab) return;
    setTab(nextTab.value);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <div className="space-y-6">
      <PageHeading />

      {items.length === 0 ? (
        <EmptyState
          title="Nothing to check yet"
          description="Add an opportunity and its eligibility criteria, and Cherry will show here whether your profile meets them."
          action={
            <Link href="/opportunities" className={PRIMARY_LINK_CLASSES}>
              Go to opportunities
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          }
        />
      ) : (
        <>
          {noRules ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  None of your opportunities have eligibility criteria recorded yet. Add the
                  criteria from the official notification on each opportunity — results stay{" "}
                  <span className="font-semibold">Needs review</span> until a rule is verified.
                </p>
              </div>
              <Link
                href="/opportunities"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white/70 px-3 text-xs font-medium text-amber-900 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950"
              >
                Open opportunities
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : null}

          <div
            role="tablist"
            aria-label="Filter by verdict"
            className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            {VERDICT_TABS.map((option, index) => {
              const selected = tab === option.value;
              return (
                <button
                  key={option.value}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`eligibility-tab-${option.value}`}
                  aria-selected={selected}
                  aria-controls="eligibility-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setTab(option.value)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600",
                    selected
                      ? "bg-slate-900 text-white shadow-sm dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  )}
                >
                  {option.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                      selected
                        ? "bg-white/20 text-white dark:bg-slate-900/10 dark:text-slate-900"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    )}
                  >
                    {counts[option.value]}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            id="eligibility-panel"
            role="tabpanel"
            aria-labelledby={`eligibility-tab-${tab}`}
            className="space-y-4"
          >
            {visibleItems.length === 0 ? (
              <EmptyState
                title={tab === "all" ? "Nothing here yet" : TAB_EMPTY_COPY[tab].title}
                description={tab === "all" ? undefined : TAB_EMPTY_COPY[tab].description}
                action={
                  <button
                    type="button"
                    onClick={() => setTab("all")}
                    className={OUTLINE_LINK_CLASSES}
                  >
                    Show all opportunities
                  </button>
                }
              />
            ) : (
              <ul className="space-y-4">
                {visibleItems.map((item) => (
                  <li key={item.opportunity.id}>
                    <EligibilityCard item={item} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function EligibilityCard({ item }: { item: EligibilityIndexItem }) {
  const { opportunity, activeRuleVersion, evaluation } = item;
  const statusCounts = countCheckStatuses(evaluation.checks);
  const checkCount = evaluation.checks.length;
  const ageLimit = describeEffectiveAgeLimit(evaluation.effectiveAgeLimits);
  const hasAgeDetails = evaluation.ageOnCutoff !== null || ageLimit !== null;
  const hasRule = activeRuleVersion !== null;

  const opportunityHref = `/opportunities/${opportunity.id}`;

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <CategoryBadge category={opportunity.category} />
              <OpportunityStatusBadge status={opportunity.recruitmentStatus} />
            </div>
            <h2 className="mt-2 break-words text-base font-semibold">
              <Link
                href={opportunityHref}
                className="rounded-sm text-slate-900 hover:text-red-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-100 dark:hover:text-red-400"
              >
                {opportunity.title}
              </Link>
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              {opportunity.organization}
            </p>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <VerdictBadge verdict={evaluation.verdict} />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {hasRule ? `Rule version ${activeRuleVersion}` : "No rule yet"}
            </span>
          </div>
        </div>

        <p className="text-sm text-slate-700 dark:text-slate-300">
          {describeVerdict({
            verdict: evaluation.verdict,
            checks: evaluation.checks,
            activeRuleVersion,
          })}
        </p>

        {hasAgeDetails ? (
          <dl className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/30">
            {evaluation.ageOnCutoff !== null ? (
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Age as on cutoff date
                </dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {evaluation.ageOnCutoff} years
                </dd>
              </div>
            ) : null}
            {ageLimit ? (
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Effective age limit
                </dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {ageLimit}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        <details className="group rounded-lg border border-slate-200 dark:border-slate-800">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-200 dark:hover:bg-slate-800/50 [&::-webkit-details-marker]:hidden">
            <span>
              {checkCount} check{checkCount === 1 ? "" : "s"}
              {checkCount > 0 ? ` · ${describeCheckCounts(statusCounts)}` : ""}
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180 dark:text-slate-400"
              aria-hidden="true"
            />
          </summary>
          <div className="border-t border-slate-200 p-3 dark:border-slate-800">
            <EligibilityChecks checks={evaluation.checks} />
          </div>
        </details>

        <div className="flex justify-end">
          <Link href={opportunityHref} className={OUTLINE_LINK_CLASSES}>
            {hasRule ? "Open opportunity" : "Add eligibility rule"}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

function EligibilitySkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-8 w-32" />
      </div>
      <Skeleton className="h-11 w-full rounded-xl" />
      <div className="space-y-4">
        {[0, 1].map((card) => (
          <div
            key={card}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-5 w-56 max-w-full" />
                <Skeleton className="h-4 w-40" />
              </div>
              <Skeleton className="h-6 w-24" />
            </div>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>
      <span className="sr-only">Checking your eligibility…</span>
    </div>
  );
}
