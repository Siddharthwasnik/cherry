"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/hooks/use-session";

/**
 * Protects authenticated screens. While the session is loading a spinner is
 * shown; when there is no session the user is redirected to `/login` with a
 * `next` parameter so they return to the same page after signing in.
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { data: user, isLoading, isError, refetch } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isLoading && !isError && user === null) {
      const next = encodeURIComponent(pathname || "/dashboard");
      router.replace(`/login?next=${next}`);
    }
  }, [isLoading, isError, user, pathname, router]);

  if (isError) {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center"
      >
        <p className="text-base font-semibold">We couldn&apos;t load your session.</p>
        <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">
          Check your connection and try again.
        </p>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  if (isLoading || !user) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading your workspace…
      </div>
    );
  }

  return <>{children}</>;
}
