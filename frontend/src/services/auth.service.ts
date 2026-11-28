import { apiFetch } from "@/lib/api";
import type { AdminIdentity, LoginResult } from "@/types/auth";

export const authService = {
  async login(email: string, password: string): Promise<LoginResult> {
    const response = await apiFetch<LoginResult>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    return response.data;
  },

  async logout(): Promise<void> {
    await apiFetch<{ loggedOut: boolean }>("/auth/logout", { method: "POST" });
  },

  async me(): Promise<AdminIdentity> {
    const response = await apiFetch<AdminIdentity>("/auth/me");
    return response.data;
  },
};
