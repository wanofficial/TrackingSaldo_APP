"use client";

import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CircleDollarSign,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FundFlowParty, FundFlowReport } from "@/types/report";

interface FundFlowPanelProps {
  data: FundFlowReport | undefined;
  isPending: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
}

const metricTones = {
  income: { icon: "bg-[#e7f6f0] text-income", value: "text-income" },
  expense: { icon: "bg-[#fdecef] text-expense", value: "text-expense" },
  transfer: { icon: "bg-blush text-primary-deep", value: "text-primary-deep" },
  balance: { icon: "bg-soft-pink text-balance", value: "text-ink" },
} as const;

function FlowMetric({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone: keyof typeof metricTones;
}) {
  return (
    <div className="rounded-xl border border-border-pink bg-white p-3.5">
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
            metricTones[tone].icon,
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</p>
      </div>
      <p
        className={cn(
          "mt-2 break-words text-base font-bold tabular-nums sm:text-lg",
          metricTones[tone].value,
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

function FlowPartyCard({ label, party }: { label: string; party: FundFlowParty }) {
  return (
    <div className="min-w-0 rounded-lg bg-white/85 px-3 py-2 ring-1 ring-border-pink/70">
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="break-words text-sm font-semibold text-ink">{party.projectName}</p>
      <p className="break-words text-[11px] text-muted">
        {party.saldoName} ({party.saldoCode}) · {party.projectCode}
      </p>
    </div>
  );
}

export function FundFlowPanel({
  data,
  isPending,
  isError,
  errorMessage,
  onRetry,
}: FundFlowPanelProps) {
  const transfers = data?.transfers ?? [];
  const saldos = data?.saldos ?? [];
  const summary = data?.summary;
  const hasActivity = transfers.length > 0 || saldos.length > 0;
  const rupiah = (value: string) => formatCurrency(value);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Alur Dana</CardTitle>
        <CardDescription>
          Arah dana pada filter proyek dan tanggal: pemasukan/pengeluaran eksternal dipisahkan
          dari perpindahan dana antar proyek atau saldo. Filter jenis tidak diterapkan agar kedua
          sisi transfer tetap terbaca.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isError ? (
          <ErrorState message={errorMessage ?? "Alur dana gagal dimuat."} onRetry={onRetry} />
        ) : isPending || !data || !summary ? (
          <TableSkeleton rows={4} />
        ) : !hasActivity ? (
          <EmptyState
            title="Belum ada alur dana pada filter ini"
            description="Catat pemasukan, pengeluaran, atau transfer antar proyek/saldo untuk melihat arah dana di sini."
          />
        ) : (
          <div className="space-y-5">
            <p className="rounded-xl bg-light-pink/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
              <span className="font-semibold text-ink">Cara membaca:</span> pemasukan dan
              pengeluaran eksternal adalah transaksi biasa. Transfer ditampilkan sekali sebagai
              arah dana (dari → ke) agar tidak dihitung ganda. Saat filter jenis disetel “Semua
              jenis”, Arus Bersih sama dengan Saldo pada ringkasan di atas. Dana Awal dan
              penyesuaian dana di menu Saldo tidak tercatat sebagai transaksi, sehingga hanya
              mengubah Dana Tersedia dan tidak dihitung di laporan ini.
            </p>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <FlowMetric
                label="Dana Masuk Eksternal"
                value={rupiah(summary.externalIncome)}
                hint="Pemasukan biasa, bukan transfer"
                icon={ArrowUpRight}
                tone="income"
              />
              <FlowMetric
                label="Dana Keluar Eksternal"
                value={rupiah(summary.externalExpense)}
                hint="Pengeluaran biasa, bukan transfer"
                icon={ArrowDownRight}
                tone="expense"
              />
              <FlowMetric
                label="Transfer Internal"
                value={rupiah(summary.transferTotal)}
                hint={`${summary.transferCount.toLocaleString("id-ID")} perpindahan dana tercatat`}
                icon={ArrowLeftRight}
                tone="transfer"
              />
              <FlowMetric
                label="Arus Bersih"
                value={rupiah(summary.netFlow)}
                hint="Dana masuk − dana keluar ± transfer dalam cakupan filter"
                icon={CircleDollarSign}
                tone="balance"
              />
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink">Perpindahan Dana</h3>
                  <p className="text-xs text-muted">
                    Dana berpindah dari proyek sumber ke proyek tujuan; saldo induk ikut
                    menyesuaikan.
                  </p>
                </div>
                <Badge>{summary.transferCount.toLocaleString("id-ID")} transfer</Badge>
              </div>

              {transfers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border-pink bg-light-pink/40 px-4 py-3 text-xs text-muted">
                  Tidak ada transfer antar proyek atau saldo pada filter ini. Seluruh dana
                  masuk/keluar di atas adalah transaksi eksternal.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {transfers.map((transfer) => (
                    <li
                      key={transfer.id}
                      className="rounded-xl border border-border-pink bg-light-pink/40 p-3"
                    >
                      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
                        <FlowPartyCard label="Dari" party={transfer.from} />
                        <div className="flex items-center justify-between gap-2 sm:flex-col sm:justify-center sm:px-1">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-bold tabular-nums text-primary-deep shadow-sm ring-1 ring-border-pink">
                            {rupiah(transfer.amount)}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </span>
                          <span className="text-[11px] text-muted">
                            {formatDate(transfer.transactionDate)}
                          </span>
                        </div>
                        <FlowPartyCard label="Ke" party={transfer.to} />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border-pink/70 pt-2 text-[11px] text-muted">
                        <Badge>
                          {transfer.sameSaldo ? "Dalam saldo yang sama" : "Antar saldo"}
                        </Badge>
                        <span className="break-words">
                          {transfer.description || "Tanpa keterangan"}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {saldos.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-ink">Arus per Saldo</h3>
                <p className="text-xs text-muted">
                  Hanya sisi transaksi yang masuk cakupan filter yang dihitung. Arus bersih =
                  pemasukan eksternal + transfer masuk − pengeluaran eksternal − transfer keluar.
                </p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[780px] text-sm">
                    <thead>
                      <tr className="border-b border-border-pink bg-light-pink/70 text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                        <th className="px-4 py-3">Saldo</th>
                        <th className="px-4 py-3 text-right">Pemasukan Eksternal</th>
                        <th className="px-4 py-3 text-right">Pengeluaran Eksternal</th>
                        <th className="px-4 py-3 text-right">Transfer Masuk</th>
                        <th className="px-4 py-3 text-right">Transfer Keluar</th>
                        <th className="px-4 py-3 text-right">Arus Bersih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-pink">
                      {saldos.map((row) => (
                        <tr key={row.saldoId} className="transition hover:bg-blush/40">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-ink">{row.saldoName}</p>
                            <p className="mt-0.5 text-[11px] font-medium text-muted">
                              {row.saldoCode}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-income">
                            {rupiah(row.externalIncome)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-expense">
                            {rupiah(row.externalExpense)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink">
                            {rupiah(row.transferIn)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink">
                            {rupiah(row.transferOut)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-ink">
                            {rupiah(row.netFlow)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
