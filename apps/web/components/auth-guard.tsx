"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useSession, type SessionState } from "@/lib/use-session";

export function AuthGuard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: (session: SessionState & { accessToken: string }) => ReactNode;
}) {
  const session = useSession();

  if (session.loading) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading session...
        </div>
      </main>
    );
  }

  if (!session.accessToken) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6">
          <h1 className="text-lg font-semibold text-neutral-900">{title}</h1>
          <p className="mt-2 text-sm text-neutral-600">{description}</p>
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

  return <>{children({ ...session, accessToken: session.accessToken })}</>;
}
