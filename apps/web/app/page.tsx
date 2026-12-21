import Link from "next/link";
import { HealthCard } from "@/components/health-card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-2xl flex-col justify-center gap-6 px-4 py-10 sm:px-6">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-neutral-500">
          Track · Check eligibility · Prepare
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Cherry</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">
          Track Indian government recruitment notifications, check eligibility,
          and plan your preparation.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Link
          href="/tracker"
          className="rounded-xl border border-neutral-200 bg-white p-4 text-sm font-medium text-neutral-900 hover:border-neutral-400"
        >
          Exam Tracker
          <p className="mt-1 text-xs font-normal text-neutral-600">
            Track dates and syllabus checklists
          </p>
        </Link>
        <Link
          href="/profile"
          className="rounded-xl border border-neutral-200 bg-white p-4 text-sm font-medium text-neutral-900 hover:border-neutral-400"
        >
          Candidate Profile
          <p className="mt-1 text-xs font-normal text-neutral-600">
            Manage DOB, category &amp; DPDP consent
          </p>
        </Link>
        <Link
          href="/account"
          className="rounded-xl border border-neutral-200 bg-white p-4 text-sm font-medium text-neutral-900 hover:border-neutral-400"
        >
          Account &amp; Privacy
          <p className="mt-1 text-xs font-normal text-neutral-600">
            Consent, data export &amp; deletion
          </p>
        </Link>
      </div>

      <HealthCard />
    </main>
  );
}
