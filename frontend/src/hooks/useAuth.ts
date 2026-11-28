import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminIdentity, LoginResult } from "@/types/auth";
import { authService } from "@/services/auth.service";

export const authKeys = {
  me: ["auth", "me"] as const,
};

export function useMe() {
  return useQuery<AdminIdentity | null>({
    queryKey: authKeys.me,
    queryFn: authService.me,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation<LoginResult, Error, { email: string; password: string }>({
    mutationFn: ({ email, password }) => authService.login(email, password),
    onSuccess: (result) => {
      const identity: AdminIdentity = { id: result.id, email: result.email };
      queryClient.setQueryData(authKeys.me, identity);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.logout,
    onSettled: () => {
      queryClient.setQueryData(authKeys.me, null);
    },
  });
}
