"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

type ConfirmState =
  | { status: "verifying" }
  | { status: "confirmed" }
  | { status: "error"; message: string };

function ConfirmContent() {
  const searchParams = useSearchParams();
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const code = searchParams.get("code");

  const [state, setState] = useState<ConfirmState>(() =>
    tokenHash && rawType
      ? { status: "verifying" }
      : code
        ? { status: "verifying" }
        : {
            status: "error",
            message: "Missing confirmation token or code.",
          },
  );

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      return;
    }

    let active = true;

    async function verify() {
      if (!client) return;
      try {
        if (tokenHash && rawType) {
          const { error } = await client.auth.verifyOtp({
            token_hash: tokenHash,
            type: rawType,
          });
          if (!active) return;
          if (error) {
            setState({ status: "error", message: error.message });
          } else {
            setState({ status: "confirmed" });
          }
          return;
        }

        if (code) {
          const { error } = await client.auth.exchangeCodeForSession(code);
          if (!active) return;
          if (error) {
            setState({ status: "error", message: error.message });
          } else {
            setState({ status: "confirmed" });
          }
        }
      } catch {
        if (active) {
          setState({
            status: "error",
            message: "Unable to verify email confirmation link.",
          });
        }
      }
    }

    if ((tokenHash && rawType) || code) {
      void verify();
    }

    return () => {
      active = false;
    };
  }, [tokenHash, rawType, code]);

  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-neutral-900">
          Email confirmation
        </h1>

        {state.status === "verifying" ? (
          <p className="mt-3 text-sm text-neutral-600">
            Verifying your email address...
          </p>
        ) : state.status === "confirmed" ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              Your email is confirmed. You can now access your profile and
              personal exam tracker.
            </div>
            <Link
              href="/tracker"
              className="inline-block rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
            >
              Open exam tracker
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              {state.message}
            </div>
            <Link
              href="/login"
              className="inline-block text-sm font-medium text-neutral-900 underline underline-offset-2"
            >
              Back to sign in
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

export default function AuthConfirmPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-md px-4 py-10">
          <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
            Verifying your email address...
          </div>
        </main>
      }
    >
      <ConfirmContent />
    </Suspense>
  );
}
