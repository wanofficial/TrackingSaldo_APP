"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  CircleDollarSign,
  Download,
  ReceiptText,
  RotateCcw,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { flowTypeLabels, flowTypeStyles } from "@/constants/transaction";
import { useClientTable } from "@/hooks/useClientTable";
import { useProjects } from "@/hooks/useProjects";
import {
  useCatalogReport,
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
import type { ReportFilters } from "@/types/report";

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
  const [projectId, setProjectId] = useState("");
  const [type, setType] = useState<FlowType | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [monthlySearch, setMonthlySearch] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);

  const invalidRange = Boolean(from && to && to < from);
  const filters = useMemo<ReportFilters>(
    () => ({
      projectId: projectId || undefined,
      type: type || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
    [projectId, type, from, to],
  );

  const projectsQuery = useProjects({ limit: 100 });
  const summary = useReportSummary(filters, !invalidRange);
  const monthly = useMonthlyReport(filters, !invalidRange);
  const catalog = useCatalogReport(filters, !invalidRange);
  const project = useProjectReport(filters, !invalidRange);

  const resetFilters = () => {
    setProjectId("");
    setType("");
    setFrom("");
    setTo("");
  };

  const refetchAll = () => {
    void summary.refetch();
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
      toast.error(error instanceof Error ? error.message : `Gagal mengunduh ${label.toLowerCase()}.`);
    } finally {
      setExporting(null);
    }
  };

  const failed = [summary, monthly, catalog, project].find((query) => query.isError);
  const totals = summary.data;
  const statsPending = summary.isPending || summary.isError;
  const money = (value?: string) =>
    statsPending ? "—" : `Rp ${formatDecimal(value ?? "0")}`;
  const transactionCount = statsPending
    ? "—"
    : (totals?.transactionCount ?? 0).toLocaleString("id-ID");
  const projects = projectsQuery.data?.items ?? [];
  const selectedProject = projects.find((item) => item.id === projectId);
  const months = monthly.data ?? [];
  const catalogs = catalog.data ?? [];
  const projectsReport = project.data ?? [];
  const reportFilterKey = `${projectId}|${type}|${from}|${to}`;
  const monthlyTable = useClientTable(
    months,
    monthlySearch,
    (row) => row.month,
    reportFilterKey,
  );
  const catalogTable = useClientTable(
    catalogs,
    catalogSearch,
    (row) => `${row.name} ${row.type} ${row.projectCode} ${row.projectName}`,
    reportFilterKey,
  );
  const projectTable = useClientTable(
    projectsReport,
    projectSearch,
    (row) => `${row.code} ${row.name}`,
    reportFilterKey,
  );

  return (
    <>
      <PageHeader
        eyebrow="Financial Management"
        title="Financial Reports"
        description="Ringkasan pemasukan, pengeluaran, dan saldo dihitung ulang dari transaksi. Data proyek arsip tetap termasuk laporan historis."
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
        <div className="mb-3">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">
            Filter laporan &amp; export
          </p>
          <p className="mt-0.5 text-sm text-ink">
            Filter proyek, jenis, dan tanggal berlaku untuk tabel laporan sekaligus file Excel/PDF.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-[minmax(180px,1fr)_160px_170px_170px_auto] md:items-end">
          <Select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            aria-label="Filter proyek"
          >
            <option value="">Semua proyek</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
          <Select
            value={type}
            onChange={(event) => setType(event.target.value as FlowType | "")}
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
            onChange={(event) => setFrom(event.target.value)}
            aria-label="Tanggal mulai"
          />
          <Input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            aria-label="Tanggal akhir"
          />
          <div className="flex flex-wrap items-center gap-2 md:mb-0.5">
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void runExport("pdf", () => reportService.pdf(filters), "tracking-saldo-report.pdf", "Laporan PDF")}
              loading={exporting === "pdf"}
              disabled={invalidRange || exporting !== null}
            >
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void runExport("excel", () => reportService.excel(filters), "tracking-saldo-report.xlsx", "Laporan Excel")}
              loading={exporting === "excel"}
              disabled={invalidRange || exporting !== null}
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </Button>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-muted">
          File export akan berisi:{" "}
          <span className="font-semibold text-ink">
            {selectedProject
              ? `${selectedProject.name} (${selectedProject.code})`
              : "Semua proyek"}
          </span>
          {type ? ` · ${flowTypeLabels[type]}` : " · Semua jenis"}
          {from || to ? ` · ${from || "awal"} s/d ${to || "akhir"}` : " · Semua tanggal"}
        </p>
      </Card>

      {invalidRange && (
        <Card className="mb-5 border-warning/40 bg-[#fffaf0] p-4 text-sm text-mauve">
          Tanggal akhir tidak boleh sebelum tanggal mulai. Perbaiki rentang untuk melihat laporan.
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
              hint="Pemasukan dikurangi pengeluaran"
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
                message={failed.isError ? failed.error.message : "Data gagal dimuat."}
                onRetry={refetchAll}
              />
            </div>
          )}

          <div className="space-y-5">
            <ReportPanel
              title="Ringkasan Bulanan"
              description="Bulan tanpa transaksi tetap ditampilkan agar periode mudah dibaca."
            >
              {monthly.isError ? (
                <ErrorState message={monthly.error.message} onRetry={() => monthly.refetch()} />
              ) : monthly.isPending ? (
                <TableSkeleton rows={5} />
              ) : months.length === 0 ? (
                <EmptyState
                  title="Belum ada data bulanan"
                  description="Tambahkan transaksi atau ubah filter untuk melihat ringkasan per bulan."
                />
              ) : (
                <div className="space-y-3">
                  <div className="relative max-w-sm">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <Input
                      value={monthlySearch}
                      onChange={(event) => setMonthlySearch(event.target.value)}
                      placeholder="Filter bulan…"
                      className="pl-9"
                      aria-label="Filter ringkasan bulanan"
                    />
                  </div>
                  {monthlyTable.filteredItems.length === 0 ? (
                    <EmptyState
                      title="Tidak ada bulan yang cocok"
                      description="Ubah kata pencarian untuk melihat data bulanan."
                    />
                  ) : (
                    <>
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
                            {monthlyTable.pageItems.map((point) => (
                              <tr key={point.month} className="transition hover:bg-blush/40">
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
                      <Pagination
                        page={monthlyTable.page}
                        totalPages={monthlyTable.totalPages}
                        onPageChange={monthlyTable.setPage}
                      />
                    </>
                  )}
                </div>
              )}
            </ReportPanel>

            <ReportPanel
              title="Breakdown per Katalog"
              description="Total transaksi dikelompokkan per katalog dan diurutkan dari nominal terbesar."
            >
              {catalog.isError ? (
                <ErrorState message={catalog.error.message} onRetry={() => catalog.refetch()} />
              ) : catalog.isPending ? (
                <TableSkeleton rows={5} />
              ) : catalogs.length === 0 ? (
                <EmptyState
                  title="Belum ada katalog dalam filter"
                  description="Katalog muncul setelah transaksi pada proyek dan rentang waktu tertentu dicatat."
                />
              ) : (
                <div className="space-y-3">
                  <div className="relative max-w-sm">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <Input
                      value={catalogSearch}
                      onChange={(event) => setCatalogSearch(event.target.value)}
                      placeholder="Filter katalog atau proyek…"
                      className="pl-9"
                      aria-label="Filter breakdown katalog"
                    />
                  </div>
                  {catalogTable.filteredItems.length === 0 ? (
                    <EmptyState
                      title="Tidak ada katalog yang cocok"
                      description="Ubah kata pencarian untuk melihat breakdown katalog."
                    />
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] text-sm">
                          <thead>
                            <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                              <th className="px-4 py-3">Katalog</th>
                              <th className="px-4 py-3">Sumber Proyek</th>
                              <th className="px-4 py-3">Jenis</th>
                              <th className="px-4 py-3 text-right">Transaksi</th>
                              <th className="px-4 py-3 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-pink">
                            {catalogTable.pageItems.map((row) => (
                              <tr key={row.catalogId} className="transition hover:bg-blush/40">
                                <td className="px-4 py-3">
                                  <p className="font-semibold text-ink">{row.name}</p>
                                </td>
                                <td className="px-4 py-3">
                                  <p className="font-medium text-ink">{row.projectName}</p>
                                  <p className="mt-0.5 text-[11px] text-muted">{row.projectCode}</p>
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
                      <Pagination
                        page={catalogTable.page}
                        totalPages={catalogTable.totalPages}
                        onPageChange={catalogTable.setPage}
                      />
                    </>
                  )}
                </div>
              )}
            </ReportPanel>

            <ReportPanel
              title="Breakdown per Proyek"
              description="Perbandingan lintas proyek untuk filter tanggal dan jenis tertentu, termasuk proyek arsip."
            >
              {project.isError ? (
                <ErrorState message={project.error.message} onRetry={() => project.refetch()} />
              ) : project.isPending ? (
                <TableSkeleton rows={5} />
              ) : projectsReport.length === 0 ? (
                <EmptyState
                  title="Belum ada proyek dalam filter"
                  description="Ubah filter atau catat transaksi untuk melihat perbandingan antar proyek."
                />
              ) : (
                <div className="space-y-3">
                  <div className="relative max-w-sm">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <Input
                      value={projectSearch}
                      onChange={(event) => setProjectSearch(event.target.value)}
                      placeholder="Filter proyek…"
                      className="pl-9"
                      aria-label="Filter breakdown proyek"
                    />
                  </div>
                  {projectTable.filteredItems.length === 0 ? (
                    <EmptyState
                      title="Tidak ada proyek yang cocok"
                      description="Ubah kata pencarian untuk melihat breakdown proyek."
                    />
                  ) : (
                    <>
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
                            {projectTable.pageItems.map((row) => (
                              <tr key={row.projectId} className="transition hover:bg-blush/40">
                                <td className="px-4 py-3">
                                  <p className="font-semibold text-ink">{row.name}</p>
                                  <p className="mt-0.5 text-[11px] font-medium text-muted">{row.code}</p>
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
                      <Pagination
                        page={projectTable.page}
                        totalPages={projectTable.totalPages}
                        onPageChange={projectTable.setPage}
                      />
                    </>
                  )}
                </div>
              )}
            </ReportPanel>
          </div>
        </>
      )}
    </>
  );
}
