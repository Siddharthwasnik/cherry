import type { Metadata } from "next";
import { EligibilityView } from "@/components/eligibility/eligibility-view";
import { AppShell } from "@/components/layout/app-shell";

export const metadata: Metadata = {
  title: "Eligibility",
};

export default function EligibilityPage() {
  return (
    <AppShell>
      <EligibilityView />
    </AppShell>
  );
}
