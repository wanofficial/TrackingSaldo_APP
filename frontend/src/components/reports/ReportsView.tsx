
"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  CircleDollarSign,
  Download,
  ReceiptText,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { flowTypeLabels, flowTypeStyles } from "@/constants/transaction";
import { useProjects } from "@/hooks/useProjects";
import { useSaldos } from "@/hooks/useSaldos";
import { FundFlowPanel } from "@/components/reports/FundFlowPanel";
import {
  useCatalogReport,
  useFundFlowReport,
  useMonthlyReport,
  useProjectReport,
  useReportSummary,
} from "@/hooks/useReports";
import { downloadBlob } from "@/lib/download";
import { formatDecimal, formatMonth } from "@/lib/format";
import { reportService } from "@/services/report.service";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { StatCard } from "@/components/ui/stat-card";
import type { FlowType } from "@/types/catalog";
import type { FundFlowFilters, ReportFilters } from "@/types/report";

const CATALOG_PAGE_SIZE = 10;

function rupiah(value: string): string {
  return `Rp ${formatDecimal(value)}`;
}

function ReportPanel({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function ReportsView() {
  const [saldoId, setSaldoId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [type, setType] = useState<FlowType | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);

  // Pagination khusus Breakdown per Katalog.
  const [catalogPage, setCatalogPage] = useState(1);

  const invalidRange = Boolean(from && to && to < from);

  const filters = useMemo<ReportFilters>(
    () => ({
      saldoId: saldoId || undefined,
      projectId: projectId || undefined,
      type: type || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
    [saldoId, projectId, type, from, to],
  );

  // The flow report ignores the type filter so transfer pairs are never split.
  const flowFilters = useMemo<FundFlowFilters>(
    () => ({
      saldoId: saldoId || undefined,
      projectId: projectId || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
    [saldoId, projectId, from, to],
  );

  const saldosQuery = useSaldos({ limit: 100 });
  const projectsQuery = useProjects({ limit: 100 });
  const summary = useReportSummary(filters, !invalidRange);
  const fundFlow = useFundFlowReport(flowFilters, !invalidRange);
  const monthly = useMonthlyReport(filters, !invalidRange);
  const catalog = useCatalogReport(filters, !invalidRange);
  const project = useProjectReport(filters, !invalidRange);

  const resetFilters = () => {
    setSaldoId("");
    setProjectId("");
    setType("");
    setFrom("");
    setTo("");
    setCatalogPage(1);
  };

  const refetchAll = () => {
    void summary.refetch();
    void fundFlow.refetch();
    void monthly.refetch();
    void catalog.refetch();
    void project.refetch();
  };

  const runExport = async (
    kind: "excel" | "pdf",
    fn: () => Promise<{ blob: Blob; filename?: string }>,
    fallback: string,
    label: string,
  ) => {
    setExporting(kind);

    try {
      const { blob, filename } = await fn();
      downloadBlob(blob, filename ?? fallback);
      toast.success(`${label} berhasil diunduh.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : `Gagal mengunduh ${label.toLowerCase()}.`,
      );
    } finally {
      setExporting(null);
    }
  };

  const failed = [summary, fundFlow, monthly, catalog, project].find(
    (query) => query.isError,
  );

  const totals = summary.data;
  const statsPending = summary.isPending || summary.isError;

  const money = (value?: string) =>
    statsPending ? "—" : `Rp ${formatDecimal(value ?? "0")}`;

  const transactionCount = statsPending
    ? "—"
    : (totals?.transactionCount ?? 0).toLocaleString("id-ID");

  const saldos = saldosQuery.data?.items ?? [];
  const projects = projectsQuery.data?.items ?? [];
  const visibleProjects = saldoId
    ? projects.filter((item) => item.saldoId === saldoId)
    : projects;
  const months = monthly.data ?? [];
  const catalogs = catalog.data ?? [];
  const projectsReport = project.data ?? [];

  // Hitung jumlah halaman berdasarkan seluruh katalog (bukan halaman tampilan).
  const totalCatalogPages = Math.max(
    Math.ceil(catalogs.length / CATALOG_PAGE_SIZE),
    1,
  );

  // Pastikan halaman aktif tidak melebihi jumlah halaman yang tersedia.
  const currentCatalogPage = Math.min(catalogPage, totalCatalogPages);

  // Ambil data hanya untuk halaman katalog yang sedang ditampilkan.
  const paginatedCatalogs = catalogs.slice(
    (currentCatalogPage - 1) * CATALOG_PAGE_SIZE,
    currentCatalogPage * CATALOG_PAGE_SIZE,
  );

  return (
    <>
      <PageHeader
        eyebrow="Financial Management"
        title="Financial Reports"
        description="Ringkasan pemasukan, pengeluaran, dan saldo dihitung ulang dari transaksi di bawah saldo induk. Data proyek arsip tetap termasuk laporan historis."
        actions={
          <Link
            href="/transactions"
            className={buttonClassName({ variant: "outline", size: "sm" })}
          >
            Lihat Transaksi
          </Link>
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(165px,1fr)_minmax(165px,1fr)_145px_165px_165px_auto] md:items-end">
          <Select
            value={saldoId}
            onChange={(event) => {
              setSaldoId(event.target.value);
              setProjectId("");
              setCatalogPage(1);
            }}
            aria-label="Filter saldo"
          >
            <option value="">Semua saldo</option>
            {saldos.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.code})
              </option>
            ))}
          </Select>

          <Select
            value={projectId}
            onChange={(event) => {
              const nextProjectId = event.target.value;
              setProjectId(nextProjectId);
              const selected = projects.find((item) => item.id === nextProjectId);
              if (selected) setSaldoId(selected.saldoId);
              setCatalogPage(1);
            }}
            aria-label="Filter proyek"
          >
            <option value="">Semua proyek</option>
            {visibleProjects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>

          <Select
            value={type}
            onChange={(event) => {
              setType(event.target.value as FlowType | "");
              setCatalogPage(1);
            }}
            aria-label="Filter jenis"
          >
            <option value="">Semua jenis</option>
            <option value="INCOME">Pemasukan</option>
            <option value="EXPENSE">Pengeluaran</option>
          </Select>

          <Input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => {
              setFrom(event.target.value);
              setCatalogPage(1);
            }}
            aria-label="Tanggal mulai"
          />

          <Input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => {
              setTo(event.target.value);
              setCatalogPage(1);
            }}
            aria-label="Tanggal akhir"
          />

          <div className="flex flex-wrap items-center gap-2 md:mb-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void runExport(
                  "pdf",
                  () => reportService.pdf(filters),
                  "tracking-saldo-report.pdf",
                  "Laporan PDF",
                )
              }
              loading={exporting === "pdf"}
              disabled={invalidRange || exporting !== null}
            >
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() =>
                void runExport(
                  "excel",
                  () => reportService.excel(filters),
                  "tracking-saldo-report.xlsx",
                  "Laporan Excel",
                )
              }
              loading={exporting === "excel"}
              disabled={invalidRange || exporting !== null}
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </Button>
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          <span className="font-semibold text-ink">Saldo adalah induk utama:</span> filter ini
          membatasi seluruh laporan ke proyek di saldo terpilih. Angka laporan dihitung dari
          transaksi; Dana Tersedia di menu Saldo bisa berbeda karena Dana Awal dan penyesuaian
          dana bukan transaksi.
        </p>
      </Card>

      {invalidRange && (
        <Card className="mb-5 border-warning/40 bg-[#fffaf0] p-4 text-sm text-mauve">
          Tanggal akhir tidak boleh sebelum tanggal mulai. Perbaiki rentang
          untuk melihat laporan.
        </Card>
      )}

      {!invalidRange && (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Pemasukan"
              value={money(totals?.totalIncome)}
              icon={ArrowUpRight}
              tone="income"
              hint="Sesuai filter aktif"
            />

            <StatCard
              label="Total Pengeluaran"
              value={money(totals?.totalExpense)}
              icon={ArrowDownRight}
              tone="expense"
              hint="Sesuai filter aktif"
            />

            <StatCard
              label="Saldo"
              value={money(totals?.balance)}
              icon={CircleDollarSign}
              tone="balance"
              hint="Pemasukan − pengeluaran dari transaksi"
            />

            <StatCard
              label="Jumlah Transaksi"
              value={transactionCount}
              icon={ReceiptText}
              tone="muted"
              hint="Seluruh hasil filter"
            />
          </div>

          {failed && (
            <div className="mb-5">
              <ErrorState
                message={
                  failed.isError
                    ? failed.error.message
                    : "Data gagal dimuat."
                }
                onRetry={refetchAll}
              />
            </div>
          )}

          <div className="space-y-5">
            <FundFlowPanel
              data={fundFlow.data}
              isPending={fundFlow.isPending}
              isError={fundFlow.isError}
              errorMessage={
                fundFlow.isError ? fundFlow.error.message : undefined
              }
              onRetry={() => void fundFlow.refetch()}
            />

            <ReportPanel
              title="Ringkasan Bulanan"
              description="Bulan tanpa transaksi tetap ditampilkan agar periode mudah dibaca."
            >
              {monthly.isError ? (
                <ErrorState
                  message={monthly.error.message}
                  onRetry={() => monthly.refetch()}
                />
              ) : monthly.isPending ? (
                <TableSkeleton rows={5} />
              ) : months.length === 0 ? (
                <EmptyState
                  title="Belum ada data bulanan"
                  description="Tambahkan transaksi atau ubah filter untuk melihat ringkasan per bulan."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                        <th className="px-4 py-3">Bulan</th>
                        <th className="px-4 py-3 text-right">Pemasukan</th>
                        <th className="px-4 py-3 text-right">Pengeluaran</th>
                        <th className="px-4 py-3 text-right">Saldo</th>
                        <th className="px-4 py-3 text-right">Transaksi</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-border-pink">
                      {months.map((point) => (
                        <tr
                          key={point.month}
                          className="transition hover:bg-blush/40"
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-semibold capitalize text-ink">
                            {formatMonth(point.month)}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-income">
                            {rupiah(point.totalIncome)}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-expense">
                            {rupiah(point.totalExpense)}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-ink">
                            {rupiah(point.balance)}
                          </td>

                          <td className="px-4 py-3 text-right tabular-nums text-muted">
                            {point.transactionCount.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ReportPanel>

            <ReportPanel
              title="Breakdown per Katalog"
              description={`Total transaksi dikelompokkan per katalog, diurutkan dari nominal terbesar, dan ditampilkan ${CATALOG_PAGE_SIZE} baris per halaman. Export PDF/Excel tetap mencakup seluruh ${catalogs.length.toLocaleString("id-ID")} katalog sesuai filter.`}
            >
              {catalog.isError ? (
                <ErrorState
                  message={catalog.error.message}
                  onRetry={() => catalog.refetch()}
                />
              ) : catalog.isPending ? (
                <TableSkeleton rows={5} />
              ) : catalogs.length === 0 ? (
                <EmptyState
                  title="Belum ada katalog dalam filter"
                  description="Katalog muncul setelah transaksi pada proyek dan rentang waktu tertentu dicatat."
                />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-sm">
                      <thead>
                        <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                          <th className="px-4 py-3">Katalog</th>
                          <th className="px-4 py-3">Jenis</th>
                          <th className="px-4 py-3 text-right">Transaksi</th>
                          <th className="px-4 py-3 text-right">Total</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-border-pink">
                        {paginatedCatalogs.map((row) => (
                          <tr
                            key={row.catalogId}
                            className="transition hover:bg-blush/40"
                          >
                            <td className="px-4 py-3">
                              <p className="font-semibold text-ink">
                                {row.name}
                              </p>
                            </td>

                            <td className="px-4 py-3">
                              <Badge className={flowTypeStyles[row.type]}>
                                {flowTypeLabels[row.type]}
                              </Badge>
                            </td>

                            <td className="px-4 py-3 text-right tabular-nums text-muted">
                              {row.transactionCount.toLocaleString("id-ID")}
                            </td>

                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-ink">
                              {rupiah(row.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="border-t border-border-pink">
                    <Pagination
                      page={currentCatalogPage}
                      totalPages={Math.max(totalCatalogPages, 1)}
                      onPageChange={(page) =>
                        setCatalogPage(Math.min(Math.max(page, 1), totalCatalogPages))
                      }
                    />
                  </div>
                </>
              )}
            </ReportPanel>

            <ReportPanel
              title="Breakdown per Proyek"
              description="Perbandingan lintas proyek untuk filter tanggal dan jenis tertentu, termasuk proyek arsip."
            >
              {project.isError ? (
                <ErrorState
                  message={project.error.message}
                  onRetry={() => project.refetch()}
                />
              ) : project.isPending ? (
                <TableSkeleton rows={5} />
              ) : projectsReport.length === 0 ? (
                <EmptyState
                  title="Belum ada proyek dalam filter"
                  description="Ubah filter atau catat transaksi untuk melihat perbandingan antar proyek."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                        <th className="px-4 py-3">Proyek</th>
                        <th className="px-4 py-3 text-right">Pemasukan</th>
                        <th className="px-4 py-3 text-right">Pengeluaran</th>
                        <th className="px-4 py-3 text-right">Saldo</th>
                        <th className="px-4 py-3 text-right">Transaksi</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-border-pink">
                      {projectsReport.map((row) => (
                        <tr
                          key={row.projectId}
                          className="transition hover:bg-blush/40"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-ink">
                              {row.name}
                            </p>
                            <p className="mt-0.5 text-[11px] font-medium text-muted">
                              {row.code}
                            </p>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-income">
                            {rupiah(row.totalIncome)}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-expense">
                            {rupiah(row.totalExpense)}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-ink">
                            {rupiah(row.balance)}
                          </td>

                          <td className="px-4 py-3 text-right tabular-nums text-muted">
                            {row.transactionCount.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ReportPanel>
          </div>
        </>
      )}
    </>
  );
}
