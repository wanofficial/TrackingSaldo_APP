"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  CircleCheck,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  catalogStatusLabels,
  catalogStatusStyles,
  flowTypeLabels,
  flowTypeStyles,
} from "@/constants/catalog";
import { projectStatusLabels } from "@/constants/project";
import {
  useCatalogStatus,
  useCatalogs,
  useCreateCatalog,
  useDeleteCatalog,
  useUpdateCatalog,
} from "@/hooks/useCatalogs";
import { useDebounce } from "@/hooks/useDebounce";
import { useProject } from "@/hooks/useProjects";
import { formatCurrency } from "@/lib/format";
import type { CatalogInput, CatalogStatus, CatalogWithSummary, FlowType } from "@/types/catalog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { catalogFormSchema, type CatalogFormValues } from "@/validators/catalog";

interface FilterState {
  type: FlowType | "";
  status: CatalogStatus | "";
  sortBy: "code" | "name" | "createdAt" | "status";
  sortOrder: "asc" | "desc";
}

function CatalogFormModal({
  projectId,
  catalog,
  onClose,
}: {
  projectId: string;
  catalog: CatalogWithSummary | null;
  onClose: () => void;
}) {
  const create = useCreateCatalog(projectId);
  const update = useUpdateCatalog(projectId, catalog?.id ?? "");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CatalogFormValues>({
    resolver: zodResolver(catalogFormSchema),
    defaultValues: {
      code: catalog?.code ?? "",
      name: catalog?.name ?? "",
      type: catalog?.type ?? "INCOME",
      description: catalog?.description ?? "",
      status: catalog?.status ?? "ACTIVE",
    },
  });

  const busy = isSubmitting || create.isPending || update.isPending;
  const submit = handleSubmit(async (values) => {
    const payload: CatalogInput = {
      code: values.code,
      name: values.name,
      type: catalog ? catalog.type : values.type,
      description: values.description?.trim() || null,
      status: values.status,
    };
    try {
      if (catalog) await update.mutateAsync(payload);
      else await create.mutateAsync(payload);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan katalog.");
    }
  });

  return (
    <Modal
      open
      title={catalog ? "Ubah Katalog" : "Tambah Katalog"}
      onClose={busy ? () => undefined : onClose}
      className="max-w-xl"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kode Katalog" required error={errors.code?.message} hint="Contoh: IN-BIAYA">
            <Input {...register("code")} placeholder="IN-BIAYA" disabled={busy} />
          </Field>
          <Field label="Nama Katalog" required error={errors.name?.message}>
            <Input {...register("name")} placeholder="Nama katalog" disabled={busy} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Jenis"
            required
            error={errors.type?.message}
            hint={catalog ? "Jenis tidak dapat diubah setelah katalog dibuat." : undefined}
          >
            <Select {...register("type")} disabled={busy || Boolean(catalog)}>
              <option value="INCOME">Pemasukan</option>
              <option value="EXPENSE">Pengeluaran</option>
            </Select>
          </Field>
          <Field label="Status" error={errors.status?.message}>
            <Select {...register("status")} disabled={busy}>
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Nonaktif</option>
            </Select>
          </Field>
        </div>
        <Field label="Deskripsi" error={errors.description?.message}>
          <Textarea
            {...register("description")}
            placeholder="Catatan opsional tentang katalog ini…"
            disabled={busy}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" loading={busy}>
            {catalog ? "Simpan Perubahan" : "Buat Katalog"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CatalogsView({ projectId }: { projectId: string }) {
  const projectQuery = useProject(projectId);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search);
  const [filters, setFilters] = useState<FilterState>({
    type: "",
    status: "",
    sortBy: "createdAt",
    sortOrder: "desc",
  });
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogWithSummary | null>(null);
  const [pendingStatus, setPendingStatus] = useState<{
    catalog: CatalogWithSummary;
    status: CatalogStatus;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CatalogWithSummary | null>(null);

  useEffect(() => setPage(1), [debouncedSearch, filters]);

  const query = useCatalogs(projectId, {
    page,
    limit: 10,
    search: debouncedSearch || undefined,
    type: filters.type || undefined,
    status: filters.status || undefined,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
  });
  const statusMutation = useCatalogStatus(projectId, pendingStatus?.catalog.id ?? "");
  const remove = useDeleteCatalog(projectId);

  const project = projectQuery.data;
  const readOnly = project?.status === "ARCHIVED";
  const catalogs = query.data?.items ?? [];
  const meta = query.data?.meta;

  if (projectQuery.isPending) return <TableSkeleton rows={5} />;
  if (projectQuery.isError || !project) {
    return <ErrorState message={projectQuery.error?.message ?? "Proyek tidak ditemukan."} />;
  }

  const openCreate = () => {
    if (readOnly) return;
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (catalog: CatalogWithSummary) => {
    if (readOnly) return;
    setEditing(catalog);
    setFormOpen(true);
  };

  return (
    <>
      <PageHeader
        eyebrow={project.code}
        title={`Katalog — ${project.name}`}
        description="Kelola daftar kategori pemasukan dan pengeluaran khusus proyek ini. Katalog dengan riwayat transaksi dapat dinonaktifkan, bukan dihapus."
        actions={
          <>
            <Link href={`/projects/${projectId}`}>
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4" />
                Detail proyek
              </Button>
            </Link>
            <Button size="sm" onClick={openCreate} disabled={readOnly}>
              <Plus className="h-4 w-4" />
              Tambah Katalog
            </Button>
          </>
        }
      />

      {readOnly && (
        <Card className="mb-5 border-warning/40 bg-[#fffaf0] p-4 text-sm text-mauve">
          Proyek ini berstatus <strong>{projectStatusLabels.ARCHIVED}</strong> dan bersifat read-only.
          Aktifkan kembali proyek untuk menambah atau mengubah katalog.
        </Card>
      )}

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_150px_150px_160px_130px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari kode, nama, atau deskripsi…"
              className="pl-9"
              aria-label="Cari katalog"
            />
          </div>
          <Select
            value={filters.type}
            onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value as FlowType | "" }))}
            aria-label="Filter jenis"
          >
            <option value="">Semua jenis</option>
            <option value="INCOME">Pemasukan</option>
            <option value="EXPENSE">Pengeluaran</option>
          </Select>
          <Select
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({ ...current, status: event.target.value as CatalogStatus | "" }))
            }
            aria-label="Filter status"
          >
            <option value="">Semua status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Nonaktif</option>
          </Select>
          <Select
            value={filters.sortBy}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                sortBy: event.target.value as FilterState["sortBy"],
              }))
            }
            aria-label="Urutkan berdasarkan"
          >
            <option value="createdAt">Terbaru dibuat</option>
            <option value="name">Nama katalog</option>
            <option value="code">Kode katalog</option>
            <option value="status">Status</option>
          </Select>
          <Select
            value={filters.sortOrder}
            onChange={(event) =>
              setFilters((current) => ({ ...current, sortOrder: event.target.value as "asc" | "desc" }))
            }
            aria-label="Arah pengurutan"
          >
            <option value="desc">Menurun</option>
            <option value="asc">Menaik</option>
          </Select>
        </div>
      </Card>

      {query.isPending ? (
        <Card className="overflow-hidden">
          <TableSkeleton rows={6} />
        </Card>
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
      ) : catalogs.length === 0 ? (
        <EmptyState
          title="Belum ada katalog"
          description={
            search || filters.type || filters.status
              ? "Tidak ada katalog yang cocok dengan filter saat ini."
              : "Buat katalog pemasukan dan pengeluaran pertama untuk proyek ini."
          }
          action={
            !readOnly && (
              <Button size="sm" onClick={openCreate}>
                Buat katalog
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-5 py-3">Katalog</th>
                  <th className="px-5 py-3">Jenis</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Transaksi</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-pink">
                {catalogs.map((catalog) => (
                  <tr key={catalog.id} className="transition hover:bg-blush/40">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-ink">{catalog.name}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-muted">{catalog.code}</p>
                      {catalog.description && (
                        <p className="mt-1 line-clamp-1 max-w-[280px] text-[11px] text-muted/80">
                          {catalog.description}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <Badge className={flowTypeStyles[catalog.type]}>
                        {flowTypeLabels[catalog.type]}
                      </Badge>
                    </td>
                    <td className="px-5 py-4">
                      <Badge className={catalogStatusStyles[catalog.status]}>
                        {catalogStatusLabels[catalog.status]}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-right tabular-nums text-muted">
                      {catalog.summary.transactionCount}
                    </td>
                    <td className="px-5 py-4 text-right font-semibold tabular-nums text-ink">
                      {formatCurrency(catalog.summary.totalAmount)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(catalog)}
                          disabled={readOnly}
                          className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label={`Ubah ${catalog.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingStatus({
                              catalog,
                              status: catalog.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
                            })
                          }
                          disabled={readOnly}
                          className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label={catalog.status === "ACTIVE" ? "Nonaktifkan" : "Aktifkan"}
                        >
                          {catalog.status === "ACTIVE" ? (
                            <Power className="h-4 w-4" />
                          ) : (
                            <CircleCheck className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(catalog)}
                          disabled={readOnly}
                          className="rounded-lg p-2 text-muted transition hover:bg-[#fdecef] hover:text-expense disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label={`Hapus ${catalog.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border-pink md:hidden">
            {catalogs.map((catalog) => (
              <div key={catalog.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{catalog.name}</p>
                  <p className="text-[11px] text-muted">{catalog.code}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums text-ink">
                    {formatCurrency(catalog.summary.totalAmount)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge className={flowTypeStyles[catalog.type]}>{flowTypeLabels[catalog.type]}</Badge>
                  <Badge className={catalogStatusStyles[catalog.status]}>
                    {catalogStatusLabels[catalog.status]}
                  </Badge>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => openEdit(catalog)}
                      className="text-xs font-semibold text-primary"
                    >
                      Ubah
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border-pink">
            <Pagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />
          </div>
        </Card>
      )}

      {formOpen && (
        <CatalogFormModal
          key={editing?.id ?? "new"}
          projectId={projectId}
          catalog={editing}
          onClose={() => setFormOpen(false)}
        />
      )}

      <ConfirmModal
        open={Boolean(pendingStatus)}
        title={pendingStatus?.status === "INACTIVE" ? "Nonaktifkan katalog?" : "Aktifkan katalog?"}
        description={
          <>
            <strong>{pendingStatus?.catalog.name}</strong> akan ditandai{" "}
            {pendingStatus?.status === "INACTIVE"
              ? "nonaktif. Katalog tidak dapat dipakai untuk transaksi baru, tetapi riwayatnya tetap tersimpan."
              : "aktif dan dapat digunakan kembali untuk transaksi baru."}
          </>
        }
        loading={statusMutation.isPending}
        onConfirm={() =>
          pendingStatus &&
          statusMutation.mutate(pendingStatus.status, {
            onSuccess: () => setPendingStatus(null),
            onError: (error) => toast.error(error.message),
          })
        }
        onCancel={() => setPendingStatus(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Hapus katalog?"
        description={
          <>
            <strong>{pendingDelete?.name}</strong> akan dihapus permanen jika belum memiliki
            riwayat transaksi. Katalog yang sudah dipakai tidak dapat dihapus.
          </>
        }
        confirmLabel="Ya, hapus"
        danger
        loading={remove.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          remove.mutate(pendingDelete.id, {
            onSuccess: () => setPendingDelete(null),
            onError: (error) => toast.error(error.message),
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
