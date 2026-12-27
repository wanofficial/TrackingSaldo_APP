"use client";

import {
  ArrowDownToLine,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { SaldoFormModal, SaldoFundModal } from "@/components/saldos/SaldoModals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { ConfirmModal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { useDebounce } from "@/hooks/useDebounce";
import { useListPage } from "@/hooks/useListPage";
import { useDeleteSaldo, useSaldos } from "@/hooks/useSaldos";
import { formatCurrency } from "@/lib/format";
import type { SaldoWithSummary } from "@/types/saldo";

export function SaldosView() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search);
  const [sortBy, setSortBy] = useState<"code" | "name" | "balance" | "createdAt">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SaldoWithSummary | null>(null);
  const [fundTarget, setFundTarget] = useState<SaldoWithSummary | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SaldoWithSummary | null>(null);

  const filterKey = `${debouncedSearch}|${sortBy}|${sortOrder}`;
  const { page, setPage, clampTo } = useListPage(filterKey);

  const query = useSaldos({
    page,
    limit: 9,
    search: debouncedSearch || undefined,
    sortBy,
    sortOrder,
  });
  const remove = useDeleteSaldo();

  const saldos = query.data?.items ?? [];
  const meta = query.data?.meta;

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (saldo: SaldoWithSummary) => {
    setEditing(saldo);
    setFormOpen(true);
  };

  return (
    <>
      <PageHeader
        eyebrow="Financial Management"
        title="Saldo"
        description="Katalog dana utama. Setiap proyek berada di bawah satu saldo, dan dana otomatis berkurang atau bertambah dari setiap transaksi proyek."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tambah Saldo
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_150px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari kode, nama, atau deskripsi saldo…"
              className="pl-9"
              aria-label="Cari saldo"
            />
          </div>
          <Select
            value={sortBy}
            onChange={(event) =>
              setSortBy(event.target.value as "code" | "name" | "balance" | "createdAt")
            }
            aria-label="Urutkan berdasarkan"
          >
            <option value="createdAt">Terbaru dibuat</option>
            <option value="name">Nama saldo</option>
            <option value="code">Kode saldo</option>
            <option value="balance">Dana tersedia</option>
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
      ) : saldos.length === 0 ? (
        <EmptyState
          title="Belum ada saldo"
          description={
            debouncedSearch
              ? "Tidak ada saldo yang cocok dengan pencarian."
              : "Buat saldo pertama sebagai sumber dana utama, lalu kelompokkan proyek di bawahnya."
          }
          action={
            <Button size="sm" onClick={openCreate}>
              Buat saldo
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {saldos.map((saldo) => (
              <Card key={saldo.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
                      {saldo.code}
                    </p>
                    <Link
                      href={`/saldos/${saldo.id}`}
                      className="truncate text-base font-bold text-ink hover:text-primary-deep"
                    >
                      {saldo.name}
                    </Link>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blush text-primary">
                    <Wallet className="h-5 w-5" />
                  </span>
                </div>

                {saldo.description && (
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">
                    {saldo.description}
                  </p>
                )}

                <p className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Dana tersedia
                </p>
                <p
                  className={`text-xl font-bold tabular-nums ${
                    saldo.balance.startsWith("-") ? "text-expense" : "text-balance"
                  }`}
                >
                  {formatCurrency(saldo.balance)}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-light-pink/70 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted">Masuk</p>
                    <p className="font-semibold tabular-nums text-income">
                      {formatCurrency(saldo.summary.totalIncome)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-light-pink/70 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted">Keluar</p>
                    <p className="font-semibold tabular-nums text-expense">
                      {formatCurrency(saldo.summary.totalExpense)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border-pink pt-3">
                  <Badge className="bg-blush text-primary-deep">
                    {saldo.summary.projectCount} proyek
                  </Badge>
                  <Badge className="bg-light-pink text-mauve">
                    {saldo.summary.transactionCount} transaksi
                  </Badge>
                  <div className="ml-auto flex gap-1">
                    <Link
                      href={`/saldos/${saldo.id}`}
                      className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                      aria-label={`Lihat ${saldo.name}`}
                    >
                      <Eye className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setFundTarget(saldo)}
                      className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                      aria-label={`Kelola dana ${saldo.name}`}
                    >
                      <ArrowDownToLine className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(saldo)}
                      className="rounded-lg p-2 text-muted transition hover:bg-blush hover:text-primary-deep"
                      aria-label={`Ubah ${saldo.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(saldo)}
                      className="rounded-lg p-2 text-muted transition hover:bg-[#fdecef] hover:text-expense"
                      aria-label={`Hapus ${saldo.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
          <Card className="mt-5">
            <Pagination
              page={clampTo(meta?.totalPages)}
              totalPages={Math.max(meta?.totalPages ?? 1, 1)}
              onPageChange={setPage}
            />
          </Card>
        </>
      )}

      {formOpen && (
        <SaldoFormModal
          key={editing?.id ?? "new"}
          saldo={editing}
          onClose={() => setFormOpen(false)}
        />
      )}

      {fundTarget && (
        <SaldoFundModal saldo={fundTarget} onClose={() => setFundTarget(null)} />
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Hapus saldo?"
        description={
          <>
            Saldo <strong>{pendingDelete?.name}</strong> akan dihapus permanen. Saldo yang masih
            memiliki proyek tidak dapat dihapus.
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
