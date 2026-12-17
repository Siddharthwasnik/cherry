"use client";

import type { OpportunityListQuery, OpportunityListQueryInput } from "@cherry/shared";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DeadlineIndicator } from "./deadline-indicator";
import { OpportunityFormDialog } from "./opportunity-form-dialog";
import { CategoryBadge, OpportunityStatusBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  OPPORTUNITY_CATEGORY_OPTIONS,
  RECRUITMENT_STATUS_OPTIONS,
  SORT_OPTIONS,
} from "@/lib/constants";
import { cn } from "@/lib/cn";
import { apiErrorMessage } from "@/lib/forms";
import { useDeleteOpportunity, useOpportunities } from "@/lib/hooks/use-opportunities";
import type { Opportunity, OpportunityCategory, RecruitmentStatus } from "@/types";

const PAGE_SIZE = 10;

type SortKey = OpportunityListQuery["sort"];
type SortOrder = OpportunityListQuery["order"];

const ICON_ACTION_CLASSES =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100";

const LINK_ACTION_CLASSES =
  "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

export function OpportunitiesView() {
  const { toast } = useToast();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState<"" | OpportunityCategory>("");
  const [status, setStatus] = useState<"" | RecruitmentStatus>("");
  const [sort, setSort] = useState<SortKey>("deadline");
  const [order, setOrder] = useState<SortOrder>("asc");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Opportunity | null>(null);
  const [deleting, setDeleting] = useState<Opportunity | null>(null);

  // Debounced search (300 ms); a new search term resets pagination.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((current) => (current === next ? current : next));
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filters = useMemo<OpportunityListQueryInput>(
    () => ({
      ...(debouncedSearch ? { q: debouncedSearch } : {}),
      ...(category ? { category } : {}),
      ...(status ? { status } : {}),
      sort,
      order,
      page,
      limit: PAGE_SIZE,
    }),
    [debouncedSearch, category, status, sort, order, page]
  );

  const { data, isLoading, isError, isFetching, refetch } = useOpportunities(filters);
  const deleteOpportunity = useDeleteOpportunity();

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = debouncedSearch !== "" || category !== "" || status !== "";
  const rangeStart = items.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = (page - 1) * PAGE_SIZE + items.length;

  // If a deletion or refresh shrinks the result set below the current page,
  // step back to the last available page.
  useEffect(() => {
    if (data && page > totalPages) {
      setPage(totalPages);
    }
  }, [data, page, totalPages]);

  function changeCategory(value: string) {
    setCategory(value as "" | OpportunityCategory);
    setPage(1);
  }

  function changeStatus(value: string) {
    setStatus(value as "" | RecruitmentStatus);
    setPage(1);
  }

  function changeSort(value: string) {
    setSort(value as SortKey);
    setPage(1);
  }

  function toggleOrder() {
    setOrder((current) => (current === "asc" ? "desc" : "asc"));
    setPage(1);
  }

  function clearFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setCategory("");
    setStatus("");
    setPage(1);
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(opportunity: Opportunity) {
    setEditing(opportunity);
    setFormOpen(true);
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    const target = deleting;
    try {
      await deleteOpportunity.mutateAsync(target.id);
      toast({ title: "Opportunity deleted", description: target.title, variant: "success" });
      setDeleting(null);
      if (items.length === 1 && page > 1) {
        setPage(page - 1);
      }
    } catch (error) {
      toast({
        title: "Could not delete opportunity",
        description: apiErrorMessage(error),
        variant: "error",
      });
      setDeleting(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Opportunities</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Exams and roles you are tracking, with the next date that needs attention.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New opportunity
        </Button>
      </div>

      <Card>
        <CardBody className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="relative lg:col-span-4">
              <label htmlFor="opportunities-search" className="sr-only">
                Search opportunities
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <Input
                id="opportunities-search"
                type="search"
                placeholder="Search by title or organization"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="h-10 pl-9"
              />
            </div>

            <div className="lg:col-span-3">
              <label htmlFor="opportunities-category" className="sr-only">
                Filter by category
              </label>
              <Select
                id="opportunities-category"
                value={category}
                onChange={(event) => changeCategory(event.target.value)}
                className="h-10"
              >
                <option value="">All categories</option>
                {OPPORTUNITY_CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-3">
              <label htmlFor="opportunities-status" className="sr-only">
                Filter by status
              </label>
              <Select
                id="opportunities-status"
                value={status}
                onChange={(event) => changeStatus(event.target.value)}
                className="h-10"
              >
                <option value="">All statuses</option>
                {RECRUITMENT_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex gap-2 lg:col-span-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="opportunities-sort" className="sr-only">
                  Sort opportunities
                </label>
                <Select
                  id="opportunities-sort"
                  value={sort}
                  onChange={(event) => changeSort(event.target.value)}
                  className="h-10"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-10 shrink-0 px-2.5"
                onClick={toggleOrder}
                aria-label={
                  order === "asc"
                    ? "Sort direction: ascending. Switch to descending"
                    : "Sort direction: descending. Switch to ascending"
                }
                title={order === "asc" ? "Ascending" : "Descending"}
              >
                {order === "asc" ? (
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-400">
            <p aria-live="polite">
              {isLoading
                ? "Loading opportunities…"
                : data
                  ? `Showing ${rangeStart}–${rangeEnd} of ${total}`
                  : null}
              {data?.totalIsCapped ? " (deadline sort covers the first 1,000 opportunities)" : null}
              {isFetching && !isLoading ? " · Updating…" : null}
            </p>
            {hasFilters ? (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear filters
              </Button>
            ) : null}
          </div>
        </CardBody>
      </Card>

      {isError ? (
        <ErrorState
          title="We couldn't load your opportunities."
          description="Check your connection and try again."
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <OpportunityListSkeleton />
      ) : items.length === 0 ? (
        hasFilters ? (
          <EmptyState
            title="No opportunities match these filters"
            description="Try a different search term, or clear the filters to see everything you are tracking."
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No opportunities yet"
            description="Add an exam or role you are tracking to see its next deadline, important dates and eligibility in one place."
            action={
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add your first opportunity
              </Button>
            }
          />
        )
      ) : (
        <div aria-busy={isFetching} className={cn("space-y-4", isFetching && "opacity-60 transition-opacity")}>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Opportunities you are tracking</caption>
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Opportunity
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Category
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Next deadline
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {items.map((opportunity) => (
                    <tr key={opportunity.id} className="align-top">
                      <td className="px-4 py-3">
                        <Link
                          href={`/opportunities/${opportunity.id}`}
                          className="font-medium text-slate-900 hover:text-red-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-100 dark:hover:text-red-400"
                        >
                          {opportunity.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {opportunity.organization}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <CategoryBadge category={opportunity.category} />
                      </td>
                      <td className="px-4 py-3">
                        <OpportunityStatusBadge status={opportunity.recruitmentStatus} />
                      </td>
                      <td className="px-4 py-3">
                        <DeadlineIndicator deadline={opportunity.nextDeadline} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/opportunities/${opportunity.id}`}
                            aria-label={`View ${opportunity.title}`}
                            title="View"
                            className={ICON_ACTION_CLASSES}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(opportunity)}
                            aria-label={`Edit ${opportunity.title}`}
                            title="Edit"
                            className={ICON_ACTION_CLASSES}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(opportunity)}
                            aria-label={`Delete ${opportunity.title}`}
                            title="Delete"
                            className={cn(ICON_ACTION_CLASSES, "hover:text-red-600 dark:hover:text-red-400")}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden">
            {items.map((opportunity) => (
              <li key={opportunity.id}>
                <Card>
                  <CardBody className="space-y-3">
                    <div>
                      <Link
                        href={`/opportunities/${opportunity.id}`}
                        className="font-medium text-slate-900 hover:text-red-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-100 dark:hover:text-red-400"
                      >
                        {opportunity.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {opportunity.organization}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CategoryBadge category={opportunity.category} />
                      <OpportunityStatusBadge status={opportunity.recruitmentStatus} />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Next deadline
                      </p>
                      <DeadlineIndicator deadline={opportunity.nextDeadline} />
                    </div>
                    <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <Link
                        href={`/opportunities/${opportunity.id}`}
                        className={LINK_ACTION_CLASSES}
                        aria-label={`View ${opportunity.title}`}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        View
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEdit(opportunity)}
                        aria-label={`Edit ${opportunity.title}`}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setDeleting(opportunity)}
                        aria-label={`Delete ${opportunity.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              </li>
            ))}
          </ul>

          {totalPages > 1 ? (
            <nav
              aria-label="Pagination"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  disabled={page >= totalPages}
                >
                  Next
                </Button>
              </div>
            </nav>
          ) : null}
        </div>
      )}

      {formOpen ? (
        <OpportunityFormDialog
          onClose={() => setFormOpen(false)}
          opportunity={editing}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => {
          if (!deleteOpportunity.isPending) setDeleting(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete opportunity?"
        description={
          deleting
            ? `"${deleting.title}" and all of its dates, rule versions and eligibility results will be permanently removed.`
            : undefined
        }
        confirmLabel="Delete opportunity"
        loading={deleteOpportunity.isPending}
      />
    </div>
  );
}

function OpportunityListSkeleton() {
  return (
    <Card role="status" aria-live="polite">
      <CardBody className="space-y-4">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="hidden h-6 w-24 sm:block" />
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
        <span className="sr-only">Loading opportunities…</span>
      </CardBody>
    </Card>
  );
}
