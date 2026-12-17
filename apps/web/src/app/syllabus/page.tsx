export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { EligibilityView } from "@/components/eligibility/eligibility-view";
import { AppShell } from "@/components/layout/app-shell";
import { useSyllabus } from "@/lib/hooks/use-syllabus";
import { useOpportunities } from "@/lib/hooks/use-opportunities";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui";

export const metadata: Metadata = {
  title: "Syllabus",
};

export default function SyllabusPage() {
  const { data: opportunities, isLoading, isError, error } = useOpportunities({});
  const queryClient = useQueryClient();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="text-slate-500">Loading syllabus...</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen p-6">
        <p className="text-red-600">Error: {error?.message ?? error}</p>
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </div>
    );
  }

  if (!opportunities || opportunities.items.length === 0) {
    return (
      <div className="min-h-screen p-6">
        <EmptyState
          title="No opportunities yet"
          description="Add your first opportunity to track syllabus subjects and topics. "
          action={
            <Link href="/opportunities" className="font-medium text-red-600">
              Go to Opportunities
            </Link>
          }
        />
      </div>
    );
  }

  // Use the first opportunity as default, or let user select
  const selectedOpportunity = opportunities.items[0];

  // Fetch syllabus data for the selected opportunity
  const { data: syllabus, isLoading: loading, refetch } = useSyllabus(
    selectedOpportunity.id
  );

  if (loading) {
    return (
      <div className="min-h-screen p-6">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-6 w-96" />
        <Skeleton className="h-6 w-full" />
      </div>
    );
  }

  return (
    <AppShell>
      <div className="py-6">
        {/* Opportunity selector */}
        <div className="mb-6">
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              onChange={(e) => {
                const value = e.target.value as string;
                queryClient.invalidateQueries({ queryKey: ["syllabus", value] });
                refetch();
              }}
              className="border rounded-lg px-3 py-2 shadow-sm focus:border-red-500 focus-outline-none"
            >
              <option value="">Select opportunity...</option>
              {opportunities.items.map((opp) => (
                <option key={opp.id} value={opp.id}>
                  {opp.title} — {opp.organization}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedOpportunity.id && syllabus ? (
          <div className="grid md:grid-cols-2 gap-6">
            {/* Subjects tree */}
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-4">
                Subjects
              </h2>
              {syllabus.subjects.length === 0 ? (
                <p className="text-slate-500">No subjects yet. Add a subject above.</p>
              ) : (
                <ul className="space-y-2">
                  {syllabus.subjects.map((subject) => (
                    <li key={subject.id} className="flex items-center gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {subject.name}
                      </span>
                      {subject.topics.length > 0 && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          ({subject.topics.length} topics)
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Progress & stats */}
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-4">
                Progress
              </h2>
              <div className="space-y-4">
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 dark:bg-slate-900">
                  <h3 className="font-semibold text-slate-700 dark:text-slate-200">
                    {syllabus.totalQuestions} Questions Solved
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400">
                    Across {syllabus.subjects.length} subjects
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-red-500" />
                  <span className="text-slate-500"> {syllabus.topicsRevise} due for revision</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-green-500" />
                  <span className="text-slate-500">
                    {syllabus.topicsStrong} strong • {syllabus.topicsAverage} average • {
                      syllabus.topicsWeak
                    } weak
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="min-h-screen p-6">
            <EmptyState
              title="Select an opportunity"
              description="Choose an opportunity from the dropdown above to view its syllabus subjects and topics. "
              action={
                <Link href="/opportunities" className="font-medium text-red-600">
                  Add an opportunity
                </Link>
              }
            />
          </div>
        )}
      </div>
    </AppShell>
  );
}
