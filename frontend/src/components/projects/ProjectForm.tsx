"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { projectStatusLabels, projectStatusOptions } from "@/constants/project";
import {
  useCreateProject,
  useProject,
  useProjectStatus,
  useUpdateProject,
} from "@/hooks/useProjects";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { projectFormSchema, type ProjectFormValues } from "@/validators/project";

export function ProjectForm({ id }: { id?: string }) {
  const router = useRouter();
  const query = useProject(id);
  const create = useCreateProject();
  const update = useUpdateProject(id ?? "");
  const statusMutation = useProjectStatus(id ?? "");

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      code: "",
      name: "",
      description: "",
      startDate: "",
      endDate: "",
      status: "ACTIVE",
    },
  });

  useEffect(() => {
    // Do not discard unsaved edits when an unrelated mutation refetches the project.
    if (!query.data || isDirty) return;
    reset({
      code: query.data.code,
      name: query.data.name,
      description: query.data.description ?? "",
      startDate: query.data.startDate ?? "",
      endDate: query.data.endDate ?? "",
      status: query.data.status,
    });
  }, [query.data, reset, isDirty]);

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
        description="Kode proyek harus unik. Setiap proyek akan memiliki katalog pemasukan dan pengeluaran tersendiri."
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
