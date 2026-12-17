"use client";

import {
  ArrowLeft,
  ExternalLink,
  FileText,
  Globe,
  Pencil,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DeadlineIndicator } from "./deadline-indicator";
import { EligibilityPreviewCard } from "./eligibility-preview-card";
import { OpportunityDatesCard } from "./opportunity-dates-card";
import { OpportunityFormDialog } from "./opportunity-form-dialog";
import { RuleEditorDialog } from "./rule-editor-dialog";
import { RuleVersionsCard } from "./rule-versions-card";
import { CategoryBadge, OpportunityStatusBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatTimestampInIST } from "@/lib/dates";
import { apiErrorMessage } from "@/lib/forms";
import { useDeleteOpportunity, useOpportunity } from "@/lib/hooks/use-opportunities";
import { safeHttpUrl } from "@/lib/urls";
import type { Opportunity, RuleVersion } from "@/types";

const BACK_LINK_CLASSES =
  "inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-400 dark:hover:text-slate-100";

const OFFICIAL_LINK_CLASSES =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

interface OfficialLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

function officialLinksOf(opportunity: Opportunity): OfficialLink[] {
  const candidates: Array<{ value: string | null; label: string; icon: LucideIcon }> = [
    { value: opportunity.officialNotificationPdf, label: "Notification PDF", icon: FileText },
    { value: opportunity.officialApplicationUrl, label: "Application portal", icon: ExternalLink },
    { value: opportunity.officialWebsite, label: "Official website", icon: Globe },
  ];

  const links: OfficialLink[] = [];
  for (const candidate of candidates) {
    const href = safeHttpUrl(candidate.value);
    if (href) links.push({ href, label: candidate.label, icon: candidate.icon });
  }
  return links;
}

export function OpportunityDetailView({ opportunityId }: { opportunityId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  // Stops the detail query from refetching (and 404ing) right after deletion.
  const [leaving, setLeaving] = useState(false);
  const { data: opportunity, isLoading, isError, error, refetch } = useOpportunity(
    opportunityId,
    !leaving
  );
  const deleteOpportunity = useDeleteOpportunity();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [ruleEditor, setRuleEditor] = useState<{ activeRule: RuleVersion | null } | null>(null);

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (isError) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
      <div className="space-y-4">
        <div>
          <Link href="/opportunities" className={BACK_LINK_CLASSES}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All opportunities
          </Link>
        </div>
        {notFound ? (
          <ErrorState
            title="Opportunity not found"
            description="It may have been deleted, or it belongs to a different account."
          />
        ) : (
          <ErrorState
            title="We couldn't load this opportunity."
            description="Check your connection and try again."
            onRetry={() => void refetch()}
          />
        )}
      </div>
    );
  }

  if (!opportunity) return leaving ? <DetailSkeleton /> : null;

  const opportunityTitle = opportunity.title;
  const links = officialLinksOf(opportunity);

  async function handleConfirmDelete() {
    // Disable the detail query while the delete runs so it neither refetches
    // nor reacts to its own cache entry being removed.
    setLeaving(true);
    try {
      await deleteOpportunity.mutateAsync(opportunityId);
      setDeleteOpen(false);
      toast({ title: "Opportunity deleted", description: opportunityTitle, variant: "success" });
      router.replace("/opportunities");
    } catch (deleteError) {
      setLeaving(false);
      toast({
        title: "Could not delete opportunity",
        description: apiErrorMessage(deleteError),
        variant: "error",
      });
      setDeleteOpen(false);
    }
  }

  function openRuleEditor(activeRule: RuleVersion | null) {
    setRuleEditor({ activeRule });
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/opportunities" className={BACK_LINK_CLASSES}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All opportunities
        </Link>
      </div>

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <CategoryBadge category={opportunity.category} />
                <OpportunityStatusBadge status={opportunity.recruitmentStatus} />
              </div>
              <h1 className="mt-2 break-words text-2xl font-bold tracking-tight">
                {opportunity.title}
              </h1>
              <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
                {opportunity.organization}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit
              </Button>
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </Button>
            </div>
          </div>

          <dl className="grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-3 dark:border-slate-800">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Next deadline
              </dt>
              <dd className="mt-1">
                <DeadlineIndicator deadline={opportunity.nextDeadline} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total vacancies
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                {opportunity.totalVacancies !== null
                  ? opportunity.totalVacancies.toLocaleString("en-IN")
                  : "Not specified"}
              </dd>
              {opportunity.vacancyNote ? (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {opportunity.vacancyNote}
                </p>
              ) : null}
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Last updated
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                <time dateTime={opportunity.updatedAt}>
                  {formatTimestampInIST(opportunity.updatedAt)}
                </time>
              </dd>
            </div>
          </dl>

          {links.length > 0 ? (
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <h2 className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Official links
              </h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {links.map((link) => {
                  const Icon = link.icon;
                  return (
                    <a
                      key={link.label}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={OFFICIAL_LINK_CLASSES}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {link.label}
                      <ExternalLink className="h-3 w-3 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  );
                })}
              </div>
            </div>
          ) : null}

          {opportunity.notes ? (
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <h2 className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Notes
              </h2>
              <p className="mt-1 whitespace-pre-line text-sm text-slate-700 dark:text-slate-300">
                {opportunity.notes}
              </p>
            </div>
          ) : null}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <OpportunityDatesCard opportunityId={opportunity.id} dates={opportunity.dates} />
          <EligibilityPreviewCard
            opportunityId={opportunity.id}
            onPublishRule={openRuleEditor}
          />
        </div>
        <div className="lg:col-span-2">
          <RuleVersionsCard opportunityId={opportunity.id} onPublish={openRuleEditor} />
        </div>
      </div>

      {editOpen ? (
        <OpportunityFormDialog
          opportunity={opportunity}
          onClose={() => setEditOpen(false)}
        />
      ) : null}

      {ruleEditor ? (
        <RuleEditorDialog
          opportunityId={opportunity.id}
          activeRule={ruleEditor.activeRule}
          onClose={() => setRuleEditor(null)}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => {
          if (!deleteOpportunity.isPending) setDeleteOpen(false);
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete opportunity?"
        description={`"${opportunityTitle}" and all of its dates, rule versions and eligibility results will be permanently removed.`}
        confirmLabel="Delete opportunity"
        loading={deleteOpportunity.isPending}
      />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <Skeleton className="h-4 w-32" />
      <Card>
        <CardBody className="space-y-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-48" />
          <div className={cn("grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3 dark:border-slate-800")}>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </CardBody>
      </Card>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-2">
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
      <span className="sr-only">Loading opportunity…</span>
    </div>
  );
}
