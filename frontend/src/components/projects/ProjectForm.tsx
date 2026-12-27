"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { projectStatusLabels, projectStatusOptions } from "@/constants/project";
import {
  useCreateProject,
  useProject,
  useProjectStatus,
  useUpdateProject,
} from "@/hooks/useProjects";
import { useSaldos } from "@/hooks/useSaldos";
import { formatCurrency } from "@/lib/format";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { projectFormSchema, type ProjectFormValues } from "@/validators/project";

export function ProjectForm({ id, defaultSaldoId }: { id?: string; defaultSaldoId?: string }) {
  const router = useRouter();
  const query = useProject(id);
  const saldosQuery = useSaldos({ limit: 100, sortBy: "name", sortOrder: "asc" });
  const create = useCreateProject();
  const update = useUpdateProject(id ?? "");
  const statusMutation = useProjectStatus(id ?? "");

  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      saldoId: defaultSaldoId ?? "",
      code: "",
      name: "",
      description: "",
      startDate: "",
      endDate: "",
      status: "ACTIVE",
    },
  });

  const selectedSaldoId = useWatch({ control, name: "saldoId" });
  const saldoLocked = Boolean(id && (query.data?.summary.transactionCount ?? 0) > 0);

  useEffect(() => {
    // Do not discard unsaved edits when an unrelated mutation refetches the project.
    if (!query.data || isDirty) return;
    reset({
      saldoId: query.data.saldoId,
      code: query.data.code,
      name: query.data.name,
      description: query.data.description ?? "",
      startDate: query.data.startDate ?? "",
      endDate: query.data.endDate ?? "",
      status: query.data.status,
    });
  }, [query.data, reset, isDirty]);

  useEffect(() => {
    // Preselect the fund from the URL (or the first one) once the list
    // arrives. Controlled select keeps showing it even though options load
    // asynchronously; edit forms get their value from the reset effect above.
    if (id) return;
    const available = saldosQuery.data?.items;
    if (!available || available.length === 0) return;
    if (available.some((saldo) => saldo.id === selectedSaldoId)) return;
    const next = available.find((saldo) => saldo.id === defaultSaldoId)?.id ?? available[0]?.id;
    if (next) setValue("saldoId", next);
  }, [id, selectedSaldoId, saldosQuery.data, defaultSaldoId, setValue]);

  if (id && query.isPending) return <LoadingState label="Memuat proyek…" />;
  if (id && query.isError) {
    return <ErrorState message={query.error.message} onRetry={() => query.refetch()} />;
  }

  if (id && query.data?.status === "ARCHIVED") {
    return (
      <>
        <PageHeader eyebrow="Financial Management" title="Ubah Proyek" description="Proyek arsip bersifat read-only." />
        <EmptyState
          title="Proyek diarsipkan"
          description="Aktifkan kembali proyek ini untuk mengubah datanya."
          action={
            <Button
              size="sm"
              loading={statusMutation.isPending}
              onClick={() => {
                statusMutation.mutate("ACTIVE", {
                  onSuccess: () => query.refetch(),
                  onError: (error) => toast.error(error.message),
                });
              }}
            >
              Aktifkan kembali
            </Button>
          }
        />
      </>
    );
  }

  const submit = handleSubmit(async (values) => {
    const payload = {
      saldoId: values.saldoId,
      code: values.code,
      name: values.name,
      description: values.description?.trim() || null,
      startDate: values.startDate || null,
      endDate: values.endDate || null,
      status: values.status,
    };
    try {
      if (id) await update.mutateAsync(payload);
      else await create.mutateAsync(payload);
      router.push("/projects");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan proyek.");
    }
  });

  const busy = isSubmitting || create.isPending || update.isPending;

  return (
    <>
      <PageHeader
        eyebrow="Financial Management"
        title={id ? "Ubah Proyek" : "Tambah Proyek"}
        description="Kode proyek harus unik. Setiap proyek berada di bawah satu saldo dan memiliki katalog pemasukan dan pengeluaran tersendiri."
        actions={
          <Link
            href="/projects"
            className={buttonClassName({ variant: "outline", size: "sm" })}
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali
          </Link>
        }
      />

      <form onSubmit={submit} noValidate className="max-w-3xl">
        <Card>
          <CardHeader>
            <CardTitle>Informasi proyek</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <Field
              label="Saldo Induk"
              required
              error={errors.saldoId?.message}
              hint={
                saldoLocked
                  ? "Proyek sudah memiliki transaksi, jadi saldo tidak dapat dipindahkan."
                  : "Proyek dikelompokkan sebagai katalog di bawah saldo ini."
              }
            >
              <Controller
                control={control}
                name="saldoId"
                render={({ field }) => (
                  <Select {...field} disabled={busy || saldoLocked}>
                    <option value="">Pilih saldo…</option>
                    {(saldosQuery.data?.items ?? []).map((saldo) => (
                      <option key={saldo.id} value={saldo.id}>
                        {saldo.name} ({saldo.code}) — {formatCurrency(saldo.balance)}
                      </option>
                    ))}
                  </Select>
                )}
              />
            </Field>
            {saldosQuery.data && saldosQuery.data.items.length === 0 && (
              <p className="text-xs text-muted">
                Belum ada saldo.{" "}
                <Link href="/saldos" className="font-semibold text-primary hover:text-primary-deep">
                  Buat saldo terlebih dahulu
                </Link>
                .
              </p>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Kode Proyek" required error={errors.code?.message} hint="Contoh: PROJEK-001">
                <Input
                  {...register("code")}
                  placeholder="PROJEK-001"
                  disabled={busy}
                  aria-invalid={Boolean(errors.code)}
                />
              </Field>
              <Field label="Nama Proyek" required error={errors.name?.message}>
                <Input
                  {...register("name")}
                  placeholder="Nama proyek"
                  disabled={busy}
                  aria-invalid={Boolean(errors.name)}
                />
              </Field>
            </div>

            <Field label="Deskripsi" error={errors.description?.message}>
              <Textarea
                {...register("description")}
                placeholder="Tambahkan catatan atau ruang lingkup proyek…"
                disabled={busy}
                aria-invalid={Boolean(errors.description)}
              />
            </Field>

            <div className="grid gap-5 sm:grid-cols-3">
              <Field label="Tanggal Mulai" error={errors.startDate?.message}>
                <Input type="date" {...register("startDate")} disabled={busy} />
              </Field>
              <Field label="Tanggal Selesai" error={errors.endDate?.message}>
                <Input type="date" {...register("endDate")} disabled={busy} />
              </Field>
              <Field label="Status" error={errors.status?.message}>
                <Select {...register("status")} disabled={busy}>
                  {projectStatusOptions.map((option) => (
                    <option key={option} value={option}>
                      {projectStatusLabels[option]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </CardContent>
        </Card>

        <div className="mt-5 flex justify-end gap-2">
          <Link href="/projects" className={buttonClassName({ variant: "ghost" })}>
            Batal
          </Link>
          <Button type="submit" loading={busy}>
            <Save className="h-4 w-4" />
            {id ? "Simpan Perubahan" : "Buat Proyek"}
          </Button>
        </div>
      </form>
    </>
  );
}
