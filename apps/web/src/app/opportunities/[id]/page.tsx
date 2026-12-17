import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { OpportunityDetailView } from "@/components/opportunities/opportunity-detail-view";

export const metadata: Metadata = {
  title: "Opportunity",
};

export default async function OpportunityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <AppShell>
      <OpportunityDetailView opportunityId={id} />
    </AppShell>
  );
}
