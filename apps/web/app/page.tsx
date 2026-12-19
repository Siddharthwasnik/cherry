import { HealthCard } from "@/components/health-card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 px-6 py-12">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-neutral-500">
          Phase 0 · Foundation
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Cherry</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">
          Track Indian government recruitment notifications, check eligibility,
          and plan your preparation.
        </p>
      </header>
      <HealthCard />
    </main>
  );
}
