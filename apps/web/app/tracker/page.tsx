"use client";

import {
  TrackedExamStatusSchema,
  type TrackedExamStatus,
} from "@cherry/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { TrackerEligibilityPanel } from "@/components/tracker-eligibility-panel";
import { createExam, listExams } from "@/lib/api";
import { useSession } from "@/lib/use-session";

export default function TrackerPage() {
  const session = useSession();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<TrackedExamStatus | "">("");
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const examsQuery = useQuery({
    queryKey: ["exams", session.accessToken, statusFilter],
    queryFn: () =>
      listExams(
        session.accessToken!,
        statusFilter === "" ? undefined : statusFilter,
      ),
    enabled: Boolean(session.accessToken),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createExam(session.accessToken!, {
        name: name.trim(),
        organization: organization.trim() ? organization.trim() : null,
        notes: notes.trim() ? notes.trim() : null,
      }),
    onSuccess: () => {
      setName("");
      setOrganization("");
      setNotes("");
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setFormError(err.message),
  });

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setFormError("Exam name is required.");
      return;
    }
    createMutation.mutate();
  }

  if (session.loading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading tracker...
        </div>
      </main>
    );
  }

  if (!session.accessToken) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6">
          <h1 className="text-lg font-semibold text-neutral-900">
            Exam Tracker
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            Sign in to track your exams, key dates, and syllabus checklist.
          </p>
          <Link
            href="/login"
            className="mt-4 inline-block rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <h1 className="text-xl font-semibold text-neutral-900">
          Personal Exam Tracker
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Add exams you are preparing for, track dates, and check off syllabus
          topics.
        </p>

        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              {formError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="exam-name"
                className="block text-sm font-medium text-neutral-800"
              >
                Exam name
              </label>
              <input
                id="exam-name"
                type="text"
                required
                placeholder="e.g. ISRO Scientist/Engineer SC"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="exam-org"
                className="block text-sm font-medium text-neutral-800"
              >
                Organization (optional)
              </label>
              <input
                id="exam-org"
                type="text"
                placeholder="e.g. ISRO"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="exam-notes"
              className="block text-sm font-medium text-neutral-800"
            >
              Notes (optional)
            </label>
            <input
              id="exam-notes"
              type="text"
              placeholder="Target score, weak areas, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={createMutation.isPending}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            {createMutation.isPending ? "Adding..." : "Add exam"}
          </button>
        </form>
      </section>

      <TrackerEligibilityPanel />

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-neutral-900">
            Your exams
          </h2>
          <div>
            <label htmlFor="status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as TrackedExamStatus | "")
              }
              className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All statuses</option>
              {TrackedExamStatusSchema.options.map((st) => (
                <option key={st} value={st}>
                  {st.replace("_", " ")}
                </option>
              ))}
            </select>
          </div>
        </div>

        {examsQuery.isPending ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
            Loading exams...
          </div>
        ) : examsQuery.isError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
          >
            {examsQuery.error.message}
          </div>
        ) : examsQuery.data.items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
            No tracked exams yet. Add your first exam above to get started.
          </div>
        ) : (
          <ul className="space-y-3">
            {examsQuery.data.items.map((exam) => {
              const pct =
                exam.syllabusProgress.total > 0
                  ? Math.round(
                      (exam.syllabusProgress.completed /
                        exam.syllabusProgress.total) *
                        100,
                    )
                  : 0;
              return (
                <li
                  key={exam.id}
                  className="rounded-xl border border-neutral-200 bg-white p-5 transition-colors hover:border-neutral-300"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/tracker/${exam.id}`}
                        className="text-base font-semibold text-neutral-900 underline-offset-2 hover:underline"
                      >
                        {exam.name}
                      </Link>
                      {exam.organization ? (
                        <p className="text-xs text-neutral-500">
                          {exam.organization}
                        </p>
                      ) : null}
                    </div>
                    <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
                      {exam.status.replace("_", " ")}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2 text-xs text-neutral-600">
                    <div className="flex items-center justify-between">
                      <span>
                        Syllabus: {exam.syllabusProgress.completed}/
                        {exam.syllabusProgress.total} ({pct}%)
                      </span>
                      {exam.nextDate ? (
                        <span>
                          {exam.nextDate.label}:{" "}
                          <span className="font-medium text-neutral-900">
                            {exam.nextDate.dateValue ?? "TBA"}
                          </span>{" "}
                          {exam.nextDate.status === "expected" ? (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                              Expected (Estimate)
                            </span>
                          ) : (
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-700">
                              {exam.nextDate.status}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span>No dates added</span>
                      )}
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full bg-neutral-900 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
