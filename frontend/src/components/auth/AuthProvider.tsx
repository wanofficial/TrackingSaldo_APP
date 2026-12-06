"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { clearSession, useLogin, useLogout, useMe } from "@/hooks/useAuth";
import { setUnauthorizedHandler } from "@/lib/api";
import type { AdminIdentity } from "@/types/auth";

interface AuthContextValue {
  admin: AdminIdentity | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const me = useMe();
  const { mutateAsync: loginRequest } = useLogin();
  const { mutateAsync: logoutRequest } = useLogout();

  const isLoginPage = pathname === "/login";
  const admin = me.data ?? null;

  const login = useCallback(
    async (email: string, password: string) => {
      await loginRequest({ email, password });
    },
    [loginRequest],
  );

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // Even when the server call fails, do not leave stale private data cached.
      toast.error("Gagal mengakhiri sesi di server. Data lokal tetap dibersihkan.");
    } finally {
      clearSession(queryClient);
      router.replace("/login");
    }
  }, [logoutRequest, queryClient, router]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession(queryClient);
      if (window.location.pathname !== "/login") router.replace("/login");
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient, router]);

  useEffect(() => {
    if (me.isPending) return;
    if (isLoginPage) {
      if (admin) router.replace("/dashboard");
      return;
    }
    if (!admin) router.replace("/login");
  }, [me.isPending, isLoginPage, admin, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      admin,
      isAuthenticated: Boolean(admin),
      isLoading: me.isPending,
      login,
      logout,
    }),
    [admin, me.isPending, login, logout],
  );

  if (!isLoginPage && me.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app-bg">
        <div className="flex flex-col items-center gap-3 text-muted">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="text-sm">Memeriksa sesi…</p>
        </div>
      </div>
    );
  }

  return <AuthContext value={value}>{children}</AuthContext>;
}
