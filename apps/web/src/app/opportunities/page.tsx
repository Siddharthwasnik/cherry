import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { OpportunitiesView } from "@/components/opportunities/opportunities-view";

export const metadata: Metadata = {
  title: "Opportunities",
};

export default function OpportunitiesPage() {
  return (
    <AppShell>
      <OpportunitiesView />
    </AppShell>
  );
}
