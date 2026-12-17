"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/lib/hooks/use-session";

const PRIMARY_LINK_CLASSES =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-red-600 px-5 text-sm font-medium text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:bg-red-500 dark:hover:bg-red-400 dark:focus-visible:outline-red-400";

const OUTLINE_LINK_CLASSES =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

/**
 * Landing call-to-action. Shown as a client check against the session cookie:
 * signed-in visitors get "Open dashboard", everyone else gets register/login.
 */
export function LandingCta() {
  const { data: user, isLoading } = useSession();

  if (isLoading) {
    return (
      <div role="status" aria-live="polite" className="flex flex-wrap gap-3">
        <Skeleton className="h-11 w-48 rounded-lg" />
        <Skeleton className="h-11 w-32 rounded-lg" />
        <span className="sr-only">Checking your session…</span>
      </div>
    );
  }

  if (user) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/dashboard" className={PRIMARY_LINK_CLASSES}>
          Open dashboard
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Signed in as{" "}
          <span className="font-medium text-slate-900 dark:text-slate-100">{user.name}</span>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-3">
      <Link href="/register" className={PRIMARY_LINK_CLASSES}>
        Create free account
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <Link href="/login" className={OUTLINE_LINK_CLASSES}>
        Sign in
      </Link>
    </div>
  );
}
