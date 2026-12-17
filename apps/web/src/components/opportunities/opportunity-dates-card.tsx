"use client";

import { CalendarPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { DateFormDialog } from "./date-form-dialog";
import { Badge, DateStatusBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { DATE_TYPE_LABELS } from "@/lib/constants";
import { formatDisplayDate, formatTimestampInIST } from "@/lib/dates";
import { apiErrorMessage } from "@/lib/forms";
import { useDeleteDate } from "@/lib/hooks/use-opportunities";
import { safeHttpUrl } from "@/lib/urls";
import type { RecruitmentDate } from "@/types";

type DateDialogState = { mode: "add" } | { mode: "edit"; date: RecruitmentDate };

function DateSource({ source }: { source: string | null }) {
  if (!source) {
    return <span className="text-slate-500 dark:text-slate-400">No source</span>;
  }
  const href = safeHttpUrl(source);
  if (!href) {
    return <span className="break-all text-slate-700 dark:text-slate-300">{source}</span>;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="break-all font-medium text-red-700 underline underline-offset-2 hover:text-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400 dark:hover:text-red-300"
    >
      {source}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

interface OpportunityDatesCardProps {
  opportunityId: string;
  dates: RecruitmentDate[];
}

/**
 * Timeline of notification, application, exam and result dates. The API
 * returns dates sorted by value with unannounced ones last.
 */
export function OpportunityDatesCard({ opportunityId, dates }: OpportunityDatesCardProps) {
  const { toast } = useToast();
  const deleteDate = useDeleteDate(opportunityId);

  const [dialog, setDialog] = useState<DateDialogState | null>(null);
  const [deleting, setDeleting] = useState<RecruitmentDate | null>(null);

  async function handleConfirmDelete() {
    if (!deleting) return;
    const target = deleting;
    try {
      await deleteDate.mutateAsync(target.id);
      toast({ title: "Date removed", description: target.label, variant: "success" });
      setDeleting(null);
    } catch (error) {
      toast({
        title: "Could not delete date",
        description: apiErrorMessage(error),
        variant: "error",
      });
      setDeleting(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Important dates"
        description="Milestones in IST. Expected dates are estimates and are always labelled as such."
        action={
          <Button size="sm" onClick={() => setDialog({ mode: "add" })}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add date
          </Button>
        }
      />
      <CardBody>
        {dates.length === 0 ? (
          <EmptyState
            title="No dates recorded yet"
            description="Add the notification, application window, exam date or result date so Cherry can show your next deadline."
            action={
              <Button size="sm" onClick={() => setDialog({ mode: "add" })}>
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Add the first date
              </Button>
            }
          />
        ) : (
          <ol className="relative space-y-4 border-l border-slate-200 pl-5 dark:border-slate-800">
            {dates.map((date) => {
              const announced = date.dateValue !== null;
              return (
                <li key={date.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={
                      announced
                        ? "absolute -left-[25px] top-2 h-2.5 w-2.5 rounded-full bg-red-600 ring-4 ring-white dark:bg-red-400 dark:ring-slate-900"
                        : "absolute -left-[25px] top-2 h-2.5 w-2.5 rounded-full border-2 border-slate-400 bg-white ring-4 ring-white dark:border-slate-500 dark:bg-slate-900 dark:ring-slate-900"
                    }
                  />
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {date.label}
                          </h3>
                          <Badge tone="slate">{DATE_TYPE_LABELS[date.dateType]}</Badge>
                          <DateStatusBadge status={date.status} isEstimate={date.isEstimate} />
                        </div>
                        <p
                          className={
                            announced
                              ? "mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100"
                              : "mt-1.5 text-sm font-medium text-slate-500 dark:text-slate-400"
                          }
                        >
                          {announced ? formatDisplayDate(date.dateValue) : "Not announced"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDialog({ mode: "edit", date })}
                          aria-label={`Edit date: ${date.label}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          onClick={() => setDeleting(date)}
                          aria-label={`Delete date: ${date.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </div>

                    <dl className="mt-3 grid gap-x-4 gap-y-2 border-t border-slate-100 pt-2.5 text-xs sm:grid-cols-3 dark:border-slate-800">
                      <div className="min-w-0">
                        <dt className="font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Verified by
                        </dt>
                        <dd className="mt-0.5 break-words text-slate-700 dark:text-slate-300">
                          {date.verifiedBy ?? "Not verified"}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Source
                        </dt>
                        <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                          <DateSource source={date.source} />
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Fetched at
                        </dt>
                        <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                          {date.fetchedAt ? formatTimestampInIST(date.fetchedAt) : "—"}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardBody>

      {dialog ? (
        <DateFormDialog
          opportunityId={opportunityId}
          date={dialog.mode === "edit" ? dialog.date : null}
          onClose={() => setDialog(null)}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => {
          if (!deleteDate.isPending) setDeleting(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete date?"
        description={
          deleting
            ? `"${deleting.label}" will be removed from this opportunity. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete date"
        loading={deleteDate.isPending}
      />
    </Card>
  );
}
