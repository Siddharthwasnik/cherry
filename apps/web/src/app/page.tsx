export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-10 px-6 py-16">
      <header className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-widest text-red-600 dark:text-red-400">
          Cherry
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Track exams, check eligibility, plan preparation.
        </h1>
        <p className="max-w-2xl text-base text-slate-600 dark:text-slate-400">
          Built for Indian B.Tech CSE graduates and government-job aspirants. Follow
          official notifications, see which opportunities you qualify for, and keep
          every deadline with its source and verification status.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Date provenance</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Every date records its status and source. Expected dates are always
            badged as estimates.
          </p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Versioned eligibility</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Criteria live as versioned data, with transparent per-rule explanations
            and no hard-coded rules.
          </p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Privacy first</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Sensitive profile fields are stored only after explicit DPDP consent and
            are never written to logs.
          </p>
        </article>
      </section>

      <footer className="text-xs text-slate-500 dark:text-slate-500">
        Phase 1 backend is available at <code>/api/v1</code>. Dashboard, auth and
        tracker screens are next.
      </footer>
    </main>
  );
}
