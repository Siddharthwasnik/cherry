"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  CreateOpportunityInput,
  OpportunityListQueryInput,
  RecruitmentDateInput,
  UpdateDateInput,
  UpdateOpportunityInput,
} from "@cherry/shared";
import { opportunityApi } from "@/lib/endpoints";
import type { OpportunityListResponse, Opportunity } from "@/types";

export const opportunityKeys = {
  /** Prefix for every opportunity list/filter query. */
  lists: ["opportunities"] as const,
  list: (filters: OpportunityListQueryInput) => ["opportunities", filters] as const,
  detail: (id: string) => ["opportunity", id] as const,
};

export function useOpportunities(filters: OpportunityListQueryInput) {
  return useQuery<OpportunityListResponse>({
    queryKey: opportunityKeys.list(filters),
    queryFn: () => opportunityApi.list(filters),
    // Keep the previous page visible while the next page/filter loads.
    placeholderData: keepPreviousData,
  });
}

export function useOpportunity(id: string, enabled = true) {
  return useQuery<Opportunity>({
    queryKey: opportunityKeys.detail(id),
    queryFn: async () => (await opportunityApi.get(id)).opportunity,
    enabled: enabled && id.length > 0,
  });
}

/** Invalidate list pages plus everything derived from opportunity data. */
function invalidateDerived(queryClient: QueryClient, includeEligibility: boolean) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: opportunityKeys.lists }),
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    ...(includeEligibility
      ? [queryClient.invalidateQueries({ queryKey: ["eligibility"] })]
      : []),
  ]);
}

export function useCreateOpportunity() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateOpportunityInput) => opportunityApi.create(input),
    onSuccess: async ({ opportunity }) => {
      queryClient.setQueryData(opportunityKeys.detail(opportunity.id), opportunity);
      await invalidateDerived(queryClient, true);
    },
  });
}

export function useUpdateOpportunity() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateOpportunityInput }) =>
      opportunityApi.update(id, input),
    onSuccess: async ({ opportunity }) => {
      queryClient.setQueryData(opportunityKeys.detail(opportunity.id), opportunity);
      await invalidateDerived(queryClient, true);
    },
  });
}

export function useDeleteOpportunity() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => opportunityApi.remove(id),
    onSuccess: async (_data, id) => {
      queryClient.removeQueries({ queryKey: opportunityKeys.detail(id) });
      await invalidateDerived(queryClient, true);
    },
  });
}

function invalidateDateViews(queryClient: QueryClient, opportunityId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: opportunityKeys.detail(opportunityId) }),
    queryClient.invalidateQueries({ queryKey: opportunityKeys.lists }),
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
  ]);
}

export function useAddDate(opportunityId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: RecruitmentDateInput) => opportunityApi.addDate(opportunityId, input),
    onSuccess: () => invalidateDateViews(queryClient, opportunityId),
  });
}

export function useUpdateDate(opportunityId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ dateId, input }: { dateId: string; input: UpdateDateInput }) =>
      opportunityApi.updateDate(opportunityId, dateId, input),
    onSuccess: () => invalidateDateViews(queryClient, opportunityId),
  });
}

export function useDeleteDate(opportunityId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dateId: string) => opportunityApi.removeDate(opportunityId, dateId),
    onSuccess: () => invalidateDateViews(queryClient, opportunityId),
  });
}
