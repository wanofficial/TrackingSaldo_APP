import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminIdentity, LoginResult } from "@/types/auth";
import { authService } from "@/services/auth.service";

export const authKeys = {
  me: ["auth", "me"] as const,
};

export function clearSession(queryClient: ReturnType<typeof useQueryClient>): void {
  // A different admin must never see cached data from the previous session.
  queryClient.clear();
  queryClient.setQueryData(authKeys.me, null);
}

export function useMe() {
  return useQuery<AdminIdentity | null>({
    queryKey: authKeys.me,
    queryFn: authService.me,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation<LoginResult, Error, { email: string; password: string }>({
    mutationFn: ({ email, password }) => authService.login(email, password),
    onSuccess: (result) => {
      clearSession(queryClient);
      const identity: AdminIdentity = { id: result.id, email: result.email };
      queryClient.setQueryData(authKeys.me, identity);
    },
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: authService.logout,
  });
}
