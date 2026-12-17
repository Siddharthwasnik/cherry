"use client";

import { ArrowRight, ClipboardList, ShieldAlert, ShieldPlus } from "lucide-react";
import Link from "next/link";
import { EligibilityChecks } from "@/components/eligibility/eligibility-checks";
import { VerdictBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useEligibilityPreview } from "@/lib/hooks/use-eligibility";
import type { EligibilityEvaluation, EligibilityVerdict, RuleVersion } from "@/types";

const VERDICT_SUMMARIES: Record<EligibilityVerdict, string> = {
  eligible: "Your profile passes every verified criterion in the active rule.",
  not_eligible: "Your profile fails at least one verified criterion in the active rule.",
  needs_review:
    "Some criteria could not be confirmed automatically, so this result is a preview and needs manual review.",
};

const PROFILE_LINK_CLASSES =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-sm font-medium text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:bg-red-600 dark:hover:bg-red-700 dark:focus-visible:outline-red-400";

interface EligibilityPreviewCardProps {
  opportunityId: string;
  /** Opens the rule editor prefilled with the active rule (or blank). */
  onPublishRule: (activeRule: RuleVersion | null) => void;
}

export function EligibilityPreviewCard({
  opportunityId,
  onPublishRule,
}: EligibilityPreviewCardProps) {
  const { data, isLoading, isError, refetch } = useEligibilityPreview(opportunityId);

  return (
    <Card>
      <CardHeader
        title="Eligibility preview"
        description="Checked against your profile and this opportunity's active rule version."
      />
      <CardBody>
        {isLoading ? (
          <div role="status" aria-live="polite" className="space-y-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <span className="sr-only">Checking eligibility…</span>
          </div>
        ) : isError ? (
          <ErrorState
            title="We couldn't check eligibility."
            description="Check your connection and try again."
            onRetry={() => void refetch()}
          />
        ) : !data ? null : data.status === "profile_required" ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-slate-300 p-4 dark:border-slate-700">
            <div className="flex items-start gap-2.5">
              <ClipboardList
                className="mt-0.5 h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-semibold">Complete your profile to check eligibility</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Eligibility is calculated from your date of birth, degree, category and other
                  profile details. Your profile is private to your account.
                </p>
              </div>
            </div>
            <Link href="/profile" className={PROFILE_LINK_CLASSES}>
              Complete profile
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <EligibilityResult
            evaluation={data.data.evaluation}
            ruleVersion={data.data.ruleVersion}
            onPublishRule={onPublishRule}
          />
        )}
      </CardBody>
    </Card>
  );
}

function EligibilityResult({
  evaluation,
  ruleVersion,
  onPublishRule,
}: {
  evaluation: EligibilityEvaluation;
  ruleVersion: RuleVersion | null;
  onPublishRule: (activeRule: RuleVersion | null) => void;
}) {
  if (!ruleVersion) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <VerdictBadge verdict={evaluation.verdict} />
        </div>
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-slate-300 p-4 dark:border-slate-700">
          <div className="flex items-start gap-2.5">
            <ShieldPlus
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm font-semibold">No eligibility criteria recorded yet</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Add the age, education and other criteria from the official notification. Until a
                verified rule is published, eligibility stays as{" "}
                <span className="font-medium">Needs review</span>.
              </p>
            </div>
          </div>
          <Button size="sm" onClick={() => onPublishRule(null)}>
            <ShieldPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Add eligibility rule
          </Button>
        </div>
      </div>
    );
  }

  const { ageOnCutoff, effectiveAgeLimits } = evaluation;

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <VerdictBadge verdict={evaluation.verdict} />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Rule version {ruleVersion.version}
          </span>
        </div>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {VERDICT_SUMMARIES[evaluation.verdict]}
        </p>
      </div>

      {ageOnCutoff !== null || effectiveAgeLimits ? (
        <div className="flex flex-wrap gap-2 text-xs">
          {ageOnCutoff !== null ? (
            <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Age on cutoff: {ageOnCutoff}
            </span>
          ) : null}
          {effectiveAgeLimits ? (
            <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Age limit after relaxations: {effectiveAgeLimits.minAge ?? "any"}–
              {effectiveAgeLimits.maxAge ?? "any"}
            </span>
          ) : null}
        </div>
      ) : null}

      {ruleVersion.verifiedBy === null ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            This rule version has not been marked as verified against the official notification
            yet, so automatic results stay as Needs review. Publish a verified version once you
            have checked the notification.
          </p>
        </div>
      ) : null}

      <EligibilityChecks checks={evaluation.checks} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {ruleVersion.verifiedBy
            ? `Verified by ${ruleVersion.verifiedBy}`
            : "Not verified against the official notification"}
        </p>
        <Button variant="outline" size="sm" onClick={() => onPublishRule(ruleVersion)}>
          Publish new version
        </Button>
      </div>
    </div>
  );
}
