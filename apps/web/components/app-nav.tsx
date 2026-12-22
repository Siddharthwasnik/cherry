"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const navLinks = [
  { href: "/", label: "Overview" },
  { href: "/notifications", label: "Notifications" },
  { href: "/tracker", label: "Tracker" },
  { href: "/planner", label: "Planner" },
  { href: "/profile", label: "Profile" },
  { href: "/account", label: "Account" },
  { href: "/admin/recruitment", label: "Admin" },
] as const;

export function AppNav() {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();

  async function handleSignOut() {
    const client = getSupabaseBrowserClient();
    if (client) {
      await client.auth.signOut();
    }
    router.push("/login");
  }

  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="text-base font-semibold tracking-tight text-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900 rounded"
        >
          Cherry
        </Link>

        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center gap-2 text-sm sm:gap-4"
        >
          {navLinks.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded px-2 py-1 transition-colors focus:outline-none focus:ring-2 focus:ring-neutral-900 ${
                  active
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-700 hover:bg-neutral-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          {session.accessToken ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900"
            >
              Sign out
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900"
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
