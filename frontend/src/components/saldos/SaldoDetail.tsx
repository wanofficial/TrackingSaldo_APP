"use client";

import {
  ArrowDownToLine,
  ArrowLeft,
  Boxes,
  CircleDollarSign,
  FolderPlus,
  Pencil,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { SaldoFormModal, SaldoFundModal } from "@/components/saldos/SaldoModals";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/feedback";
import { ConfirmModal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { projectStatusLabels, projectStatusStyles } from "@/constants/project";
import { useDeleteSaldo, useSaldo } from "@/hooks/useSaldos";
import { formatCurrency } from "@/lib/format";

export function SaldoDetail({ id }: { id: string }) {
  const router = useRouter();
  const query = useSaldo(id);
  const remove = useDeleteSaldo();
  const [formOpen, setFormOpen] = useState(false);
  const [fundOpen, setFundOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(false);

  if (query.isPending) return <LoadingState label="Memuat detail saldo…" />;
  if (query.isError || !query.data) {
    return <ErrorState message={query.error?.message ?? "Saldo tidak ditemukan."} />;
  }

  const saldo = query.data;

  return (
    <>
      <PageHeader
        eyebrow={saldo.code}
        title={saldo.name}
        description={saldo.description ?? "Saldo tanpa deskripsi."}
        actions={
          <>
            <Link href="/saldos" className={buttonClassName({ variant: "ghost", size: "sm" })}>
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </Link>
            <Button size="sm" onClick={() => setFundOpen(true)}>
              <ArrowDownToLine className="h-4 w-4" />
              Kelola Dana
            </Button>
            <Button variant="outline" size="sm" onClick={() => setFormOpen(true)}>
              <Pencil className="h-4 w-4" />
              Ubah
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPendingDelete(true)}>
              <Trash2 className="h-4 w-4" />
              Hapus
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Dana Tersedia"
          value={formatCurrency(saldo.balance)}
          icon={Wallet}
          tone="balance"
          hint="Saldo tersimpan, otomatis diperbarui"
        />
        <StatCard
          label="Total Pemasukan"
          value={formatCurrency(saldo.summary.totalIncome)}
          icon={TrendingUp}
          tone="income"
        />
        <StatCard
          label="Total Pengeluaran"
          value={formatCurrency(saldo.summary.totalExpense)}
          icon={TrendingDown}
          tone="expense"
        />
        <StatCard
          label="Proyek & Transaksi"
          value={`${saldo.summary.projectCount} / ${saldo.summary.transactionCount}`}
          icon={Boxes}
          tone="primary"
          hint={`${saldo.summary.activeProjectCount} proyek aktif`}
        />
      </div>

      <Card className="mt-5">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <CircleDollarSign className="h-4 w-4 text-primary" />
            Katalog proyek pada saldo ini
          </CardTitle>
          <Link
            href={`/projects/new?saldoId=${saldo.id}`}
            className={buttonClassName({ variant: "outline", size: "sm" })}
          >
            <FolderPlus className="h-4 w-4" />
            Tambah Proyek
          </Link>
        </CardHeader>
        <CardContent>
          {saldo.projects.length === 0 ? (
            <EmptyState
              title="Belum ada proyek"
              description="Proyek yang dibuat di bawah saldo ini akan tampil sebagai katalog di sini."
              action={
                <Link
                  href={`/projects/new?saldoId=${saldo.id}`}
                  className={buttonClassName({ size: "sm" })}
                >
                  Buat proyek
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border-pink text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                    <th className="py-2.5">Proyek</th>
                    <th className="py-2.5">Status</th>
                    <th className="py-2.5 text-right">Transaksi</th>
                    <th className="py-2.5 text-right">Saldo Proyek</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-pink">
                  {saldo.projects.map((project) => (
                    <tr key={project.id}>
                      <td className="py-3">
                        <Link
                          href={`/projects/${project.id}`}
                          className="font-semibold text-ink hover:text-primary-deep"
                        >
                          {project.name}
                        </Link>
                        <p className="text-[11px] text-muted">{project.code}</p>
                      </td>
                      <td className="py-3">
                        <Badge className={projectStatusStyles[project.status]}>
                          {projectStatusLabels[project.status]}
                        </Badge>
                      </td>
                      <td className="py-3 text-right tabular-nums text-muted">
                        {project.transactionCount}
                      </td>
                      <td
                        className={`py-3 text-right font-semibold tabular-nums ${
                          project.balance.startsWith("-") ? "text-expense" : "text-balance"
                        }`}
                      >
                        {formatCurrency(project.balance)}
                      </td>
                      <td className="py-3 text-right">
                        <Link
                          href={`/projects/${project.id}`}
                          className="text-xs font-semibold text-primary hover:text-primary-deep"
                        >
                          Detail
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {formOpen && <SaldoFormModal saldo={saldo} onClose={() => setFormOpen(false)} />}
      {fundOpen && <SaldoFundModal saldo={saldo} onClose={() => setFundOpen(false)} />}

      <ConfirmModal
        open={pendingDelete}
        title="Hapus saldo?"
        description="Saldo yang masih memiliki proyek tidak dapat dihapus. Pindahkan atau hapus proyeknya terlebih dahulu."
        confirmLabel="Ya, hapus"
        danger
        loading={remove.isPending}
        onConfirm={() => {
          remove.mutate(saldo.id, {
            onSuccess: () => {
              setPendingDelete(false);
              router.replace("/saldos");
            },
            onError: (error) => toast.error(error.message),
          });
        }}
        onCancel={() => setPendingDelete(false)}
      />
    </>
  );
}
