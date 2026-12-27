"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  CircleDollarSign,
  FileClock,
  RotateCcw,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { FlowCompositionChart } from "@/components/charts/FlowCompositionChart";
import { MonthlyTrendChart } from "@/components/charts/MonthlyTrendChart";
import { TopCatalogsChart } from "@/components/charts/TopCatalogsChart";
import { RomanticMotivationCard } from "@/components/dashboard/RomanticMotivationCard";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, TableSkeleton } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { flowTypeLabels, flowTypeStyles } from "@/constants/transaction";
import { useTodayIso } from "@/hooks/useClientTime";
import { useProjects } from "@/hooks/useProjects";
import { useSaldos } from "@/hooks/useSaldos";
import {
  useCatalogReport,
  useMonthlyReport,
  useProjectReport,
  useReportSummary,
} from "@/hooks/useReports";
import { useTransactions } from "@/hooks/useTransactions";
import { formatCurrency, formatDate, formatDateTime, formatDecimal } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ReportFilters } from "@/types/report";

type Period = "year" | "sixMonths" | "all";

function rupiah(value: string): string {
  return `Rp ${formatDecimal(value)}`;
}

function DashboardPanel({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function DashboardView() {
  const [period, setPeriod] = useState<Period>("year");
  const [projectFilter, setProjectFilter] = useState("");
  const today = useTodayIso();

  const bounds = useMemo(() => {
    if (period === "all") return { from: undefined, to: undefined };
    if (!today) return null;
    if (period === "year") {
      const year = today.slice(0, 4);
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    }
    const end = new Date(`${today}T00:00:00Z`);
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 5, 1));
    return { from: start.toISOString().slice(0, 10), to: today };
  }, [period, today]);

  const enabled = bounds !== null;
  const filters = useMemo<ReportFilters>(
    () => ({
      projectId: projectFilter || undefined,
      from: bounds?.from,
      to: bounds?.to,
    }),
    [projectFilter, bounds],
  );

  const projectsQuery = useProjects({ limit: 100 });
  const saldosQuery = useSaldos({ limit: 100, sortBy: "createdAt", sortOrder: "asc" });
  const summary = useReportSummary(filters, enabled);
  const monthly = useMonthlyReport(filters, enabled);
  const catalog = useCatalogReport(filters, enabled);
  const projectReport = useProjectReport(filters, enabled);
  const recent = useTransactions(
    {
      limit: 5,
      sortBy: "transactionDate",
      sortOrder: "desc",
      projectId: filters.projectId,
      from: filters.from,
      to: filters.to,
    },
    enabled,
  );

  const reset = () => {
    setPeriod("year");
    setProjectFilter("");
  };

  const refetchAll = () => {
    void summary.refetch();
    void monthly.refetch();
    void catalog.refetch();
    void projectReport.refetch();
    void recent.refetch();
  };

  const failed = [summary, monthly, catalog, projectReport, recent].find((query) => query.isError);
  const totals = summary.data;
  const statsPending = summary.isPending || summary.isError;
  const money = (value?: string) =>
    statsPending ? "—" : rupiah(value ?? "0");
  const transactionCount = statsPending
    ? "—"
    : (totals?.transactionCount ?? 0).toLocaleString("id-ID");
  const projects = projectsQuery.data?.items ?? [];
  const months = monthly.data ?? [];
  const catalogs = catalog.data ?? [];
  const projectRows = projectReport.data ?? [];
  const recentTransactions = recent.data?.items ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="Ringkasan keuangan proyek secara real-time, dengan dana saldo utama yang diperbarui otomatis dari setiap transaksi."
        actions={
          <Link href="/reports" className={buttonClassName({ variant: "outline", size: "sm" })}>
            Buka Laporan
          </Link>
        }
      />

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-bold text-ink">
            <Wallet className="h-4 w-4 text-primary" />
            Dana Saldo
          </p>
          <Link href="/saldos" className="text-xs font-semibold text-primary hover:text-primary-deep">
            Kelola saldo
          </Link>
        </div>
        {saldosQuery.isPending ? (
          <p className="mt-2 text-xs text-muted">Memuat saldo…</p>
        ) : (saldosQuery.data?.items.length ?? 0) === 0 ? (
          <p className="mt-2 text-xs text-muted">
            Belum ada saldo.{" "}
            <Link href="/saldos" className="font-semibold text-primary hover:text-primary-deep">
              Buat saldo pertama
            </Link>{" "}
            agar proyek memiliki sumber dana.
          </p>
        ) : (
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
            {saldosQuery.data!.items.slice(0, 4).map((saldo) => (
              <Link
                key={saldo.id}
                href={`/saldos/${saldo.id}`}
                className="min-w-[180px] rounded-xl bg-light-pink/80 px-4 py-3 transition hover:bg-blush"
              >
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  {saldo.code}
                </p>
                <p className="truncate text-sm font-semibold text-ink">{saldo.name}</p>
                <p
                  className={cn(
                    "mt-1 text-sm font-bold tabular-nums",
                    saldo.balance.startsWith("-") ? "text-expense" : "text-balance",
                  )}
                >
                  {formatCurrency(saldo.balance)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <RomanticMotivationCard />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-[200px_minmax(200px,1fr)_auto] md:items-end">
          <Select
            value={period}
            onChange={(event) => setPeriod(event.target.value as Period)}
            aria-label="Periode dashboard"
          >
            <option value="year">Tahun berjalan</option>
            <option value="sixMonths">6 bulan terakhir</option>
            <option value="all">Semua data</option>
          </Select>
          <Select
            value={projectFilter}
            onChange={(event) => setProjectFilter(event.target.value)}
            aria-label="Filter proyek dashboard"
          >
            <option value="">Semua proyek</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
          <Button type="button" variant="ghost" size="sm" onClick={reset} className="justify-self-start">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        </div>
      </Card>

      {!enabled ? (
        <LoadingState label="Menyiapkan periode dashboard…" />
      ) : (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Pemasukan"
              value={money(totals?.totalIncome)}
              icon={ArrowUpRight}
              tone="income"
              hint="Sesuai periode aktif"
            />
            <StatCard
              label="Total Pengeluaran"
              value={money(totals?.totalExpense)}
              icon={ArrowDownRight}
              tone="expense"
              hint="Sesuai periode aktif"
            />
            <StatCard
              label="Saldo"
              value={money(totals?.balance)}
              icon={CircleDollarSign}
              tone="balance"
              hint="Pemasukan dikurangi pengeluaran"
            />
            <StatCard
              label="Transaksi"
              value={transactionCount}
              icon={FileClock}
              tone="muted"
              hint="Jumlah catatan pada periode ini"
            />
          </div>

          {failed && (
            <div className="mb-5">
              <ErrorState
                message={failed.isError ? failed.error.message : "Data gagal dimuat."}
                onRetry={refetchAll}
              />
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-3">
            <DashboardPanel
              className="lg:col-span-2"
              title="Tren Pemasukan & Pengeluaran"
              description="Perbandingan arus kas per bulan pada periode yang dipilih."
            >
              {monthly.isError ? (
                <ErrorState message={monthly.error.message} onRetry={() => monthly.refetch()} />
              ) : monthly.isPending ? (
                <TableSkeleton rows={5} />
              ) : months.length === 0 ? (
                <EmptyState
                  title="Belum ada tren bulanan"
                  description="Catat transaksi atau ubah periode untuk melihat grafik arus kas."
                />
              ) : (
                <MonthlyTrendChart points={months} />
              )}
            </DashboardPanel>

            <DashboardPanel
              title="Komposisi Arus Kas"
              description="Porsi pemasukan terhadap pengeluaran."
            >
              {summary.isError ? (
                <ErrorState message={summary.error.message} onRetry={() => summary.refetch()} />
              ) : summary.isPending ? (
                <TableSkeleton rows={4} />
              ) : (totals?.transactionCount ?? 0) === 0 ? (
                <EmptyState
                  title="Belum ada transaksi"
                  description="Komposisi akan muncul setelah transaksi pertama dicatat."
                />
              ) : (
                <FlowCompositionChart totals={totals!} />
              )}
            </DashboardPanel>

            <DashboardPanel
              title="5 Katalog Terbesar"
              description="Katalog dengan total transaksi tertinggi pada periode ini."
            >
              {catalog.isError ? (
                <ErrorState message={catalog.error.message} onRetry={() => catalog.refetch()} />
              ) : catalog.isPending ? (
                <TableSkeleton rows={5} />
              ) : catalogs.length === 0 ? (
                <EmptyState
                  title="Belum ada data katalog"
                  description="Ubah periode atau catat transaksi untuk mengisi grafik ini."
                />
              ) : (
                <TopCatalogsChart rows={catalogs} />
              )}
            </DashboardPanel>

            <DashboardPanel
              className="lg:col-span-2"
              title="Transaksi Terbaru"
              description="Lima transaksi terakhir sesuai filter proyek dan periode."
            >
              {recent.isError ? (
                <ErrorState message={recent.error.message} onRetry={() => recent.refetch()} />
              ) : recent.isPending ? (
                <TableSkeleton rows={5} />
              ) : recentTransactions.length === 0 ? (
                <EmptyState
                  title="Belum ada transaksi terbaru"
                  description="Transaksi yang dicatat akan tampil di sini."
                  action={
                    <Link href="/transactions" className={buttonClassName({ size: "sm" })}>
                      Tambah Transaksi
                    </Link>
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-sm">
                    <thead>
                      <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                        <th className="px-4 py-3">Tanggal / Dibuat</th>
                        <th className="px-4 py-3">Keterangan</th>
                        <th className="px-4 py-3">Jenis</th>
                        <th className="px-4 py-3 text-right">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-pink">
                      {recentTransactions.map((transaction) => (
                        <tr key={transaction.id} className="transition hover:bg-blush/40">
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                            <p>{formatDate(transaction.transactionDate)}</p>
                            <p className="mt-0.5 text-[10px] text-muted/80">
                              Dibuat {formatDateTime(transaction.createdAt)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="max-w-[240px] truncate font-medium text-ink">
                              {transaction.description}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              {transaction.projectName}
                              {transaction.catalogName ? ` · ${transaction.catalogName}` : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge className={flowTypeStyles[transaction.type]}>
                              {flowTypeLabels[transaction.type]}
                            </Badge>
                          </td>
                          <td
                            className={cn(
                              "whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums",
                              transaction.type === "INCOME" ? "text-income" : "text-expense",
                            )}
                          >
                            {transaction.type === "INCOME" ? "+" : "−"}
                            {rupiah(transaction.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </DashboardPanel>
          </div>

          {projectRows.length > 0 && (
            <p className="mt-4 text-[11px] text-muted">
              Ringkasan mencakup {projectRows.length} proyek, termasuk proyek yang sudah diarsipkan.
            </p>
          )}
        </>
      )}
    </>
  );
}
