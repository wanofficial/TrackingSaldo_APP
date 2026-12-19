"use client";

import {
  ArrowLeft,
  ArrowLeftRight,
  Boxes,
  CalendarDays,
  CircleDollarSign,
  FolderTree,
  Pencil,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { projectStatusLabels, projectStatusStyles } from "@/constants/project";
import { useDebounce } from "@/hooks/useDebounce";
import { useListPage } from "@/hooks/useListPage";
import {
  useDeleteProject,
  useProject,
  useProjectStatus,
} from "@/hooks/useProjects";
import { useTransactions } from "@/hooks/useTransactions";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, TableSkeleton } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";
import { ConfirmModal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { StatCard } from "@/components/ui/stat-card";

export function ProjectDetail({ id }: { id: string }) {
  const router = useRouter();
  const query = useProject(id);
  const [transactionSearch, setTransactionSearch] = useState("");
  const debouncedSearch = useDebounce(transactionSearch);
  const { page, setPage, clampTo } = useListPage(`${id}|${debouncedSearch}`);
  const transactionsQuery = useTransactions({
    projectId: id,
    page,
    limit: 10,
    search: debouncedSearch || undefined,
    sortBy: "transactionDate",
    sortOrder: "desc",
  });
  const remove = useDeleteProject();
  const [pendingDelete, setPendingDelete] = useState(false);
  const [pendingArchive, setPendingArchive] = useState(false);
  const setStatus = useProjectStatus(id);

  if (query.isPending) return <LoadingState label="Memuat detail proyek…" />;
  if (query.isError || !query.data) {
    return <ErrorState message={query.error?.message ?? "Proyek tidak ditemukan."} />;
  }

  const project = query.data;
  const transactions = transactionsQuery.data?.items ?? [];
  const transactionMeta = transactionsQuery.data?.meta;
  const transactionPage = clampTo(transactionMeta?.totalPages);

  return (
    <>
      <PageHeader
        eyebrow={project.code}
        title={project.name}
        description={project.description ?? "Proyek tanpa deskripsi."}
        actions={
          <>
            <Link
              href="/projects"
              className={buttonClassName({ variant: "ghost", size: "sm" })}
            >
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </Link>
            <Link
              href={`/projects/${id}/catalogs`}
              className={buttonClassName({ variant: "outline", size: "sm" })}
            >
              <FolderTree className="h-4 w-4" />
              Kelola Katalog
            </Link>
            <Link
              href={`/transactions?projectId=${id}`}
              className={buttonClassName({ variant: "outline", size: "sm" })}
            >
              <ArrowLeftRight className="h-4 w-4" />
              Transaksi
            </Link>
            {project.status !== "ARCHIVED" && (
              <Link
                href={`/projects/${id}/edit`}
                className={buttonClassName({ variant: "outline", size: "sm" })}
              >
                <Pencil className="h-4 w-4" />
                Ubah
              </Link>
            )}
            {project.status === "ARCHIVED" ? (
              <Button
                variant="secondary"
                size="sm"
                loading={setStatus.isPending}
                onClick={() => {
                  setStatus.mutate("ACTIVE", {
                    onSuccess: () => query.refetch(),
                    onError: (error) => toast.error(error.message),
                  });
                }}
              >
                Aktifkan kembali
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setPendingArchive(true)}>
                Arsipkan
              </Button>
            )}
            {project.status !== "ARCHIVED" && (
              <Button variant="outline" size="sm" onClick={() => setPendingDelete(true)}>
                <Trash2 className="h-4 w-4" />
                Hapus
              </Button>
            )}
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Badge className={projectStatusStyles[project.status]}>
          {projectStatusLabels[project.status]}
        </Badge>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <CalendarDays className="h-3.5 w-3.5" />
          {formatDate(project.startDate)} — {formatDate(project.endDate)}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Pemasukan"
          value={formatCurrency(project.summary.totalIncome)}
          icon={TrendingUp}
          tone="income"
        />
        <StatCard
          label="Total Pengeluaran"
          value={formatCurrency(project.summary.totalExpense)}
          icon={TrendingDown}
          tone="expense"
        />
        <StatCard
          label="Saldo Proyek"
          value={formatCurrency(project.summary.balance)}
          icon={CircleDollarSign}
          tone="balance"
          hint="Dihitung dari seluruh transaksi"
        />
        <StatCard
          label="Katalog & Transaksi"
          value={`${project.summary.catalogCount} / ${project.summary.transactionCount}`}
          icon={Boxes}
          tone="primary"
          hint="Jumlah katalog / transaksi"
        />

      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ReceiptText className="h-4 w-4 text-primary" />
              Transaksi terakhir
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-4 max-w-sm">
              <Input
                value={transactionSearch}
                onChange={(event) => setTransactionSearch(event.target.value)}
                placeholder="Cari transaksi…"
                aria-label="Filter transaksi proyek"
              />
            </div>
            {transactionsQuery.isPending ? (
              <TableSkeleton rows={5} />
            ) : transactionsQuery.isError ? (
              <ErrorState
                message={transactionsQuery.error.message}
                onRetry={() => transactionsQuery.refetch()}
              />
            ) : transactions.length === 0 ? (
              <EmptyState
                title="Tidak ada transaksi yang cocok"
                description={
                  transactionSearch
                    ? "Ubah kata pencarian untuk melihat transaksi proyek."
                    : "Transaksi pemasukan dan pengeluaran akan tampil di sini."
                }
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="border-b border-border-pink text-left text-[11px] uppercase tracking-wide text-muted">
                        <th className="py-2">Tanggal</th>
                        <th className="py-2">Keterangan</th>
                        <th className="py-2">Katalog</th>
                        <th className="py-2 text-right">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-pink">
                      {transactions.map((transaction) => (
                        <tr key={transaction.id}>
                          <td className="py-3 text-xs text-muted">
                            {formatDate(transaction.transactionDate)}
                          </td>
                          <td className="py-3 font-medium text-ink">{transaction.description}</td>
                          <td className="py-3 text-xs text-muted">
                            {transaction.catalogName ?? "Tanpa katalog"}
                          </td>
                          <td
                            className={`py-3 text-right font-semibold tabular-nums ${
                              transaction.type === "INCOME" ? "text-income" : "text-expense"
                            }`}
                          >
                            {transaction.type === "INCOME" ? "+" : "−"}
                            {formatCurrency(transaction.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={transactionPage}
                  totalPages={Math.max(transactionMeta?.totalPages ?? 1, 1)}
                  onPageChange={setPage}
                />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Informasi proyek</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted">Kode</span>
              <span className="font-semibold text-ink">{project.code}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted">Katalog</span>
              <Link
                href={`/projects/${id}/catalogs`}
                className="font-semibold text-primary hover:text-primary-deep"
              >
                Kelola ({project.summary.catalogCount})
              </Link>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted">Dibuat</span>
              <span className="text-right text-ink">{formatDateTime(project.createdAt)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted">Diperbarui</span>
              <span className="text-right text-ink">{formatDateTime(project.updatedAt)}</span>
            </div>
            <div className="rounded-xl bg-blush p-3 text-xs leading-relaxed text-mauve">
              Saldo tidak disimpan sebagai angka terpisah. Nilai di atas selalu dihitung ulang dari
              transaksi proyek ini.
            </div>
          </CardContent>
        </Card>
      </div>

      <ConfirmModal
        open={pendingArchive}
        title="Arsipkan proyek?"
        description="Proyek arsip tetap muncul di laporan historis, tetapi tidak dapat menerima transaksi baru sampai diaktifkan kembali."
        loading={setStatus.isPending}
        onConfirm={() =>
          setStatus.mutate("ARCHIVED", {
            onSuccess: () => setPendingArchive(false),
            onError: (error) => toast.error(error.message),
          })
        }
        onCancel={() => setPendingArchive(false)}
      />

      <ConfirmModal
        open={pendingDelete}
        title="Hapus proyek?"
        description="Proyek dengan riwayat transaksi tidak dapat dihapus. Katalog tanpa transaksi akan ikut dihapus."
        confirmLabel="Ya, hapus"
        danger
        loading={remove.isPending}
        onConfirm={() => {
          remove.mutate(id, {
            onSuccess: () => {
              setPendingDelete(false);
              router.replace("/projects");
            },
            onError: (error) => toast.error(error.message),
          });
        }}
        onCancel={() => setPendingDelete(false)}
      />
    </>
  );
}
