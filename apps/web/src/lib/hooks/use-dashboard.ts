"use client";

import { useQuery } from "@tanstack/react-query";
import { dashboardApi } from "@/lib/endpoints";
import type { DashboardResponse } from "@/types";

export const DASHBOARD_QUERY_KEY = ["dashboard"] as const;

/** Summary counts, upcoming dates, recent updates and eligibility counters. */
export function useDashboard() {
  return useQuery<DashboardResponse>({
    queryKey: DASHBOARD_QUERY_KEY,
    queryFn: () => dashboardApi.get(),
  });
}
