"use client";

import { DPDP_CONSENT_VERSION } from "@cherry/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  deleteMyAccount,
  exportMyData,
  fetchMe,
  grantConsent,
  withdrawConsent,
} from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

export default function AccountPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const [deleteText, setDeleteText] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ["me", session.accessToken],
    queryFn: () => fetchMe(session.accessToken!),
    enabled: Boolean(session.accessToken),
  });

  const grantMutation = useMutation({
    mutationFn: () =>
      grantConsent(session.accessToken!, {
        version: DPDP_CONSENT_VERSION,
        accepted: true,
      }),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => setActionError(err.message),
  });

  const withdrawMutation = useMutation({
    mutationFn: () => withdrawConsent(session.accessToken!),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["me"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err) => setActionError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      deleteMyAccount(session.accessToken!, { confirmation: "DELETE" }),
    onSuccess: async () => {
      const client = getSupabaseBrowserClient();
      if (client) {
        await client.auth.signOut();
      }
      queryClient.clear();
    },
    onError: (err) => setActionError(err.message),
  });

  async function handleExport() {
    if (!session.accessToken) return;
    setActionError(null);
    setExportMessage(null);
    try {
      const data = await exportMyData(session.accessToken);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `cherry-export-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setExportMessage("Data export downloaded.");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to export data.",
      );
    }
  }

  if (session.loading) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading account...
        </div>
      </main>
    );
  }

  if (!session.accessToken) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6">
          <h1 className="text-lg font-semibold text-neutral-900">Account</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Sign in to manage DPDP consent, export your data, or delete your
            account.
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
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <h1 className="text-xl font-semibold text-neutral-900">Account</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Signed in as <span className="font-medium">{session.email}</span>
        </p>

        {actionError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {actionError}
          </div>
        ) : null}

        {exportMessage ? (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {exportMessage}
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <h2 className="text-base font-semibold text-neutral-900">
          DPDP Act 2023 Consent
        </h2>

        {meQuery.isPending ? (
          <p className="mt-2 text-sm text-neutral-600">
            Checking consent status...
          </p>
        ) : meQuery.isError ? (
          <p className="mt-2 text-sm text-red-700">{meQuery.error.message}</p>
        ) : (
          <div className="mt-3 space-y-3 text-sm text-neutral-700">
            <p>
              Required version:{" "}
              <span className="font-mono">{meQuery.data.consent.requiredVersion}</span>
            </p>
            <p>
              Status:{" "}
              <span className="font-medium">
                {meQuery.data.consent.accepted ? "Granted" : "Not granted"}
              </span>
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              {!meQuery.data.consent.accepted ? (
                <button
                  type="button"
                  disabled={grantMutation.isPending}
                  onClick={() => grantMutation.mutate()}
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
                >
                  {grantMutation.isPending ? "Saving..." : "Grant consent"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={withdrawMutation.isPending}
                  onClick={() => withdrawMutation.mutate()}
                  className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  {withdrawMutation.isPending
                    ? "Withdrawing..."
                    : "Withdraw consent & erase sensitive fields"}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-6">
        <h2 className="text-base font-semibold text-neutral-900">Data export</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Download a JSON copy of your consents, profile, and tracked exams.
        </p>
        <button
          type="button"
          onClick={() => void handleExport()}
          className="mt-3 rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-100"
        >
          Export my data
        </button>
      </section>

      <section className="rounded-xl border border-red-200 bg-white p-6">
        <h2 className="text-base font-semibold text-red-800">Delete account</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Type <span className="font-mono font-semibold">DELETE</span> to
          permanently erase your profile, tracked exams, and consent history.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            type="text"
            aria-label="Type DELETE to confirm account deletion"
            placeholder="DELETE"
            value={deleteText}
            onChange={(e) => setDeleteText(e.target.value)}
            className="w-40 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={deleteText !== "DELETE" || deleteMutation.isPending}
            onClick={() => deleteMutation.mutate()}
            className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
          >
            {deleteMutation.isPending ? "Deleting..." : "Delete account"}
          </button>
        </div>
      </section>
    </main>
  );
}
