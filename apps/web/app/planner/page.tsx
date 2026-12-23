"use client";

import type { StudyPlanTask } from "@cherry/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { AuthGuard } from "@/components/auth-guard";
import {
  fetchStudyPlan,
  listExams,
  updateStudyPlanTask,
} from "@/lib/api";

function plural(count: number, singular: string): string {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
}

function formatPlanDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) {
    return date;
  }
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function PlannerPage() {
  return (
    <AuthGuard
      title="Study Planner"
      description="Sign in to generate a daily study plan from your tracked exams, keep your streak going, and see shared topics across exams."
    >
      {({ accessToken }) => <PlannerContent accessToken={accessToken} />}
    </AuthGuard>
  );
}

function PlannerContent({ accessToken }: { accessToken: string }) {
  const queryClient = useQueryClient();
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const planQuery = useQuery({
    queryKey: ["study-plan", accessToken],
    queryFn: () => fetchStudyPlan(accessToken),
  });

  const examsQuery = useQuery({
    queryKey: ["exams", accessToken, ""],
    queryFn: () => listExams(accessToken),
  });

  const toggleMutation = useMutation({
    mutationFn: ({
      taskId,
      isCompleted,
    }: {
      taskId: string;
      isCompleted: boolean;
    }) => updateStudyPlanTask(accessToken, taskId, { isCompleted }),
    onSuccess: (data) => {
      setActionError(null);
      queryClient.setQueryData(["study-plan", accessToken], data.studyPlan);
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => setActionError(err.message),
    onSettled: () => setPendingTaskId(null),
  });

  function handleToggle(task: StudyPlanTask, isCompleted: boolean) {
    setActionError(null);
    setPendingTaskId(task.taskId);
    toggleMutation.mutate({ taskId: task.taskId, isCompleted });
  }

  if (planQuery.isPending) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading study plan...
        </div>
      </main>
    );
  }

  if (planQuery.isError) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
        >
          <p>{planQuery.error.message}</p>
          <button
            type="button"
            onClick={() => void planQuery.refetch()}
            className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  const plan = planQuery.data;
  const examNameById = new Map(
    (examsQuery.data?.items ?? []).map((exam) => [exam.id, exam.name]),
  );
  const linkedExamNames = (ids: string[]): string[] =>
    ids
      .map((id) => examNameById.get(id))
      .filter((name): name is string => Boolean(name));

  const todayDay = plan.days.find((day) => day.date === plan.today);
  const upcomingDays = plan.days.filter((day) => day.date !== plan.today);
  const needsTrackerSetup =
    plan.state === "no_exams" ||
    plan.state === "no_topics" ||
    plan.state === "no_exam_date";

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">
              Study Planner
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              A daily plan generated from the remaining syllabus topics in
              your tracked exams.
            </p>
          </div>
          <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
            Today: {formatPlanDate(plan.today)}
          </span>
        </div>

        <p className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm text-neutral-700">
          {plan.message}
        </p>

        {needsTrackerSetup ? (
          <Link
            href="/tracker"
            className="mt-3 inline-block rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Open tracker
          </Link>
        ) : null}

        <p className="mt-3 text-xs text-neutral-500">
          Last activity:{" "}
          {plan.summary.lastActivityDate
            ? formatPlanDate(plan.summary.lastActivityDate)
            : "None yet"}
        </p>
      </section>

      <section
        aria-label="Study plan summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            Current streak
          </p>
          <p className="mt-1 text-xl font-semibold text-neutral-900">
            {plural(plan.summary.streakCurrent, "day")}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            Longest streak
          </p>
          <p className="mt-1 text-xl font-semibold text-neutral-900">
            {plural(plan.summary.streakLongest, "day")}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            Remaining topics
          </p>
          <p className="mt-1 text-xl font-semibold text-neutral-900">
            {plan.summary.remainingUniqueTopics}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            Shared topics
          </p>
          <p className="mt-1 text-xl font-semibold text-neutral-900">
            {plan.summary.sharedTopicCount}
          </p>
        </div>
      </section>

      {actionError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {actionError}
        </div>
      ) : null}

      {plan.passedExams.length > 0 ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="text-base font-semibold text-amber-950">
            Exams already passed
          </h2>
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {plan.passedExams.map((exam) => (
              <li key={exam.examId}>
                {exam.examName} — passed{" "}
                {plural(exam.daysSincePassed, "day")} ago
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {plan.state === "active" ? (
        <>
          <section className="rounded-xl border border-neutral-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-neutral-900">
                Today&apos;s topics
              </h2>
              {todayDay ? (
                <span className="text-xs text-neutral-600">
                  {plural(todayDay.tasks.length, "topic")}
                </span>
              ) : null}
            </div>

            {todayDay && todayDay.tasks.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {todayDay.tasks.map((task) => (
                  <PlannerTaskItem
                    key={task.taskId}
                    task={task}
                    linkedExamNames={linkedExamNames(task.linkedExamIds)}
                    isPending={pendingTaskId === task.taskId}
                    disabled={pendingTaskId !== null}
                    onToggle={handleToggle}
                  />
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-neutral-600">
                No topics scheduled for today. Check upcoming days or add
                syllabus topics in the tracker.
              </p>
            )}
          </section>

          {upcomingDays.length > 0 ? (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-neutral-900">
                  Upcoming study days
                </h2>
                <span className="text-xs text-neutral-600">
                  {plural(upcomingDays.length, "day")}
                </span>
              </div>
              {upcomingDays.map((day) => (
                <div
                  key={day.date}
                  className="rounded-xl border border-neutral-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-neutral-900">
                      {formatPlanDate(day.date)}
                    </h3>
                    <span className="text-xs text-neutral-500">
                      {plural(day.tasks.length, "topic")}
                    </span>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {day.tasks.map((task) => (
                      <PlannerTaskItem
                        key={task.taskId}
                        task={task}
                        linkedExamNames={linkedExamNames(task.linkedExamIds)}
                        isPending={pendingTaskId === task.taskId}
                        disabled={pendingTaskId !== null}
                        onToggle={handleToggle}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : null}
        </>
      ) : null}

      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <h2 className="text-base font-semibold text-neutral-900">
          Shared topics across exams
        </h2>
        <p className="mt-1 text-sm text-neutral-600">
          Topics with the same normalized title appear once in your plan.
          Completing one updates every linked exam.
        </p>

        {plan.overlaps.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-600">
            No shared topics yet. Add the same topic title to multiple exams
            to see overlaps here.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {plan.overlaps.map((overlap) => {
              const names = linkedExamNames(overlap.linkedExamIds);
              return (
                <li
                  key={overlap.topicKey}
                  className="rounded-lg border border-neutral-200 p-3 text-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-medium text-neutral-900">
                      {overlap.title}
                    </p>
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-800">
                      {plural(overlap.linkedExamIds.length, "exam")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-600">
                    Linked exams:{" "}
                    {names.length > 0
                      ? names.join(", ")
                      : `${overlap.linkedExamIds.length} linked exams`}
                  </p>
                  <p className="mt-1 text-xs text-neutral-600">
                    {plural(overlap.linkedSyllabusItemCount, "syllabus item")}
                    {overlap.scheduledEarliestDate
                      ? ` · Earliest exam: ${overlap.scheduledEarliestDate}`
                      : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

function PlannerTaskItem({
  task,
  linkedExamNames,
  isPending,
  disabled,
  onToggle,
}: {
  task: StudyPlanTask;
  linkedExamNames: string[];
  isPending: boolean;
  disabled: boolean;
  onToggle: (task: StudyPlanTask, isCompleted: boolean) => void;
}) {
  const examDateLabel = task.isEstimate || task.examDateStatus === "expected"
    ? "Expected (Estimate)"
    : task.examDateStatus;

  return (
    <li className="rounded-lg border border-neutral-200 p-3">
      <label className="flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={task.isCompleted}
          disabled={disabled}
          aria-label={`Mark ${task.title} as completed`}
          onChange={(event) => onToggle(task, event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-neutral-900">
            {task.title}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-neutral-600">
            {task.shared ? (
              <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-800">
                Shared
                {linkedExamNames.length > 0
                  ? `: ${linkedExamNames.join(", ")}`
                  : ` · ${plural(task.linkedExamIds.length, "exam")}`}
              </span>
            ) : null}
            {task.examDate ? (
              <span>
                Exam: {task.examDate}
                {examDateLabel ? ` · ${examDateLabel}` : ""}
              </span>
            ) : (
              <span>Exam date not set</span>
            )}
            {isPending ? <span>Saving...</span> : null}
          </span>
        </span>
      </label>
    </li>
  );
}
