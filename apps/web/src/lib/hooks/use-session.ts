"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LoginInput, RegisterInput } from "@cherry/shared";
import { ApiClientError } from "@/lib/api";
import { authApi } from "@/lib/endpoints";
import type { User } from "@/types";

export const SESSION_QUERY_KEY = ["me"] as const;

/**
 * Current signed-in user, or `null` when the session cookie is missing/expired
 * (a 401 is a normal signed-out state, not a query error).
 */
export function useSession() {
  return useQuery<User | null>({
    queryKey: SESSION_QUERY_KEY,
    queryFn: async () => {
      try {
        const { user } = await authApi.me();
        return user;
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 401) {
          return null;
        }
        throw error;
      }
    },
    retry: false,
    staleTime: 60_000,
  });
}

function resetToSession(
  queryClient: ReturnType<typeof useQueryClient>,
  user: User | null
): void {
  // Drop any cached data belonging to the previous user before switching.
  queryClient.removeQueries();
  queryClient.setQueryData(SESSION_QUERY_KEY, user);
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: LoginInput) => authApi.login(input),
    onSuccess: (data) => resetToSession(queryClient, data.user),
  });
}

export function useRegister() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: RegisterInput) => authApi.register(input),
    onSuccess: (data) => resetToSession(queryClient, data.user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authApi.logout(),
    onSuccess: () => resetToSession(queryClient, null),
  });
}
