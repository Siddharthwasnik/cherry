"use client";

import {
  DateStatusSchema,
  ExamDateTypeSchema,
  TrackedExamStatusSchema,
  type DateStatus,
  type ExamDateType,
  type TrackedExamStatus,
} from "@cherry/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  addExamDate,
  addSyllabusItem,
  deleteExam,
  deleteExamDate,
  deleteSyllabusItem,
  getExam,
  updateExam,
  updateSyllabusItem,
} from "@/lib/api";
import { useSession } from "@/lib/use-session";

export default function TrackedExamDetailPage() {
  const params = useParams<{ examId: string }>();
  const router = useRouter();
  const session = useSession();
  const queryClient = useQueryClient();
  const examId = params.examId;

  const [dateLabel, setDateLabel] = useState("");
  const [dateType, setDateType] = useState<ExamDateType>("exam_date");
  const [dateValue, setDateValue] = useState("");
  const [dateStatus, setDateStatus] = useState<DateStatus>("expected");
  const [dateSource, setDateSource] = useState("");
  const [topicTitle, setTopicTitle] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const examQuery = useQuery({
    queryKey: ["exam", examId, session.accessToken],
    queryFn: () => getExam(session.accessToken!, examId),
    enabled: Boolean(session.accessToken) && Boolean(examId),
  });

  const statusMutation = useMutation({
    mutationFn: (status: TrackedExamStatus) =>
      updateExam(session.accessToken!, examId, { status }),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["exam", examId] });
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setActionError(err.message),
  });

  const deleteExamMutation = useMutation({
    mutationFn: () => deleteExam(session.accessToken!, examId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
      router.push("/tracker");
    },
    onError: (err) => setActionError(err.message),
  });

  const addDateMutation = useMutation({
    mutationFn: () =>
      addExamDate(session.accessToken!, examId, {
        label: dateLabel.trim(),
        dateType,
        dateValue: dateValue.trim() ? dateValue.trim() : null,
        status: dateStatus,
        source: dateSource.trim() ? dateSource.trim() : null,
      }),
    onSuccess: () => {
      setDateLabel("");
      setDateValue("");
      setDateSource("");
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["exam", examId] });
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setActionError(err.message),
  });

  const removeDateMutation = useMutation({
    mutationFn: (dateId: string) =>
      deleteExamDate(session.accessToken!, examId, dateId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["exam", examId] });
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setActionError(err.message),
  });

  const addTopicMutation = useMutation({
    mutationFn: () =>
      addSyllabusItem(session.accessToken!, examId, {
        title: topicTitle.trim(),
      }),
    onSuccess: () => {
      setTopicTitle("");
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["exam", examId] });
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setActionError(err.message),
  });

  const toggleTopicMutation = useMutation({
    mutationFn: ({
      itemId,
      isCompleted,
    }: {
      itemId: string;
      isCompleted: boolean;
    }) =>
      updateSyllabusItem(session.accessToken!, examId, itemId, { isCompleted }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["exam", examId] });
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setActionError(err.message),
  });

  const deleteTopicMutation = useMutation({
    mutationFn: (itemId: string) =>
      deleteSyllabusItem(session.accessToken!, examId, itemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["exam", examId] });
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setActionError(err.message),
  });

  function handleAddDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    if (!dateLabel.trim()) {
      setActionError("Date label is required.");
      return;
    }
    if (dateStatus !== "expected" && !dateSource.trim()) {
      setActionError(
        "Source is required for announced, confirmed, or revised dates.",
      );
      return;
    }
    addDateMutation.mutate();
  }

  function handleAddTopic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    if (!topicTitle.trim()) {
      setActionError("Topic title is required.");
      return;
    }
    addTopicMutation.mutate();
  }

  if (session.loading || examQuery.isPending) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading exam details...
        </div>
      </main>
    );
  }

  if (!session.accessToken) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6">
          <p className="text-sm text-neutral-600">
            Sign in to view this tracked exam.
          </p>
          <Link
            href="/login"
            className="mt-3 inline-block rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  if (examQuery.isError) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
        >
          {examQuery.error.message}
        </div>
      </main>
    );
  }

  const exam = examQuery.data.exam;
  const pct =
    exam.syllabusProgress.total > 0
      ? Math.round(
          (exam.syllabusProgress.completed / exam.syllabusProgress.total) * 100,
        )
      : 0;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <div>
        <Link
          href="/tracker"
          className="text-sm text-neutral-600 underline underline-offset-2 hover:text-neutral-900"
        >
          &larr; Back to tracker
        </Link>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {actionError}
        </div>
      ) : null}

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">
              {exam.name}
            </h1>
            {exam.organization ? (
              <p className="text-sm text-neutral-600">{exam.organization}</p>
            ) : null}
            {exam.notes ? (
              <p className="mt-2 text-sm text-neutral-700">{exam.notes}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="exam-status-select" className="sr-only">
              Exam status
            </label>
            <select
              id="exam-status-select"
              value={exam.status}
              disabled={statusMutation.isPending}
              onChange={(e) =>
                statusMutation.mutate(e.target.value as TrackedExamStatus)
              }
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
            >
              {TrackedExamStatusSchema.options.map((st) => (
                <option key={st} value={st}>
                  {st.replace("_", " ")}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={deleteExamMutation.isPending}
              onClick={() => deleteExamMutation.mutate()}
              className="rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
            >
              Delete
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <h2 className="text-base font-semibold text-neutral-900">Key dates</h2>

        {exam.dates.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">
            No dates added yet. Add an expected or confirmed date below.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-200">
            {exam.dates.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-neutral-900">{d.label}</p>
                  <p className="text-xs text-neutral-600">
                    {d.dateValue ?? "Date TBA"} ·{" "}
                    {d.status === "expected" ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">
                        Expected (Estimate)
                      </span>
                    ) : (
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700">
                        {d.status}
                      </span>
                    )}
                    {d.source ? ` · Source: ${d.source}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeDateMutation.mutate(d.id)}
                  className="text-xs text-red-700 underline underline-offset-2"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAddDate} className="mt-4 space-y-3 border-t border-neutral-200 pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="date-label"
                className="block text-xs font-medium text-neutral-700"
              >
                Label
              </label>
              <input
                id="date-label"
                type="text"
                required
                placeholder="e.g. Apply By"
                value={dateLabel}
                onChange={(e) => setDateLabel(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="date-type"
                className="block text-xs font-medium text-neutral-700"
              >
                Type
              </label>
              <select
                id="date-type"
                value={dateType}
                onChange={(e) => setDateType(e.target.value as ExamDateType)}
                className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              >
                {ExamDateTypeSchema.options.map((t) => (
                  <option key={t} value={t}>
                    {t.replace("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="date-value"
                className="block text-xs font-medium text-neutral-700"
              >
                Date (IST)
              </label>
              <input
                id="date-value"
                type="date"
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="date-status"
                className="block text-xs font-medium text-neutral-700"
              >
                Status
              </label>
              <select
                id="date-status"
                value={dateStatus}
                onChange={(e) => setDateStatus(e.target.value as DateStatus)}
                className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              >
                {DateStatusSchema.options.map((s) => (
                  <option key={s} value={s}>
                    {s === "expected" ? "expected (estimate)" : s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="date-source"
              className="block text-xs font-medium text-neutral-700"
            >
              Source URL or note (required unless expected)
            </label>
            <input
              id="date-source"
              type="text"
              placeholder="https://..."
              value={dateSource}
              onChange={(e) => setDateSource(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={addDateMutation.isPending}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            {addDateMutation.isPending ? "Adding date..." : "Add date"}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-neutral-900">
            Syllabus checklist
          </h2>
          <span className="text-xs font-medium text-neutral-600">
            {exam.syllabusProgress.completed}/{exam.syllabusProgress.total} (
            {pct}%)
          </span>
        </div>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-100">
          <div
            className="h-full bg-neutral-900 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>

        {exam.syllabusItems.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-600">
            No syllabus topics yet. Add topics below to track your progress.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-neutral-200">
            {exam.syllabusItems.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2.5 text-sm"
              >
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={item.isCompleted}
                    onChange={(e) =>
                      toggleTopicMutation.mutate({
                        itemId: item.id,
                        isCompleted: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-neutral-300"
                  />
                  <span
                    className={
                      item.isCompleted
                        ? "text-neutral-400 line-through"
                        : "text-neutral-900"
                    }
                  >
                    {item.title}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => deleteTopicMutation.mutate(item.id)}
                  className="text-xs text-red-700 underline underline-offset-2"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAddTopic} className="mt-4 flex flex-wrap gap-2">
          <label htmlFor="topic-title" className="sr-only">
            New syllabus topic
          </label>
          <input
            id="topic-title"
            type="text"
            placeholder="Add syllabus topic..."
            value={topicTitle}
            onChange={(e) => setTopicTitle(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={addTopicMutation.isPending}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            Add topic
          </button>
        </form>
      </section>
    </main>
  );
}
