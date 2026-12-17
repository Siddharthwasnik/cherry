"use client";

import { History, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatTimestampInIST } from "@/lib/dates";
import { useRuleVersions } from "@/lib/hooks/use-eligibility";
import { describeRuleSummary } from "@/lib/rule-display";
import type { RuleVersion } from "@/types";

interface RuleVersionsCardProps {
  opportunityId: string;
  /** Opens the rule editor prefilled with the active rule (or blank). */
  onPublish: (activeRule: RuleVersion | null) => void;
}

export function RuleVersionsCard({ opportunityId, onPublish }: RuleVersionsCardProps) {
  const { data: rules, isLoading, isError, refetch } = useRuleVersions(opportunityId);

  const activeRule = rules?.find((rule) => rule.isActive) ?? rules?.[0] ?? null;

  return (
    <Card>
      <CardHeader
        title="Rule versions"
        description="Criteria are versioned per notification. Publishing a new version deactivates the current one."
        action={
          <Button
            size="sm"
            variant={rules && rules.length > 0 ? "outline" : "primary"}
            onClick={() => onPublish(activeRule)}
            disabled={isLoading || isError}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {rules && rules.length > 0 ? "New version" : "Add rule"}
          </Button>
        }
      />
      <CardBody>
        {isLoading ? (
          <div role="status" aria-live="polite" className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <span className="sr-only">Loading rule versions…</span>
          </div>
        ) : isError ? (
          <ErrorState
            title="We couldn't load rule versions."
            description="Check your connection and try again."
            onRetry={() => void refetch()}
          />
        ) : !rules || rules.length === 0 ? (
          <EmptyState
            title="No rule versions yet"
            description="Add the eligibility criteria from the official notification. Rules you have not verified keep results as Needs review."
            action={
              <Button size="sm" onClick={() => onPublish(null)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add eligibility rule
              </Button>
            }
          />
        ) : (
          <ol className="space-y-3">
            {rules.map((rule) => {
              const summary = describeRuleSummary(rule);
              return (
                <li
                  key={rule.id}
                  className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold">Version {rule.version}</span>
                      {rule.isActive ? (
                        <Badge tone="green">Active</Badge>
                      ) : (
                        <Badge tone="slate">Inactive</Badge>
                      )}
                      {rule.verifiedBy ? (
                        <Badge tone="blue">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          Verified
                        </Badge>
                      ) : (
                        <Badge tone="amber">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          Unverified
                        </Badge>
                      )}
                    </div>
                    <time
                      dateTime={rule.createdAt}
                      className="text-xs text-slate-500 dark:text-slate-400"
                    >
                      {formatTimestampInIST(rule.createdAt)}
                    </time>
                  </div>

                  <dl className="mt-2 space-y-1 text-xs">
                    <div className="flex flex-wrap gap-x-1.5">
                      <dt className="text-slate-500 dark:text-slate-400">Verified by:</dt>
                      <dd
                        className={
                          rule.verifiedBy
                            ? "break-all font-medium text-slate-700 dark:text-slate-300"
                            : "font-medium text-amber-700 dark:text-amber-400"
                        }
                      >
                        {rule.verifiedBy ?? "Not verified"}
                      </dd>
                    </div>
                    {rule.notificationRef ? (
                      <div className="flex flex-wrap gap-x-1.5">
                        <dt className="text-slate-500 dark:text-slate-400">Notification ref:</dt>
                        <dd className="break-words font-medium text-slate-700 dark:text-slate-300">
                          {rule.notificationRef}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {summary ? (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {summary}
                    </p>
                  ) : null}

                  {rule.notes ? (
                    <p className="mt-1.5 whitespace-pre-line border-t border-slate-100 pt-1.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <History className="mr-1 inline h-3 w-3 align-[-2px]" aria-hidden="true" />
                      {rule.notes}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
