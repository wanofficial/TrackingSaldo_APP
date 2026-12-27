import type { Response } from "express";
import * as ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { Prisma } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { badRequest, notFound } from "../utils/errors";
import { assertReportLookupFilters, reportService } from "./report.service";
import { transactionService } from "./transaction.service";
import type {
  CatalogReportRow,
  MonthlyReportPoint,
  ProjectReportRow,
  ReportTotals,
} from "../types/report.types";
import type { TransactionWithNames } from "../types/transaction.types";
import type { ReportFilters } from "../validators/report.validator";

const HEADER_FILL = "FFFFF7FA";
const MONEY_FORMAT = "#,##0.00";
const EXPORT_MAX_ROWS = 50_000;
const SIGNER_NAME = "Septiana Sukma Dewi";
const ZERO = new Prisma.Decimal(0);

type FlowType = "INCOME" | "EXPENSE";

interface ReportData {
  totals: ReportTotals;
  monthly: MonthlyReportPoint[];
  catalogs: CatalogReportRow[];
  projects: ProjectReportRow[];
  transactions: TransactionWithNames[];
  saldo: { code: string; name: string } | null;
  project: { code: string; name: string } | null;
  catalog: { name: string; projectId: string } | null;
  capped: boolean;
}

function typeLabel(type: FlowType): string {
  return type === "INCOME" ? "Pemasukan" : "Pengeluaran";
}

function signedAmount(row: TransactionWithNames): Prisma.Decimal {
  const amount = new Prisma.Decimal(row.amount);
  return row.type === "INCOME" ? amount : amount.negated();
}

function formatIDR(value: string | number | Prisma.Decimal): string {
  const decimal = new Prisma.Decimal(value);
  const sign = decimal.isNegative() ? "-" : "";
  const abs = decimal.abs().toFixed(2);
  const [whole, frac] = abs.split(".");
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp ${grouped},${frac ?? "00"}`;
}

function formatDateId(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatMonthId(value: string): string {
  const date = new Date(`${value}-01T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatPrintedAt(): string {
  return new Date().toLocaleString("id-ID", { timeZone: env.APP_TIMEZONE });
}

function reportPeriod(filters: ReportFilters): string {
  if (filters.from && filters.to) {
    return `${formatDateId(filters.from)} s/d ${formatDateId(filters.to)}`;
  }
  if (filters.from) return `Mulai ${formatDateId(filters.from)}`;
  if (filters.to) return `Sampai ${formatDateId(filters.to)}`;
  return "Semua periode";
}

function fileStamp(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: env.APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function loadReportData(filters: ReportFilters): Promise<ReportData> {
  assertReportLookupFilters(filters);
  const [totals, monthly, catalogs, projects, transactions, saldo, project, catalog] =
    await Promise.all([
      reportService.summary(filters),
      reportService.monthly(filters),
      reportService.byCatalog(filters),
      reportService.byProject(filters),
      transactionService.exportRows({
        ...filters,
        page: 1,
        limit: EXPORT_MAX_ROWS,
        sortBy: "transactionDate",
        sortOrder: "desc",
      }),
      filters.saldoId
        ? prisma.saldo.findUnique({
            where: { id: filters.saldoId },
            select: { code: true, name: true },
          })
        : Promise.resolve(null),
      filters.projectId
        ? prisma.project.findUnique({
            where: { id: filters.projectId },
            select: { code: true, name: true },
          })
        : Promise.resolve(null),
      filters.catalogId
        ? prisma.catalog.findUnique({
            where: { id: filters.catalogId },
            select: { name: true, projectId: true },
          })
        : Promise.resolve(null),
    ]);

  if (filters.saldoId && !saldo) throw notFound("Saldo tidak ditemukan.");
  if (filters.projectId && !project) throw notFound("Proyek tidak ditemukan.");
  if (filters.catalogId && !catalog) throw notFound("Katalog tidak ditemukan.");
  if (project && catalog && catalog.projectId !== filters.projectId) {
    throw badRequest("Katalog tidak sesuai dengan proyek yang dipilih.");
  }

  return {
    totals,
    monthly,
    catalogs,
    projects,
    transactions,
    saldo,
    project,
    catalog,
    capped: transactions.length >= EXPORT_MAX_ROWS,
  };
}

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FF382630" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  row.alignment = { vertical: "middle" };
}

function createTable(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: string[],
  widths: number[],
) {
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

function formatMoneyCell(
  row: ExcelJS.Row,
  column: number,
  value: string | Prisma.Decimal,
) {
  const cell = row.getCell(column);
  const decimal = new Prisma.Decimal(value);
  // Excel numbers are IEEE-754 doubles; write unsafe amounts as exact text.
  cell.value = decimal.abs().gt(Number.MAX_SAFE_INTEGER)
    ? decimal.toFixed(2)
    : decimal.toNumber();
  cell.numFmt = MONEY_FORMAT;
}

function buildSummarySheet(
  workbook: ExcelJS.Workbook,
  data: ReportData,
  filters: ReportFilters,
) {
  const sheet = workbook.addWorksheet("Ringkasan");
  sheet.columns = [
    { header: "Informasi", key: "label", width: 28 },
    { header: "Nilai", key: "value", width: 46 },
  ];
  styleHeader(sheet.getRow(1));

  const infoRows: Array<[string, string]> = [
    [
      "Saldo",
      data.saldo ? `${data.saldo.name} (${data.saldo.code})` : "Semua saldo",
    ],
    [
      "Proyek",
      data.project ? `${data.project.name} (${data.project.code})` : "Semua proyek",
    ],
    ["Katalog", data.catalog?.name ?? "Semua katalog"],
    ["Jenis", filters.type ? typeLabel(filters.type) : "Semua jenis"],
    ["Tanggal mulai", filters.from ? formatDateId(filters.from) : "Semua"],
    ["Tanggal akhir", filters.to ? formatDateId(filters.to) : "Semua"],
    ["Pencarian", filters.search ?? "Semua"],
    ["Dicetak", formatPrintedAt()],
  ];

  for (const [label, value] of infoRows) {
    const row = sheet.addRow({ label, value });
    row.getCell(1).font = { bold: true };
  }

  sheet.addRow({});
  const metricHeader = sheet.addRow({ label: "Metrik", value: "Nilai" });
  styleHeader(metricHeader);

  const metrics: Array<[string, string]> = [
    ["Total Pemasukan", data.totals.totalIncome],
    ["Total Pengeluaran", data.totals.totalExpense],
    ["Saldo", data.totals.balance],
  ];
  for (const [label, value] of metrics) {
    const row = sheet.addRow({ label, value: 0 });
    row.getCell(1).font = { bold: true };
    formatMoneyCell(row, 2, value);
  }

  const countRow = sheet.addRow({
    label: "Jumlah Transaksi",
    value: data.totals.transactionCount,
  });
  countRow.getCell(1).font = { bold: true };

  if (data.capped) {
    const noteRow = sheet.addRow({
      label: "Catatan",
      value: `Tabel transaksi dibatasi ${EXPORT_MAX_ROWS.toLocaleString("id-ID")} baris pertama.`,
    });
    noteRow.getCell(1).font = { bold: true };
    noteRow.getCell(2).alignment = { wrapText: true };
  }
}

function buildMonthlySheet(workbook: ExcelJS.Workbook, data: ReportData) {
  const sheet = createTable(
    workbook,
    "Bulanan",
    ["Bulan", "Pemasukan", "Pengeluaran", "Saldo", "Transaksi"],
    [16, 20, 20, 20, 12],
  );

  for (const point of data.monthly) {
    const row = sheet.addRow([
      point.month,
      0,
      0,
      0,
      point.transactionCount,
    ]);
    formatMoneyCell(row, 2, point.totalIncome);
    formatMoneyCell(row, 3, point.totalExpense);
    formatMoneyCell(row, 4, point.balance);
  }
}

function buildCatalogSheet(workbook: ExcelJS.Workbook, data: ReportData) {
  const sheet = createTable(
    workbook,
    "Per Katalog",
    ["Nama Katalog", "Jenis", "Total", "Transaksi"],
    [32, 16, 20, 12],
  );

  for (const row of data.catalogs) {
    const excelRow = sheet.addRow([
      row.name,
      typeLabel(row.type),
      0,
      row.transactionCount,
    ]);
    formatMoneyCell(excelRow, 3, row.totalAmount);
  }
}

function buildProjectSheet(workbook: ExcelJS.Workbook, data: ReportData) {
  const sheet = createTable(
    workbook,
    "Per Proyek",
    ["Kode", "Nama Proyek", "Pemasukan", "Pengeluaran", "Saldo", "Transaksi"],
    [22, 32, 20, 20, 20, 12],
  );

  for (const row of data.projects) {
    const excelRow = sheet.addRow([
      row.code,
      row.name,
      0,
      0,
      0,
      row.transactionCount,
    ]);
    formatMoneyCell(excelRow, 3, row.totalIncome);
    formatMoneyCell(excelRow, 4, row.totalExpense);
    formatMoneyCell(excelRow, 5, row.balance);
  }
}

function buildTransactionSheet(workbook: ExcelJS.Workbook, data: ReportData) {
  const sheet = createTable(
    workbook,
    "Transaksi",
    [
      "Tanggal",
      "Proyek",
      "Katalog",
      "Jenis",
      "Keterangan",
      "Jumlah",
      "Lampiran",
    ],
    [14, 28, 28, 16, 44, 20, 12],
  );
  for (const column of [2, 3, 5]) {
    sheet.getColumn(column).alignment = { wrapText: true, vertical: "top" };
  }

  for (const row of data.transactions) {
    const excelRow = sheet.addRow([
      row.transactionDate,
      row.projectName,
      row.catalogName ?? "Tanpa katalog",
      typeLabel(row.type),
      row.description,
      0,
      row.hasAttachment ? "Ya" : "Tidak",
    ]);
    formatMoneyCell(excelRow, 6, signedAmount(row));
  }

  const total = data.transactions.reduce(
    (sum, row) => sum.plus(signedAmount(row)),
    ZERO,
  );
  const totalRow = sheet.addRow(["Total", "", "", "", "", 0, ""]);
  totalRow.font = { bold: true };
  formatMoneyCell(totalRow, 6, total);

  if (data.capped) {
    const noteRow = sheet.addRow([
      `Catatan: hanya ${EXPORT_MAX_ROWS.toLocaleString("id-ID")} transaksi pertama yang diekspor.`,
    ]);
    noteRow.font = { italic: true, color: { argb: "FF6B7280" } };
  }
}

interface PdfColumn {
  header: string;
  width: number;
  align?: "left" | "right" | "center";
}

interface PdfColumnSpec extends Omit<PdfColumn, "width"> {
  ratio: number;
}

function scalePdfColumns(
  specs: PdfColumnSpec[],
  pageWidth: number,
): PdfColumn[] {
  const total = specs.reduce((sum, spec) => sum + spec.ratio, 0);
  return specs.map((spec) => ({
    header: spec.header,
    width: (spec.ratio / total) * pageWidth,
    align: spec.align,
  }));
}

function drawPdfTable(
  doc: PDFKit.PDFDocument,
  columns: PdfColumn[],
  rows: string[][],
  left: number,
  pageWidth: number,
  bottomLimit: number,
  emptyText = "Tidak ada data pada filter ini.",
) {
  const padding = 4;
  const fontSize = 8;
  const minRowHeight = 16;
  const headerFill = "#E5E7EB";
  const borderColor = "#D1D5DB";

  doc.font("Helvetica-Bold").fontSize(fontSize);
  const headerHeight = Math.max(
    minRowHeight,
    ...columns.map(
      (column) =>
        doc.heightOfString(column.header, {
          width: column.width - padding * 2,
        }) +
        padding * 2,
    ),
  );

  let y = doc.y;
  if (y + headerHeight + minRowHeight > bottomLimit) {
    doc.addPage();
    y = doc.page.margins.top;
  }

  const drawHeader = () => {
    let x = left;
    for (const column of columns) {
      doc
        .rect(x, y, column.width, headerHeight)
        .fillAndStroke(headerFill, borderColor);
      doc
        .font("Helvetica-Bold")
        .fontSize(fontSize)
        .fillColor("#111827")
        .text(column.header, x + padding, y + padding, {
          width: column.width - padding * 2,
          height: headerHeight - padding * 2,
          align: column.align ?? "left",
        });
      x += column.width;
    }
    y += headerHeight;
  };

  drawHeader();

  if (rows.length === 0) {
    doc.font("Helvetica-Oblique").fontSize(fontSize);
    const rowHeight = Math.max(
      minRowHeight,
      doc.heightOfString(emptyText, { width: pageWidth - padding * 2 }) +
        padding * 2,
    );
    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      y = doc.page.margins.top;
      drawHeader();
    }
    doc
      .rect(left, y, pageWidth, rowHeight)
      .fillAndStroke("#FFFFFF", borderColor);
    doc
      .font("Helvetica-Oblique")
      .fontSize(fontSize)
      .fillColor("#6B7280")
      .text(emptyText, left + padding, y + padding, {
        width: pageWidth - padding * 2,
        height: rowHeight - padding * 2,
      });
    y += rowHeight;
    doc.y = y + 8;
    return;
  }

  for (const row of rows) {
    doc.font("Helvetica").fontSize(fontSize);
    const heights = row.map((cell, index) =>
      doc.heightOfString(cell || " ", {
        width: columns[index]!.width - padding * 2,
      }),
    );
    const rowHeight = Math.max(
      minRowHeight,
      ...heights.map((height) => height + padding * 2),
    );

    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      y = doc.page.margins.top;
      drawHeader();
    }

    let x = left;
    row.forEach((cell, index) => {
      const column = columns[index]!;
      doc
        .rect(x, y, column.width, rowHeight)
        .fillAndStroke("#FFFFFF", borderColor);
      doc
        .font("Helvetica")
        .fontSize(fontSize)
        .fillColor("#111827")
        .text(cell, x + padding, y + padding, {
          width: column.width - padding * 2,
          height: rowHeight - padding * 2,
          align: column.align ?? "left",
        });
      x += column.width;
    });
    y += rowHeight;
  }

  doc.y = y + 8;
}

export const exportService = {
  async streamWorkbook(res: Response, filters: ReportFilters): Promise<void> {
    const data = await loadReportData(filters);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "TrackingSaldo";
    workbook.created = new Date();

    buildSummarySheet(workbook, data, filters);
    buildMonthlySheet(workbook, data);
    buildCatalogSheet(workbook, data);
    buildProjectSheet(workbook, data);
    buildTransactionSheet(workbook, data);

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

  async streamPdf(res: Response, filters: ReportFilters): Promise<void> {
    const data = await loadReportData(filters);
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 36,
      bufferPages: true,
    });

    res.status(200);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tracking-saldo-report-${fileStamp()}.pdf"`,
    );
    doc.pipe(res);

    const left = doc.page.margins.left;
    const pageWidth =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const bottomLimit = () =>
      doc.page.height - doc.page.margins.bottom - 26;

    doc
      .font("Helvetica-Bold")
      .fontSize(16)
      .fillColor("#111827")
      .text("LAPORAN KEUANGAN", left, doc.y, {
        width: pageWidth,
        align: "left",
      });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#6B7280")
      .text(
        "TrackingSaldo · Ringkasan pemasukan, pengeluaran, dan saldo",
        left,
        doc.y,
        { width: pageWidth },
      );
    doc.moveDown(0.6);

    const infoLines: Array<[string, string]> = [
      [
        "Saldo",
        data.saldo ? `${data.saldo.name} (${data.saldo.code})` : "Semua saldo",
      ],
      [
        "Proyek",
        data.project
          ? `${data.project.name} (${data.project.code})`
          : "Semua proyek",
      ],
      ["Katalog", data.catalog?.name ?? "Semua katalog"],
      ["Jenis", filters.type ? typeLabel(filters.type) : "Semua jenis"],
      ["Periode", reportPeriod(filters)],
      ["Dicetak", formatPrintedAt()],
    ];
    if (filters.search) infoLines.push(["Pencarian", filters.search]);

    for (const [label, value] of infoLines) {
      const y = doc.y;
      doc
        .font("Helvetica")
        .fontSize(8.5)
        .fillColor("#374151")
        .text(label, left, y, { width: 70 });
      doc
        .font("Helvetica-Bold")
        .fontSize(8.5)
        .fillColor("#111827")
        .text(value, left + 76, y, { width: pageWidth - 76 });
      doc.moveDown(0.15);
    }

    doc.moveDown(0.4);
    doc
      .moveTo(left, doc.y)
      .lineTo(left + pageWidth, doc.y)
      .lineWidth(0.8)
      .strokeColor("#D1D5DB")
      .stroke();
    doc.moveDown(0.6);

    const section = (title: string) => {
      if (doc.y + 64 > bottomLimit()) doc.addPage();
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor("#111827")
        .text(title, left, doc.y, { width: pageWidth });
      doc.moveDown(0.35);
    };

    section("Ringkasan");
    drawPdfTable(
      doc,
      scalePdfColumns(
        [
          { header: "Keterangan", ratio: 1.2 },
          { header: "Nilai", ratio: 1, align: "right" },
        ],
        pageWidth,
      ),
      [
        ["Total Pemasukan", formatIDR(data.totals.totalIncome)],
        ["Total Pengeluaran", formatIDR(data.totals.totalExpense)],
        ["Saldo", formatIDR(data.totals.balance)],
        [
          "Jumlah Transaksi",
          data.totals.transactionCount.toLocaleString("id-ID"),
        ],
      ],
      left,
      pageWidth,
      bottomLimit(),
    );

    section("Ringkasan Bulanan");
    drawPdfTable(
      doc,
      scalePdfColumns(
        [
          { header: "Bulan", ratio: 1.1 },
          { header: "Pemasukan", ratio: 1.4, align: "right" },
          { header: "Pengeluaran", ratio: 1.4, align: "right" },
          { header: "Saldo", ratio: 1.4, align: "right" },
          { header: "Transaksi", ratio: 0.9, align: "right" },
        ],
        pageWidth,
      ),
      data.monthly.map((point) => [
        formatMonthId(point.month),
        formatIDR(point.totalIncome),
        formatIDR(point.totalExpense),
        formatIDR(point.balance),
        point.transactionCount.toLocaleString("id-ID"),
      ]),
      left,
      pageWidth,
      bottomLimit(),
      "Tidak ada data bulanan pada filter ini.",
    );

    section("Breakdown per Katalog");
    drawPdfTable(
      doc,
      scalePdfColumns(
        [
          { header: "Nama Katalog", ratio: 2.8 },
          { header: "Jenis", ratio: 1 },
          { header: "Transaksi", ratio: 0.9, align: "right" },
          { header: "Total", ratio: 1.5, align: "right" },
        ],
        pageWidth,
      ),
      data.catalogs.map((row) => [
        row.name,
        typeLabel(row.type),
        row.transactionCount.toLocaleString("id-ID"),
        formatIDR(row.totalAmount),
      ]),
      left,
      pageWidth,
      bottomLimit(),
      "Belum ada katalog dalam filter ini.",
    );

    section("Breakdown per Proyek");
    drawPdfTable(
      doc,
      scalePdfColumns(
        [
          { header: "Kode", ratio: 0.8 },
          { header: "Nama Proyek", ratio: 2 },
          { header: "Pemasukan", ratio: 1.2, align: "right" },
          { header: "Pengeluaran", ratio: 1.2, align: "right" },
          { header: "Saldo", ratio: 1.2, align: "right" },
          { header: "Transaksi", ratio: 0.8, align: "right" },
        ],
        pageWidth,
      ),
      data.projects.map((row) => [
        row.code,
        row.name,
        formatIDR(row.totalIncome),
        formatIDR(row.totalExpense),
        formatIDR(row.balance),
        row.transactionCount.toLocaleString("id-ID"),
      ]),
      left,
      pageWidth,
      bottomLimit(),
      "Belum ada proyek dalam filter ini.",
    );

    section("Daftar Transaksi");
    drawPdfTable(
      doc,
      scalePdfColumns(
        [
          { header: "Tanggal", ratio: 0.9 },
          { header: "Proyek", ratio: 1.5 },
          { header: "Katalog", ratio: 1.8 },
          { header: "Jenis", ratio: 1 },
          { header: "Keterangan", ratio: 3 },
          { header: "Jumlah", ratio: 1.6, align: "right" },
        ],
        pageWidth,
      ),
      data.transactions.map((row) => [
        formatDateId(row.transactionDate),
        row.projectName,
        row.catalogName ?? "Tanpa katalog",
        typeLabel(row.type),
        row.description,
        formatIDR(signedAmount(row)),
      ]),
      left,
      pageWidth,
      bottomLimit(),
      "Tidak ada transaksi pada filter ini.",
    );

    if (data.capped) {
      if (doc.y + 20 > bottomLimit()) doc.addPage();
      doc
        .font("Helvetica-Oblique")
        .fontSize(8)
        .fillColor("#6B7280")
        .text(
          `Catatan: hanya ${EXPORT_MAX_ROWS.toLocaleString("id-ID")} transaksi pertama yang diekspor.`,
          left,
          doc.y,
          { width: pageWidth },
        );
    }

    // Sign-off block. It uses the free space at the end of the page without
    // changing the report layout, and moves to a new page only if truly needed.
    const signatureHeight = 44;
    if (doc.y + signatureHeight > bottomLimit()) doc.addPage();
    const signatureWidth = 200;
    const signatureX = left + pageWidth - signatureWidth;
    const signatureTop = doc.y + 2;
    const signatureLineY = signatureTop + 26;
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#374151")
      .text("Mengetahui,", signatureX, signatureTop, {
        width: signatureWidth,
        align: "center",
      });
    doc
      .moveTo(signatureX + 24, signatureLineY)
      .lineTo(signatureX + signatureWidth - 24, signatureLineY)
      .lineWidth(0.8)
      .strokeColor("#9CA3AF")
      .stroke();
    doc
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor("#111827")
      .text(SIGNER_NAME, signatureX, signatureLineY + 4, {
        width: signatureWidth,
        align: "center",
      });
    doc.y = signatureLineY + 16;

    const range = doc.bufferedPageRange();
    const footerY = doc.page.height - doc.page.margins.bottom - 10;
    for (let index = range.start; index < range.start + range.count; index += 1) {
      doc.switchToPage(index);
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#6B7280")
        .text(`Halaman ${index + 1} dari ${range.count}`, left, footerY, {
          width: pageWidth,
          align: "center",
          lineBreak: false,
        });
    }

    doc.end();
    await new Promise<void>((resolve, reject) => {
      res.on("finish", resolve);
      res.on("error", reject);
      doc.on("error", reject);
    });
  },
};
