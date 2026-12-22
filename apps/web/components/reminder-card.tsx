"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  fetchReminderSubscription,
  notificationCalendarUrl,
  updateReminderSubscription,
} from "@/lib/api";
import type { Reminder, ReminderSubscription } from "@cherry/shared";
import { useSession } from "@/lib/use-session";

const reminderStatusLabels: Record<Reminder["status"], string> = {
  pending: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  cancelled: "Cancelled",
};

const reminderStatusStyles: Record<Reminder["status"], string> = {
  pending: "bg-blue-100 text-blue-900",
  sending: "bg-blue-100 text-blue-900",
  sent: "bg-emerald-100 text-emerald-900",
  failed: "bg-red-100 text-red-900",
  cancelled: "bg-neutral-100 text-neutral-700",
};

const dateStatusLabels: Record<string, string> = {
  expected: "Expected (Estimate)",
  announced: "Announced",
  confirmed: "Confirmed",
  revised: "Revised",
};

function formatReminderInterval(days: number): string {
  return days === 1 ? "1 day before" : `${days} days before`;
}

export function ReminderCard({
  notificationId,
  examId,
}: {
  notificationId: string;
  examId: string;
}) {
  const session = useSession();

  const query = useQuery({
    queryKey: ["reminder-subscription", examId, session.accessToken],
    queryFn: () => fetchReminderSubscription(session.accessToken!, examId),
    enabled: Boolean(session.accessToken) && Boolean(examId),
    retry: false,
  });

  return (
    <section
      aria-label="Deadline reminders"
      className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-neutral-900">
            Deadline reminders
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            Get email reminders 7, 3, and 1 day before the application deadline
            (IST dates). You can turn reminders off for this exam at any time.
          </p>
        </div>
        <a
          href={notificationCalendarUrl(notificationId)}
          download
          className="shrink-0 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
        >
          Download .ics
        </a>
      </div>

      {session.loading ? (
        <p className="mt-4 text-sm text-neutral-600">Loading session...</p>
      ) : !session.accessToken ? (
        <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700">
          <p>
            Sign in to turn on deadline reminders and manage them per exam. The
            calendar export works without signing in.
          </p>
          <Link
            href="/login"
            className="mt-3 inline-block rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white"
          >
            Sign in
          </Link>
        </div>
      ) : query.isPending ? (
        <p className="mt-4 text-sm text-neutral-600">
          Loading reminder settings...
        </p>
      ) : query.isError ? (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{query.error.message}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-2 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      ) : (
        <ReminderSettings
          key={`${examId}`}
          token={session.accessToken}
          examId={examId}
          sessionEmail={session.email ?? ""}
          subscription={query.data.subscription}
          onSaved={() => query.refetch()}
        />
      )}
    </section>
  );
}

function ReminderSettings({
  token,
  examId,
  sessionEmail,
  subscription,
  onSaved,
}: {
  token: string;
  examId: string;
  sessionEmail: string;
  subscription: ReminderSubscription | null;
  onSaved: () => Promise<unknown>;
}) {
  const [enabled, setEnabled] = useState(subscription?.enabled ?? true);
  const [email, setEmail] = useState(
    subscription?.recipientEmail ?? sessionEmail,
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    const trimmedEmail = email.trim();
    if (trimmedEmail === "") {
      setError("Enter an email address for reminders.");
      return;
    }

    setSaving(true);
    try {
      const response = await updateReminderSubscription(token, examId, {
        enabled,
        recipientEmail: trimmedEmail,
      });
      setEnabled(response.subscription.enabled);
      setEmail(response.subscription.recipientEmail);
      setSaved(true);
      await onSaved();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save reminder settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  const reminders = subscription?.reminders ?? [];

  return (
    <div className="mt-4 space-y-4">
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
        <div className="flex items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
          <input
            id={`reminder-enabled-${examId}`}
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300"
          />
          <label
            htmlFor={`reminder-enabled-${examId}`}
            className="text-sm text-neutral-800"
          >
            <span className="font-medium">Email reminders for this exam</span>
            <span className="mt-1 block text-xs text-neutral-600">
              {enabled
                ? "Send reminders 7, 3, and 1 day before the apply-by date."
                : "Reminders are turned off for this exam. Turning them off cancels pending reminders."}
            </span>
          </label>
        </div>

        <div>
          <label
            htmlFor={`reminder-email-${examId}`}
            className="block text-xs font-medium text-neutral-700"
          >
            Reminder email address
          </label>
          <input
            id={`reminder-email-${examId}`}
            type="email"
            required
            maxLength={320}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none"
            placeholder="you@example.com"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            {saving
              ? "Saving..."
              : subscription
                ? "Save reminder settings"
                : "Enable reminders"}
          </button>
          {saved ? (
            <span role="status" className="text-xs font-medium text-emerald-800">
              Reminder settings saved.
            </span>
          ) : null}
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            {error}
          </p>
        ) : null}
      </form>

      {subscription && !subscription.enabled ? (
        <p className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
          Reminders are off for this exam. Pending reminders have been cancelled.
        </p>
      ) : null}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Scheduled reminders
        </h3>
        {reminders.length === 0 ? (
          <p className="mt-2 rounded-lg border border-dashed border-neutral-300 p-3 text-sm text-neutral-600">
            No reminders scheduled yet. They are created when an application-end
            date is published for this exam.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {reminders.map((reminder) => (
              <li
                key={reminder.id}
                className="rounded-lg border border-neutral-200 p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words font-medium text-neutral-900">
                    {reminder.notificationTitle}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      reminderStatusStyles[reminder.status]
                    }`}
                  >
                    {reminderStatusLabels[reminder.status]}
                  </span>
                </div>
                <p className="mt-1 text-xs text-neutral-700">
                  {formatReminderInterval(reminder.intervalDays)} the apply-by
                  date: scheduled for{" "}
                  <span className="font-mono">{reminder.scheduledFor}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                  <span>
                    Deadline:{" "}
                    <span className="font-mono text-neutral-900">
                      {reminder.deadlineDate}
                    </span>
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-medium ${
                      reminder.dateStatus === "expected"
                        ? "bg-amber-100 text-amber-900"
                        : "bg-neutral-100 text-neutral-700"
                    }`}
                  >
                    {dateStatusLabels[reminder.dateStatus] ??
                      reminder.dateStatus}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
