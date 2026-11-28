import type { Response } from "express";
import * as ExcelJS from "exceljs";
import { Prisma } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { reportService } from "./report.service";
import { transactionService } from "./transaction.service";
import type { ReportFilters } from "../validators/report.validator";

const HEADER_FILL = "FFFFF7FA";
const MONEY_FORMAT = "#,##0.00";

function toNumber(value: string): number {
  return new Prisma.Decimal(value).toNumber();
}

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FF382630" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  row.alignment = { vertical: "middle" };
}

function createTable(workbook: ExcelJS.Workbook, name: string, headers: string[], widths: number[]) {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = headers.map((header, index) => ({
    header,
    key: `c${index}`,
    width: widths[index] ?? 18,
  }));
  styleHeader(sheet.getRow(1));
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length },
  };
  return sheet;
}

function formatMoneyCell(row: ExcelJS.Row, column: number, value: string) {
  const cell = row.getCell(column);
  cell.value = toNumber(value);
  cell.numFmt = MONEY_FORMAT;
}

function fileStamp(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: env.APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const exportService = {
  async streamWorkbook(res: Response, filters: ReportFilters): Promise<void> {
    const [totals, monthly, catalogs, projects, transactions, project, catalog] = await Promise.all([
      reportService.summary(filters),
      reportService.monthly(filters),
      reportService.byCatalog(filters),
      reportService.byProject(filters),
      transactionService.exportRows({
        ...filters,
        page: 1,
        limit: 50_000,
        sortBy: "transactionDate",
        sortOrder: "desc",
      }),
      filters.projectId
        ? prisma.project.findUnique({
            where: { id: filters.projectId },
            select: { name: true },
          })
        : Promise.resolve(null),
      filters.catalogId
        ? prisma.catalog.findUnique({
            where: { id: filters.catalogId },
            select: { name: true },
          })
        : Promise.resolve(null),
    ]);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "TrackingSaldo";
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet("Ringkasan");
    summarySheet.columns = [
      { header: "Informasi", key: "label", width: 28 },
      { header: "Nilai", key: "value", width: 38 },
      { header: "", key: "spacer", width: 4 },
      { header: "", key: "spacer2", width: 4 },
    ];
    styleHeader(summarySheet.getRow(1));
    const infoRows: Array<[string, string]> = [
      ["Proyek", project?.name ?? "Semua proyek"],
      ["Katalog", catalog?.name ?? "Semua katalog"],
      ["Jenis", filters.type === "INCOME" ? "Pemasukan" : filters.type === "EXPENSE" ? "Pengeluaran" : "Semua jenis"],
      ["Tanggal mulai", filters.from ?? "Semua"],
      ["Tanggal akhir", filters.to ?? "Semua"],
      ["Pencarian", filters.search ?? "Semua"],
      ["Dicetak", new Date().toLocaleString("id-ID", { timeZone: env.APP_TIMEZONE })],
    ];
    for (const [label, value] of infoRows) {
      const row = summarySheet.addRow({ label, value });
      row.getCell("label").font = { bold: true };
    }
    summarySheet.addRow({});
    const metricHeader = summarySheet.addRow({ label: "Metrik", value: "Nilai" });
    styleHeader(metricHeader);
    const incomeRow = summarySheet.addRow({ label: "Total Pemasukan", value: 0 });
    formatMoneyCell(incomeRow, 2, totals.totalIncome);
    const expenseRow = summarySheet.addRow({ label: "Total Pengeluaran", value: 0 });
    formatMoneyCell(expenseRow, 2, totals.totalExpense);
    const balanceRow = summarySheet.addRow({ label: "Saldo", value: 0 });
    formatMoneyCell(balanceRow, 2, totals.balance);
    summarySheet.addRow({ label: "Jumlah Transaksi", value: totals.transactionCount });

    const monthlySheet = createTable(
      workbook,
      "Bulanan",
      ["Bulan", "Pemasukan", "Pengeluaran", "Saldo", "Transaksi"],
      [16, 20, 20, 20, 12],
    );
    for (const point of monthly) {
      const row = monthlySheet.addRow([point.month, 0, 0, 0, point.transactionCount]);
      formatMoneyCell(row, 2, point.totalIncome);
      formatMoneyCell(row, 3, point.totalExpense);
      formatMoneyCell(row, 4, point.balance);
    }

    const catalogSheet = createTable(
      workbook,
      "Per Katalog",
      ["Kode", "Nama Katalog", "Jenis", "Total", "Transaksi"],
      [22, 32, 16, 20, 12],
    );
    for (const row of catalogs) {
      const excelRow = catalogSheet.addRow([
        row.code,
        row.name,
        row.type === "INCOME" ? "Pemasukan" : "Pengeluaran",
        0,
        row.transactionCount,
      ]);
      formatMoneyCell(excelRow, 4, row.totalAmount);
    }

    const projectSheet = createTable(
      workbook,
      "Per Proyek",
      ["Kode", "Nama Proyek", "Pemasukan", "Pengeluaran", "Saldo", "Transaksi"],
      [22, 32, 20, 20, 20, 12],
    );
    for (const row of projects) {
      const excelRow = projectSheet.addRow([row.code, row.name, 0, 0, 0, row.transactionCount]);
      formatMoneyCell(excelRow, 3, row.totalIncome);
      formatMoneyCell(excelRow, 4, row.totalExpense);
      formatMoneyCell(excelRow, 5, row.balance);
    }

    const transactionSheet = createTable(
      workbook,
      "Transaksi",
      ["Tanggal", "Proyek", "Katalog", "Jenis", "Keterangan", "Jumlah", "Lampiran"],
      [14, 28, 28, 16, 44, 20, 12],
    );
    for (const row of transactions) {
      const amount = row.type === "INCOME" ? row.amount : new Prisma.Decimal(row.amount).negated().toFixed(2);
      const excelRow = transactionSheet.addRow([
        row.transactionDate,
        row.projectName,
        row.catalogName,
        row.type === "INCOME" ? "Pemasukan" : "Pengeluaran",
        row.description,
        0,
        row.hasAttachment ? "Ya" : "Tidak",
      ]);
      formatMoneyCell(excelRow, 6, amount);
    }

    res.status(200);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tracking-saldo-report-${fileStamp()}.xlsx"`,
    );
    await workbook.xlsx.write(res);
    res.end();
  },
};
