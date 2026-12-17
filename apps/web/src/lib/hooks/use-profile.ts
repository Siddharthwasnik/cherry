"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ProfileInput } from "@cherry/shared";
import { profileApi } from "@/lib/endpoints";
import type { CandidateProfile } from "@/types";

export const PROFILE_QUERY_KEY = ["profile"] as const;

/** Saved candidate profile, or `null` before the user has saved one. */
export function useProfile() {
  return useQuery<CandidateProfile | null>({
    queryKey: PROFILE_QUERY_KEY,
    queryFn: async () => (await profileApi.get()).profile,
  });
}

/** Eligibility checks and dashboard counters depend on profile + rule data. */
export function invalidateProfileDependents(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["eligibility"] }),
  ]);
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ProfileInput) => profileApi.update(input),
    onSuccess: async ({ profile }) => {
      queryClient.setQueryData(PROFILE_QUERY_KEY, profile);
      await invalidateProfileDependents(queryClient);
    },
  });
}
