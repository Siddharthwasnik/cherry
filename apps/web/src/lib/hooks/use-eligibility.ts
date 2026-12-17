"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RuleVersionInput } from "@cherry/shared";
import { ApiClientError } from "@/lib/api";
import { eligibilityApi } from "@/lib/endpoints";
import type { EligibilityIndexResponse, EligibilityResponse, RuleVersion } from "@/types";

export type EligibilityPreviewResult =
  | { status: "ok"; data: EligibilityResponse }
  | { status: "profile_required" };

const eligibilityKey = ["eligibility"] as const;

export function eligibilityDetailKey(opportunityId: string) {
  return [...eligibilityKey, "detail", opportunityId] as const;
}

export function eligibilityRulesKey(opportunityId: string) {
  return [...eligibilityKey, "rules", opportunityId] as const;
}

export function eligibilityIndexKey() {
  return [...eligibilityKey, "index"] as const;
}

/** Eligibility for every tracked opportunity (requires a saved profile). */
export function useEligibilityIndex() {
  return useQuery<EligibilityIndexResponse>({
    queryKey: eligibilityIndexKey(),
    queryFn: () => eligibilityApi.index(),
  });
}

/**
 * Eligibility preview for one opportunity. A 409 PROFILE_REQUIRED becomes a
 * normal "profile_required" result so the UI can link to the profile form
 * instead of showing an error.
 */
export function useEligibilityPreview(opportunityId: string) {
  return useQuery<EligibilityPreviewResult>({
    queryKey: eligibilityDetailKey(opportunityId),
    queryFn: async () => {
      try {
        const data = await eligibilityApi.evaluate(opportunityId);
        return { status: "ok", data };
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "PROFILE_REQUIRED") {
          return { status: "profile_required" };
        }
        throw error;
      }
    },
    enabled: opportunityId.length > 0,
  });
}

export function useRuleVersions(opportunityId: string) {
  return useQuery<RuleVersion[]>({
    queryKey: eligibilityRulesKey(opportunityId),
    queryFn: async () => (await eligibilityApi.listRules(opportunityId)).rules,
    enabled: opportunityId.length > 0,
  });
}

export function useCreateRuleVersion(opportunityId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: RuleVersionInput) => eligibilityApi.createRule(opportunityId, input),
    onSuccess: async () => {
      // Covers this opportunity's preview/rules, the eligibility index and
      // dashboard eligibility counters.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: eligibilityKey }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
}
