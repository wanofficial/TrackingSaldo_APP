"use client";

import { Archive, Eye, FolderPlus, FolderTree, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
  useDeleteProject,
  useProjects,
  useProjectStatus,
} from "@/hooks/useProjects";
import { useDebounce } from "@/hooks/useDebounce";
import { useListPage } from "@/hooks/useListPage";
import { useSaldos } from "@/hooks/useSaldos";
import { projectStatusLabels, projectStatusOptions, projectStatusStyles } from "@/constants/project";
import { formatCurrency, formatDate } from "@/lib/format";
import type { ProjectStatus, ProjectWithSummary } from "@/types/project";
import { Badge } from "@/components/ui/badge";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { ConfirmModal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";

export function ProjectsView() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search);
  const [status, setStatus] = useState<ProjectStatus | "">("");
  const [saldoId, setSaldoId] = useState("");
  const [sortBy, setSortBy] = useState<"code" | "name" | "createdAt" | "status">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [pendingDelete, setPendingDelete] = useState<ProjectWithSummary | null>(null);
  const [pendingStatus, setPendingStatus] = useState<{
    project: ProjectWithSummary;
    status: ProjectStatus;
  } | null>(null);

  const filterKey = `${debouncedSearch}|${status}|${saldoId}|${sortBy}|${sortOrder}`;
  const { page, setPage, clampTo } = useListPage(filterKey);

  const saldosQuery = useSaldos({ limit: 100, sortBy: "name", sortOrder: "asc" });
  const query = useProjects({
    page,
    limit: 10,
    search: debouncedSearch || undefined,
    status: status || undefined,
    saldoId: saldoId || undefined,
    sortBy,
    sortOrder,
  });
  const remove = useDeleteProject();
  const setProjectStatus = useProjectStatus(pendingStatus?.project.id ?? "");

  const projects = query.data?.items ?? [];
  const meta = query.data?.meta;

  const confirmDelete = () => {
    if (!pendingDelete || pendingDelete.status === "ARCHIVED") return;
    const id = pendingDelete.id;
    remove.mutate(id, {
      onSuccess: () => setPendingDelete(null),
      onError: (error) => toast.error(error.message),
    });
  };

  const confirmStatus = () => {
    if (!pendingStatus) return;
    const nextStatus = pendingStatus.status;
    setProjectStatus.mutate(nextStatus, {
      onSuccess: () => setPendingStatus(null),
      onError: (error) => toast.error(error.message),
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Financial Management"
        title="Projects"
        description="Kelola proyek beserta katalog pemasukan dan pengeluarannya. Setiap proyek berada di bawah satu saldo, dan dana saldo diperbarui otomatis dari transaksi."
        actions={
          <Link
            href="/projects/new"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white shadow-[0_8px_20px_-10px_rgba(217,108,145,0.9)] transition hover:bg-primary-deep"
          >
            <FolderPlus className="h-4 w-4" />
            Tambah Proyek
          </Link>
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_160px_170px_170px_130px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari kode, nama, atau deskripsi…"
              className="pl-9"
              aria-label="Cari proyek"
            />
          </div>
          <Select
            value={saldoId}
            onChange={(event) => setSaldoId(event.target.value)}
            aria-label="Filter saldo"
          >
            <option value="">Semua saldo</option>
            {(saldosQuery.data?.items ?? []).map((saldo) => (
              <option key={saldo.id} value={saldo.id}>
                {saldo.name}
              </option>
            ))}
          </Select>
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value as ProjectStatus | "")}
            aria-label="Filter status"
          >
            <option value="">Semua status</option>
            {projectStatusOptions.map((option) => (
              <option key={option} value={option}>
                {projectStatusLabels[option]}
              </option>
            ))}
          </Select>
          <Select
            value={sortBy}
            onChange={(event) =>
              setSortBy(event.target.value as "code" | "name" | "createdAt" | "status")
            }
            aria-label="Urutkan berdasarkan"
          >
            <option value="createdAt">Terbaru dibuat</option>
            <option value="name">Nama proyek</option>
            <option value="code">Kode proyek</option>
            <option value="status">Status</option>
          </Select>
          <Select
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value as "asc" | "desc")}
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
      ) : projects.length === 0 ? (
        <EmptyState
          title="Belum ada proyek"
          description={
            search || status
              ? "Tidak ada proyek yang cocok dengan filter saat ini."
              : "Mulai dengan membuat proyek pertama Anda, lalu tambahkan katalog pemasukan dan pengeluaran."
          }
          action={
            <Link href="/projects/new" className={buttonClassName({ size: "sm" })}>
              Buat proyek
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-5 py-3">Proyek</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Transaksi</th>
                  <th className="px-5 py-3 text-right">Saldo</th>
                  <th className="px-5 py-3">Periode</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-pink">
                {projects.map((project) => (
                  <tr key={project.id} className="transition hover:bg-blush/40">
                    <td className="px-5 py-4">
                      <Link
                        href={`/projects/${project.id}`}
                        className="font-semibold text-ink hover:text-primary-deep"
                      >
                        {project.name}
                      </Link>
                      <p className="mt-0.5 text-[11px] font-medium text-muted">
                        {project.code} · {project.saldoName}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <Badge className={projectStatusStyles[project.status]}>
                        {projectStatusLabels[project.status]}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-right tabular-nums text-muted">
                      {project.summary.transactionCount}
                    </td>
                    <td
                      className={`px-5 py-4 text-right font-semibold tabular-nums ${
                        project.summary.balance.startsWith("-") ? "text-expense" : "text-balance"
                      }`}
                    >
                      {formatCurrency(project.summary.balance)}
                    </td>
                    <td className="px-5 py-4 text-xs text-muted">
                      {formatDate(project.startDate)} — {formatDate(project.endDate)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-1">
                        <Link
                          href={`/projects/${project.id}`}
                          className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                          aria-label={`Lihat ${project.name}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        <Link
                          href={`/projects/${project.id}/catalogs`}
                          className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                          aria-label={`Katalog ${project.name}`}
                        >
                          <FolderTree className="h-4 w-4" />
                        </Link>
                        {project.status !== "ARCHIVED" && (
                          <Link
                            href={`/projects/${project.id}/edit`}
                            className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                            aria-label={`Ubah ${project.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setPendingStatus({
                              project,
                              status: project.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED",
                            })
                          }
                          className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                          aria-label={project.status === "ARCHIVED" ? "Aktifkan" : "Arsipkan"}
                        >
                          {project.status === "ARCHIVED" ? (
                            <RotateCcw className="h-4 w-4" />
                          ) : (
                            <Archive className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(project)}
                          disabled={project.status === "ARCHIVED"}
                          className="rounded-lg p-2 text-muted transition hover:bg-[#fdecef] hover:text-expense disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label={`Hapus ${project.name}`}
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
            {projects.map((project) => (
              <div key={project.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{project.name}</p>
                  <p className="text-[11px] text-muted">{project.code}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums text-balance">
                    {formatCurrency(project.summary.balance)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge className={projectStatusStyles[project.status]}>
                    {projectStatusLabels[project.status]}
                  </Badge>
                  <Link href={`/projects/${project.id}`} className="text-xs font-semibold text-primary">
                    Lihat detail
                  </Link>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border-pink">
            <Pagination
              page={clampTo(meta?.totalPages)}
              totalPages={Math.max(meta?.totalPages ?? 1, 1)}
              onPageChange={setPage}
            />
          </div>
        </Card>
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Hapus proyek?"
        description={
          <>
            Proyek <strong>{pendingDelete?.name}</strong> akan dihapus permanen. Proyek yang
            memiliki riwayat transaksi tidak dapat dihapus.
          </>
        }
        confirmLabel="Ya, hapus"
        danger
        loading={remove.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmModal
        open={Boolean(pendingStatus)}
        title={pendingStatus?.status === "ARCHIVED" ? "Arsipkan proyek?" : "Aktifkan proyek?"}
        description={
          <>
            <strong>{pendingStatus?.project.name}</strong> akan diubah menjadi{" "}
            {pendingStatus?.status === "ARCHIVED"
              ? "arsipkan. Proyek arsip tidak dapat menerima transaksi baru."
              : "aktif dan dapat menerima transaksi baru."}
          </>
        }
        confirmLabel="Ya, lanjutkan"
        loading={setProjectStatus.isPending}
        onConfirm={confirmStatus}
        onCancel={() => setPendingStatus(null)}
      />
    </>
  );
}
