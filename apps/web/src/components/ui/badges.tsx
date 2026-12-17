import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import {
  CHECK_STATUS_LABELS,
  DATE_STATUS_LABELS,
  ELIGIBILITY_VERDICT_LABELS,
  OPPORTUNITY_CATEGORY_LABELS,
  RECRUITMENT_STATUS_LABELS,
} from "@/lib/constants";
import type {
  EligibilityCheck,
  EligibilityVerdict,
  OpportunityCategory,
  RecruitmentStatus,
} from "@/types";
import type { DateStatus } from "@cherry/shared";

type BadgeTone = "slate" | "red" | "amber" | "green" | "blue" | "purple";

const TONE_CLASSES: Record<BadgeTone, string> = {
  slate:
    "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  red: "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300",
  amber:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
  green:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300",
  blue: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300",
  purple:
    "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/50 dark:text-violet-300",
};

export function Badge({
  tone = "slate",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

const STATUS_TONES: Record<RecruitmentStatus, BadgeTone> = {
  upcoming: "blue",
  open: "green",
  closed: "slate",
  exam_scheduled: "purple",
  result_awaited: "amber",
  archived: "slate",
};

export function OpportunityStatusBadge({ status }: { status: RecruitmentStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{RECRUITMENT_STATUS_LABELS[status]}</Badge>;
}

export function CategoryBadge({ category }: { category: OpportunityCategory }) {
  return <Badge tone="slate">{OPPORTUNITY_CATEGORY_LABELS[category]}</Badge>;
}

/** Always rendered alongside any `expected` date so estimates are never mistaken for confirmed dates. */
export function EstimateBadge() {
  return <Badge tone="amber">Estimate</Badge>;
}

const DATE_STATUS_TONES: Record<DateStatus, BadgeTone> = {
  expected: "amber",
  announced: "blue",
  confirmed: "green",
  revised: "purple",
};

export function DateStatusBadge({
  status,
  isEstimate,
}: {
  status: DateStatus;
  isEstimate?: boolean;
}) {
  const estimated = isEstimate === true || status === "expected";

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge tone={DATE_STATUS_TONES[status]}>{DATE_STATUS_LABELS[status]}</Badge>
      {estimated ? <EstimateBadge /> : null}
    </span>
  );
}

const VERDICT_TONES: Record<EligibilityVerdict, BadgeTone> = {
  eligible: "green",
  not_eligible: "red",
  needs_review: "amber",
};

export function VerdictBadge({ verdict }: { verdict: EligibilityVerdict }) {
  return <Badge tone={VERDICT_TONES[verdict]}>{ELIGIBILITY_VERDICT_LABELS[verdict]}</Badge>;
}

const CHECK_TONES: Record<EligibilityCheck["status"], BadgeTone> = {
  pass: "green",
  fail: "red",
  unverified: "amber",
};

export function CheckStatusBadge({ status }: { status: EligibilityCheck["status"] }) {
  return <Badge tone={CHECK_TONES[status]}>{CHECK_STATUS_LABELS[status]}</Badge>;
}
