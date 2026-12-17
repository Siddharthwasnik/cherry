"use client";

import {
  ArrowRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Plus,
  ShieldAlert,
  UserRoundCheck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { OpportunityFormDialog } from "@/components/opportunities/opportunity-form-dialog";
import {
  CategoryBadge,
  DateStatusBadge,
  EstimateBadge,
  OpportunityStatusBadge,
} from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import {
  buildEligibilityBreakdown,
  buildStatusBreakdown,
  countActiveOpportunities,
  dateChipParts,
  daysAwayTone,
  describeDaysAway,
  summarizeEligibilityBreakdown,
  type DaysAwayTone,
  type EligibilityBreakdownKey,
  type StatusBreakdownRow,
} from "@/lib/dashboard-display";
import { formatDisplayDate, formatTimestampInIST } from "@/lib/dates";
import { useDashboard } from "@/lib/hooks/use-dashboard";
import type { DashboardResponse, RecruitmentStatus } from "@/types";

const PRIMARY_LINK_CLASSES =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-medium text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:bg-red-500 dark:hover:bg-red-400 dark:focus-visible:outline-red-400";

const OUTLINE_BUTTON_LINK_CLASSES =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

const OUTLINE_SMALL_LINK_CLASSES =
  "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

const INLINE_LINK_CLASSES =
  "rounded-sm font-medium text-slate-900 hover:text-red-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-100 dark:hover:text-red-400 dark:focus-visible:outline-red-400";

const DAYS_AWAY_TONES: Record<DaysAwayTone, string> = {
  urgent: "font-semibold text-red-600 dark:text-red-400",
  soon: "font-medium text-amber-700 dark:text-amber-400",
  upcoming: "text-slate-600 dark:text-slate-400",
};

const ELIGIBILITY_BAR_CLASSES: Record<EligibilityBreakdownKey, string> = {
  eligible: "bg-emerald-500",
  not_eligible: "bg-red-500",
  needs_review: "bg-amber-500",
  unchecked: "bg-slate-300 dark:bg-slate-600",
};

const ELIGIBILITY_DOT_CLASSES: Record<EligibilityBreakdownKey, string> = {
  eligible: "bg-emerald-500",
  not_eligible: "bg-red-500",
  needs_review: "bg-amber-500",
  unchecked: "bg-slate-400 dark:bg-slate-500",
};

const STATUS_BAR_CLASSES: Record<RecruitmentStatus, string> = {
  upcoming: "bg-sky-500",
  open: "bg-emerald-500",
  closed: "bg-slate-400 dark:bg-slate-500",
  exam_scheduled: "bg-violet-500",
  result_awaited: "bg-amber-500",
  archived: "bg-slate-300 dark:bg-slate-600",
};

interface SummaryCard {
  key: string;
  label: string;
  value: number | string;
  hint: string;
  icon: LucideIcon;
  iconClasses: string;
}

export function DashboardView() {
  const { data, isLoading, isError, refetch } = useDashboard();
  const [createOpen, setCreateOpen] = useState(false);

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (isError || !data) {
    return (
      <div className="space-y-6">
        <PageHeading />
        <ErrorState
          title="We couldn't load your dashboard."
          description="Check your connection and try again."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const { summary, upcoming, recent, eligibility } = data;
  const createDialog = createOpen ? (
    <OpportunityFormDialog onClose={() => setCreateOpen(false)} />
  ) : null;

  if (summary.total === 0) {
    return (
      <div className="space-y-6">
        <PageHeading />
        <Card>
          <CardBody>
            <EmptyState
              title="Track your first opportunity"
              description="Add an exam or role you want to apply for. Cherry will then show upcoming deadlines, eligibility checks and status updates here."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add opportunity
                  </Button>
                  {eligibility.available ? (
                    <Link href="/opportunities" className={OUTLINE_BUTTON_LINK_CLASSES}>
                      Open opportunities
                    </Link>
                  ) : (
                    <Link href="/profile" className={OUTLINE_BUTTON_LINK_CLASSES}>
                      <UserRoundCheck className="h-4 w-4" aria-hidden="true" />
                      Complete profile
                    </Link>
                  )}
                </div>
              }
            />
          </CardBody>
        </Card>
        {createDialog}
      </div>
    );
  }

  const activeCount = countActiveOpportunities(summary.byStatus);
  const statusRows = buildStatusBreakdown(summary.byStatus, summary.total);
  const counts = eligibility.available ? eligibility.counts : null;

  const summaryCards: SummaryCard[] = [
    {
      key: "total",
      label: "Total opportunities",
      value: summary.total,
      hint: "Exams and roles tracked",
      icon: Briefcase,
      iconClasses: "bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400",
    },
    {
      key: "active",
      label: "Active opportunities",
      value: activeCount,
      hint: "Upcoming, open or exam scheduled",
      icon: CalendarClock,
      iconClasses: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400",
    },
    {
      key: "eligible",
      label: "Eligible",
      value: counts ? counts.eligible : "—",
      hint: counts ? "Meet every verified criterion" : "Complete profile to check",
      icon: CheckCircle2,
      iconClasses:
        "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400",
    },
    {
      key: "review",
      label: "Needs review",
      value: counts ? counts.needsReview : "—",
      hint: counts
        ? counts.unchecked > 0
          ? `${counts.unchecked} without an active rule`
          : "All opportunities have a rule"
        : "Complete profile to check",
      icon: ShieldAlert,
      iconClasses: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeading onAdd={() => setCreateOpen(true)} />

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <li key={card.key}>
              <Card className="h-full">
                <CardBody className="flex h-full flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {card.label}
                    </p>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                        card.iconClasses
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {card.value}
                  </p>
                  <p className="mt-auto text-xs text-slate-500 dark:text-slate-400">
                    {card.hint}
                  </p>
                </CardBody>
              </Card>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="space-y-6 lg:col-span-2">
          <UpcomingDeadlinesCard upcoming={upcoming} />
          <RecentUpdatesCard recent={recent} />
        </div>
        <div className="space-y-6">
          <EligibilityCard eligibility={eligibility} total={summary.total} />
          <StatusBreakdownCard rows={statusRows} total={summary.total} />
        </div>
      </div>

      {createDialog}
    </div>
  );
}

function PageHeading({ onAdd }: { onAdd?: () => void }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          Your deadlines, eligibility and recent updates at a glance.
        </p>
      </div>
      {onAdd ? (
        <Button onClick={onAdd}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New opportunity
        </Button>
      ) : null}
    </div>
  );
}

function UpcomingDeadlinesCard({
  upcoming,
}: {
  upcoming: DashboardResponse["upcoming"];
}) {
  return (
    <Card>
      <CardHeader
        title="Upcoming deadlines & exams"
        description="The next dates from your tracked opportunities."
        action={
          <Link href="/opportunities" className={OUTLINE_SMALL_LINK_CLASSES}>
            All opportunities
          </Link>
        }
      />
      {upcoming.length === 0 ? (
        <CardBody>
          <EmptyState
            title="No upcoming deadlines"
            description="Add important dates — application windows, exam dates and more — from an opportunity's page."
            action={
              <Link href="/opportunities" className={OUTLINE_SMALL_LINK_CLASSES}>
                Open opportunities
              </Link>
            }
          />
        </CardBody>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {upcoming.map((item) => {
            const chip = dateChipParts(item.dateValue);
            const tone = daysAwayTone(item.daysAway);
            return (
              <li key={item.id} className="flex items-center gap-3 px-5 py-3.5">
                {chip ? (
                  <time
                    dateTime={item.dateValue}
                    className="flex w-12 shrink-0 flex-col items-center rounded-lg border border-slate-200 bg-slate-50 py-1.5 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
                      {chip.month}
                    </span>
                    <span className="text-base font-bold leading-tight tabular-nums text-slate-900 dark:text-slate-100">
                      {chip.day}
                    </span>
                    <span className="text-[10px] leading-tight tabular-nums text-slate-500 dark:text-slate-400">
                      {chip.year}
                    </span>
                  </time>
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.label}
                    </p>
                    <DateStatusBadge status={item.status} isEstimate={item.isEstimate} />
                  </div>
                  <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">
                    <Link
                      href={`/opportunities/${item.opportunityId}`}
                      className={INLINE_LINK_CLASSES}
                    >
                      {item.opportunityTitle}
                    </Link>
                    <span> · {item.organization}</span>
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 text-right text-xs tabular-nums",
                    DAYS_AWAY_TONES[tone]
                  )}
                >
                  {describeDaysAway(item.daysAway)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function RecentUpdatesCard({ recent }: { recent: DashboardResponse["recent"] }) {
  return (
    <Card>
      <CardHeader
        title="Recent updates"
        description="Opportunities you added or changed most recently."
        action={
          <Link href="/opportunities" className={OUTLINE_SMALL_LINK_CLASSES}>
            View all
          </Link>
        }
      />
      {recent.length === 0 ? (
        <CardBody>
          <EmptyState
            title="No opportunities yet"
            description="Add an exam or role you are tracking to see it here."
            action={
              <Link href="/opportunities" className={OUTLINE_SMALL_LINK_CLASSES}>
                Open opportunities
              </Link>
            }
          />
        </CardBody>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {recent.map((opportunity) => {
            const deadline = opportunity.nextDeadline;
            const estimated =
              deadline !== null &&
              (deadline.isEstimate || deadline.status === "expected");
            return (
              <li key={opportunity.id} className="px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CategoryBadge category={opportunity.category} />
                  <OpportunityStatusBadge status={opportunity.recruitmentStatus} />
                </div>
                <p className="mt-1.5 text-sm font-medium">
                  <Link
                    href={`/opportunities/${opportunity.id}`}
                    className={INLINE_LINK_CLASSES}
                  >
                    {opportunity.title}
                  </Link>
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {opportunity.organization} · Updated{" "}
                  {formatTimestampInIST(opportunity.updatedAt)}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {deadline ? (
                    <>
                      <span>
                        Next deadline:{" "}
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {formatDisplayDate(deadline.dateValue)}
                        </span>
                      </span>
                      {estimated ? <EstimateBadge /> : null}
                    </>
                  ) : (
                    "No upcoming dates"
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function EligibilityCard({
  eligibility,
  total,
}: {
  eligibility: DashboardResponse["eligibility"];
  total: number;
}) {
  if (!eligibility.available) {
    return (
      <Card>
        <CardHeader title="Eligibility" description="Checks against your profile." />
        <CardBody>
          <EmptyState
            title="Complete your profile"
            description="Add your age, education and category details so Cherry can check each opportunity's verified criteria for you."
            action={
              <Link href="/profile" className={PRIMARY_LINK_CLASSES}>
                <UserRoundCheck className="h-4 w-4" aria-hidden="true" />
                Complete profile
              </Link>
            }
          />
        </CardBody>
      </Card>
    );
  }

  const rows = buildEligibilityBreakdown(eligibility.counts, total);
  const segments = rows.filter((row) => row.count > 0);

  return (
    <Card>
      <CardHeader
        title="Eligibility"
        description="Based on your profile and each active rule."
      />
      <CardBody className="space-y-4">
        {total > 0 ? (
          <>
            <div
              role="img"
              aria-label={summarizeEligibilityBreakdown(rows)}
              className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
            >
              {segments.map((row) => (
                <span
                  key={row.key}
                  className={cn("h-full", ELIGIBILITY_BAR_CLASSES[row.key])}
                  style={{ flexGrow: row.count, flexBasis: 0 }}
                />
              ))}
            </div>
            <ul className="space-y-2.5">
              {rows.map((row) => (
                <li
                  key={row.key}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-2.5 w-2.5 shrink-0 rounded-full",
                        ELIGIBILITY_DOT_CLASSES[row.key]
                      )}
                    />
                    {row.label}
                  </span>
                  <span className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {row.count}
                    </span>
                    <span className="w-9 text-right text-xs text-slate-500 dark:text-slate-400">
                      {row.percent}%
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Add an opportunity to start checking eligibility.
          </p>
        )}
      </CardBody>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          &ldquo;Without a rule&rdquo; means no eligibility criteria recorded yet.
        </p>
        <Link href="/eligibility" className={OUTLINE_SMALL_LINK_CLASSES}>
          Open eligibility
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}

function StatusBreakdownCard({
  rows,
  total,
}: {
  rows: StatusBreakdownRow[];
  total: number;
}) {
  return (
    <Card>
      <CardHeader
        title="By status"
        description="Where your tracked opportunities stand."
      />
      <CardBody>
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No opportunities to break down yet.
          </p>
        ) : (
          <ul className="space-y-3.5">
            {rows.map((row) => (
              <li key={row.status} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-slate-700 dark:text-slate-300">{row.label}</span>
                  <span className="tabular-nums text-slate-900 dark:text-slate-100">
                    <span className="font-semibold">{row.count}</span>
                    <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {row.percent}%
                    </span>
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${row.label} opportunities`}
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={row.count}
                  aria-valuetext={`${row.count} of ${total} (${row.percent}%)`}
                  className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                >
                  <div
                    className={cn(
                      "h-full min-w-[4px] rounded-full",
                      STATUS_BAR_CLASSES[row.status]
                    )}
                    style={{ width: `${(row.count / total) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <div
            key={card}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-8 rounded-lg" />
            </div>
            <Skeleton className="mt-3 h-7 w-12" />
            <Skeleton className="mt-2 h-3 w-32 max-w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="space-y-6 lg:col-span-2">
          {[0, 1].map((panel) => (
            <div
              key={panel}
              className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="space-y-1.5 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
              <div className="space-y-4 px-5 py-4">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center gap-3">
                    <Skeleton className="h-12 w-12 shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-40 max-w-full" />
                      <Skeleton className="h-3 w-56 max-w-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-6">
          {[0, 1].map((panel) => (
            <div
              key={panel}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-3 w-48 max-w-full" />
              <Skeleton className="h-2.5 w-full rounded-full" />
              {[0, 1, 2].map((row) => (
                <Skeleton key={row} className="h-4 w-full" />
              ))}
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading your dashboard…</span>
    </div>
  );
}
