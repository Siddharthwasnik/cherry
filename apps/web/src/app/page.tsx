import { CalendarClock, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { LandingCta } from "@/components/landing/landing-cta";
import { ThemeToggle } from "@/components/theme-toggle";

const FEATURES = [
  {
    icon: CalendarClock,
    title: "Deadlines with provenance",
    description:
      "Every date records its status and source. Expected dates are always badged as estimates until you verify them against the official notification.",
  },
  {
    icon: ShieldCheck,
    title: "Versioned eligibility",
    description:
      "Notification criteria live as versioned rules, never hard-coded. See your age on the cutoff date, effective age limits after relaxations and a reason for every check.",
  },
  {
    icon: Lock,
    title: "Privacy first",
    description:
      "Sensitive profile fields are stored only after explicit DPDP Act 2023 consent, never written to logs and deleted with your account.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-6">
        <Link
          href="/"
          className="rounded-sm text-sm font-bold uppercase tracking-widest text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400 dark:focus-visible:outline-red-400"
        >
          Cherry
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-14 px-6 pb-16 pt-6 sm:pt-12">
        <section className="space-y-5">
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            For Indian B.Tech CSE graduates &amp; government-job aspirants
          </p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
            Track exams, check eligibility, plan preparation.
          </h1>
          <p className="max-w-2xl text-base text-slate-600 dark:text-slate-400">
            Follow official notifications for government exams, banking and private IT
            roles. See which opportunities you qualify for, keep every deadline with its
            source and verification status, and stay ahead of the cutoff.
          </p>
          <LandingCta />
        </section>

        <section aria-labelledby="features-heading" className="space-y-5">
          <h2 id="features-heading" className="sr-only">
            What Cherry helps you do
          </h2>
          <ul className="grid gap-4 md:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <li
                  key={feature.title}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400"
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="mt-3 font-semibold">{feature.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                    {feature.description}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl border-t border-slate-200 px-6 py-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        Cherry · Built for Indian B.Tech CSE graduates and government-job aspirants.
        Sensitive details stay private to your account.
      </footer>
    </div>
  );
}
