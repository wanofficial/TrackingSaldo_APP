"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LockKeyhole, Mail, Sparkles, WalletCards } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { loginFormSchema, type LoginFormValues } from "@/validators/auth";

export function LoginView() {
  const { login } = useAuth();
  const [serverError, setServerError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: "", password: "" },
  });

  const submit = handleSubmit(async (values) => {
    setServerError("");
    try {
      await login(values.email, values.password);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Gagal masuk. Coba lagi.");
    }
  });

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-app-bg px-4 py-10">
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-soft-pink/50 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-blush/70 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-deep text-white shadow-[0_12px_28px_-10px_rgba(185,77,118,0.9)]">
            <WalletCards className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">TrackingSaldo</h1>
          <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-muted">
            Financial suite
          </p>
        </div>

        <div className="rounded-2xl border border-border-pink bg-white/95 p-7 shadow-[0_24px_60px_-30px_rgba(185,77,118,0.55)] backdrop-blur">
          <div className="mb-6">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-blush px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-primary-deep">
              <Sparkles className="h-3 w-3" />
              Area admin
            </div>
            <h2 className="text-lg font-bold text-ink">Selamat datang kembali</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Masuk untuk mengelola proyek, transaksi, dan laporan keuangan Anda.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Email" required error={errors.email?.message}>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  {...register("email")}
                  type="email"
                  autoComplete="username"
                  placeholder="admin@contoh.com"
                  className="pl-9"
                  aria-invalid={Boolean(errors.email)}
                />
              </div>
            </Field>

            <Field label="Password" required error={errors.password?.message}>
              <div className="relative">
                <LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  {...register("password")}
                  type="password"
                  autoComplete="current-password"
                  placeholder="Minimal 8 karakter"
                  className="pl-9"
                  aria-invalid={Boolean(errors.password)}
                />
              </div>
            </Field>

            {serverError && (
              <p
                role="alert"
                className="rounded-xl border border-expense/20 bg-expense/5 px-3 py-2 text-xs font-medium text-expense"
              >
                {serverError}
              </p>
            )}

            <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
              Masuk
            </Button>
          </form>

          <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
            Akses hanya untuk administrator. Kredensial dibuat melalui perintah CLI, bukan melalui
            halaman publik.
          </p>
        </div>
      </div>
    </main>
  );
}
