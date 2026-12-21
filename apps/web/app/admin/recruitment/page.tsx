"use client";

import {
  DateStatusSchema,
  ExamDateTypeSchema,
  type DateStatus,
  type ExamDateType,
} from "@cherry/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  adminAddRecruitmentDate,
  adminAddSourceDocument,
  adminCreateExam,
  adminCreateNotification,
  adminCreateOrganisation,
  adminListAuditLogs,
  adminReviseNotification,
  adminVerifyNotification,
  listNotifications,
  listOrganisations,
  listRecruitmentExams,
} from "@/lib/api";
import { useSession } from "@/lib/use-session";

export default function AdminRecruitmentPage() {
  const session = useSession();
  const queryClient = useQueryClient();

  const [orgName, setOrgName] = useState("");
  const [orgShort, setOrgShort] = useState("");
  const [examOrgId, setExamOrgId] = useState("");
  const [examName, setExamName] = useState("");
  const [examSlug, setExamSlug] = useState("");
  const [notifExamId, setNotifExamId] = useState("");
  const [notifTitle, setNotifTitle] = useState("");
  const [notifAdvt, setNotifAdvt] = useState("");
  const [selectedNotifId, setSelectedNotifId] = useState("");
  const [revTitle, setRevTitle] = useState("");
  const [docTitle, setDocTitle] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const [dateLabel, setDateLabel] = useState("");
  const [dateType, setDateType] = useState<ExamDateType>("application_end");
  const [dateValue, setDateValue] = useState("");
  const [dateStatus, setDateStatus] = useState<DateStatus>("expected");
  const [dateSource, setDateSource] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const orgsQuery = useQuery({
    queryKey: ["recruitment-orgs"],
    queryFn: listOrganisations,
  });

  const examsQuery = useQuery({
    queryKey: ["recruitment-exams"],
    queryFn: listRecruitmentExams,
  });

  const notifsQuery = useQuery({
    queryKey: ["recruitment-notifications"],
    queryFn: listNotifications,
  });

  const auditQuery = useQuery({
    queryKey: ["admin-audit-logs", session.accessToken],
    queryFn: () => adminListAuditLogs(session.accessToken!),
    enabled: Boolean(session.accessToken),
    retry: false,
  });

  function refreshAll(message: string) {
    setError(null);
    setFeedback(message);
    void queryClient.invalidateQueries({ queryKey: ["recruitment-orgs"] });
    void queryClient.invalidateQueries({ queryKey: ["recruitment-exams"] });
    void queryClient.invalidateQueries({
      queryKey: ["recruitment-notifications"],
    });
    void queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
  }

  const orgMutation = useMutation({
    mutationFn: () =>
      adminCreateOrganisation(session.accessToken!, {
        name: orgName.trim(),
        shortName: orgShort.trim() ? orgShort.trim() : null,
      }),
    onSuccess: () => {
      setOrgName("");
      setOrgShort("");
      refreshAll("Organisation created.");
    },
    onError: (err) => setError(err.message),
  });

  const examMutation = useMutation({
    mutationFn: () =>
      adminCreateExam(session.accessToken!, {
        organisationId: examOrgId,
        name: examName.trim(),
        slug: examSlug.trim(),
      }),
    onSuccess: () => {
      setExamName("");
      setExamSlug("");
      refreshAll("Exam created.");
    },
    onError: (err) => setError(err.message),
  });

  const notifMutation = useMutation({
    mutationFn: () =>
      adminCreateNotification(session.accessToken!, {
        examId: notifExamId,
        title: notifTitle.trim(),
        advtNumber: notifAdvt.trim() ? notifAdvt.trim() : null,
      }),
    onSuccess: () => {
      setNotifTitle("");
      setNotifAdvt("");
      refreshAll("Notification created (Revision 1).");
    },
    onError: (err) => setError(err.message),
  });

  const verifyMutation = useMutation({
    mutationFn: () =>
      adminVerifyNotification(session.accessToken!, selectedNotifId),
    onSuccess: () => refreshAll("Notification verified."),
    onError: (err) => setError(err.message),
  });

  const reviseMutation = useMutation({
    mutationFn: () =>
      adminReviseNotification(session.accessToken!, selectedNotifId, {
        title: revTitle.trim(),
      }),
    onSuccess: () => {
      setRevTitle("");
      refreshAll("New revision created; previous revisions preserved.");
    },
    onError: (err) => setError(err.message),
  });

  const docMutation = useMutation({
    mutationFn: () =>
      adminAddSourceDocument(session.accessToken!, selectedNotifId, {
        title: docTitle.trim(),
        sourceUrl: docUrl.trim(),
        documentType: "pdf",
      }),
    onSuccess: () => {
      setDocTitle("");
      setDocUrl("");
      refreshAll("Source document attached.");
    },
    onError: (err) => setError(err.message),
  });

  const dateMutation = useMutation({
    mutationFn: () =>
      adminAddRecruitmentDate(session.accessToken!, selectedNotifId, {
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
      refreshAll("Recruitment date added.");
    },
    onError: (err) => setError(err.message),
  });

  if (session.loading) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading admin console...
        </div>
      </main>
    );
  }

  if (!session.accessToken) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6">
          <h1 className="text-lg font-semibold text-neutral-900">
            Admin Recruitment Console
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            Sign in with an admin account to manage recruitment data.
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

  if (auditQuery.isError) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
        >
          {auditQuery.error.message}
        </div>
      </main>
    );
  }

  function submitForm(event: FormEvent, fn: () => void) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    fn();
  }

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
      <header>
        <h1 className="text-xl font-semibold text-neutral-900">
          Admin Recruitment Entry &amp; Review
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          All changes are recorded in the immutable audit log with before/after
          values.
        </p>
      </header>

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      ) : null}

      {feedback ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {feedback}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <form
          onSubmit={(e) => submitForm(e, () => orgMutation.mutate())}
          className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5"
        >
          <h2 className="text-base font-semibold">1. Create Organisation</h2>
          <input
            type="text"
            required
            placeholder="Organisation name (e.g. ISRO)"
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            className="block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Short name (optional)"
            value={orgShort}
            onChange={(e) => setOrgShort(e.target.value)}
            className="block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={orgMutation.isPending}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Create organisation
          </button>
        </form>

        <form
          onSubmit={(e) => submitForm(e, () => examMutation.mutate())}
          className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5"
        >
          <h2 className="text-base font-semibold">2. Create Exam</h2>
          <select
            required
            value={examOrgId}
            onChange={(e) => setExamOrgId(e.target.value)}
            className="block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          >
            <option value="">Select organisation</option>
            {orgsQuery.data?.items.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Exam name"
            value={examName}
            onChange={(e) => setExamName(e.target.value)}
            className="block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            placeholder="slug-like-isro-sc"
            value={examSlug}
            onChange={(e) => setExamSlug(e.target.value)}
            className="block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={examMutation.isPending}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Create exam
          </button>
        </form>
      </div>

      <form
        onSubmit={(e) => submitForm(e, () => notifMutation.mutate())}
        className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5"
      >
        <h2 className="text-base font-semibold">3. Create Notification</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            required
            value={notifExamId}
            onChange={(e) => setNotifExamId(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          >
            <option value="">Select exam</option>
            {examsQuery.data?.items.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Notification title"
            value={notifTitle}
            onChange={(e) => setNotifTitle(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Advt number (optional)"
            value={notifAdvt}
            onChange={(e) => setNotifAdvt(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={notifMutation.isPending}
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
        >
          Create notification
        </button>
      </form>

      <section className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5">
        <h2 className="text-base font-semibold">
          4. Review, Revise, Link Documents &amp; Dates
        </h2>
        <select
          value={selectedNotifId}
          onChange={(e) => setSelectedNotifId(e.target.value)}
          className="block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
        >
          <option value="">Select a notification</option>
          {notifsQuery.data?.items.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title} (Rev {n.currentRevisionNumber})
            </option>
          ))}
        </select>

        {selectedNotifId ? (
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => verifyMutation.mutate()}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
              >
                Verify current revision
              </button>
            </div>

            <form
              onSubmit={(e) => submitForm(e, () => reviseMutation.mutate())}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                required
                placeholder="New revision title..."
                value={revTitle}
                onChange={(e) => setRevTitle(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium"
              >
                Create new revision
              </button>
            </form>

            <form
              onSubmit={(e) => submitForm(e, () => docMutation.mutate())}
              className="grid grid-cols-1 gap-2 sm:grid-cols-3"
            >
              <input
                type="text"
                required
                placeholder="Document title"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="url"
                required
                placeholder="https://..."
                value={docUrl}
                onChange={(e) => setDocUrl(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium"
              >
                Attach PDF document
              </button>
            </form>

            <form
              onSubmit={(e) => submitForm(e, () => dateMutation.mutate())}
              className="grid grid-cols-1 gap-2 sm:grid-cols-5"
            >
              <input
                type="text"
                required
                placeholder="Date label"
                value={dateLabel}
                onChange={(e) => setDateLabel(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <select
                value={dateType}
                onChange={(e) => setDateType(e.target.value as ExamDateType)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              >
                {ExamDateTypeSchema.options.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <select
                value={dateStatus}
                onChange={(e) => setDateStatus(e.target.value as DateStatus)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              >
                {DateStatusSchema.options.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Source URL/note"
                value={dateSource}
                onChange={(e) => setDateSource(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="sm:col-span-5 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
              >
                Add recruitment date
              </button>
            </form>
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <h2 className="text-base font-semibold">Audit Log</h2>
        {auditQuery.isPending ? (
          <p className="mt-2 text-sm text-neutral-600">Loading audit log...</p>
        ) : auditQuery.data?.items.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">No audit entries yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-200 text-xs">
            {auditQuery.data?.items.map((entry) => (
              <li key={entry.id} className="py-2.5">
                <span className="font-semibold uppercase">{entry.action}</span>{" "}
                · {entry.entityType} ({entry.entityId.slice(0, 8)}) · actor{" "}
                {entry.actorId.slice(0, 8)} · {entry.occurredAt.slice(0, 19)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
