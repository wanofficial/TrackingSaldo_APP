import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { notFound } from "../utils/errors";
import { buildTransactionWhere } from "../utils/transaction-filter";
import type {
  CatalogReportRow,
  FundFlowParty,
  FundFlowReport,
  FundFlowSaldoRow,
  FundFlowTransfer,
  MonthlyReportPoint,
  ProjectReportRow,
  ReportTotals,
} from "../types/report.types";
import type { FundFlowFilters, ReportFilters } from "../validators/report.validator";

const ZERO = new Prisma.Decimal(0);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Invalid UUIDs must return 404 instead of reaching Prisma's UUID decoder (P2023). */
export function assertReportLookupFilters(filters: ReportFilters) {
  if (filters.saldoId && !UUID_PATTERN.test(filters.saldoId)) {
    throw notFound("Saldo tidak ditemukan.");
  }
  if (filters.projectId && !UUID_PATTERN.test(filters.projectId)) {
    throw notFound("Proyek tidak ditemukan.");
  }
  if (filters.catalogId && !UUID_PATTERN.test(filters.catalogId)) {
    throw notFound("Katalog tidak ditemukan.");
  }
}

interface AmountGroup {
  _sum: { amount: Prisma.Decimal | null };
  _count: { _all: number };
}

interface Bucket {
  income: Prisma.Decimal;
  expense: Prisma.Decimal;
  count: number;
}

const newBucket = (): Bucket => ({ income: ZERO, expense: ZERO, count: 0 });

function totalsFrom(bucket: Bucket, extra: Record<string, unknown> = {}): ReportTotals {
  return {
    ...extra,
    totalIncome: bucket.income.toFixed(2),
    totalExpense: bucket.expense.toFixed(2),
    balance: bucket.income.minus(bucket.expense).toFixed(2),
    transactionCount: bucket.count,
  };
}

function addToBucket(bucket: Bucket, type: "INCOME" | "EXPENSE", group: AmountGroup) {
  const amount = group._sum.amount ?? ZERO;
  if (type === "INCOME") bucket.income = bucket.income.plus(amount);
  else bucket.expense = bucket.expense.plus(amount);
  bucket.count += group._count._all;
}

function monthRange(start: string, end: string): string[] {
  const [startYear, startMonth] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  const months: string[] = [];
  let year = startYear!;
  let month = startMonth!;
  while (year < endYear! || (year === endYear! && month <= endMonth!)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

const FLOW_INCLUDE = {
  project: {
    select: {
      id: true,
      code: true,
      name: true,
      saldo: { select: { id: true, code: true, name: true } },
    },
  },
} as const satisfies Prisma.TransactionInclude;

type FlowTransaction = Prisma.TransactionGetPayload<{ include: typeof FLOW_INCLUDE }>;

interface FlowSaldoBucket {
  saldoId: string;
  saldoCode: string;
  saldoName: string;
  externalIncome: Prisma.Decimal;
  externalExpense: Prisma.Decimal;
  transferIn: Prisma.Decimal;
  transferOut: Prisma.Decimal;
}

function flowParty(transaction: FlowTransaction): FundFlowParty {
  return {
    projectId: transaction.project.id,
    projectCode: transaction.project.code,
    projectName: transaction.project.name,
    saldoId: transaction.project.saldo.id,
    saldoCode: transaction.project.saldo.code,
    saldoName: transaction.project.saldo.name,
  };
}

const NOTE_SEPARATOR = " \u2014 ";

/** Recover the optional note typed by the user from the generated transfer text. */
function transferNote(expense: FlowTransaction, income: FlowTransaction): string {
  const expenseText = expense.description.trim();
  const incomeText = income.description.trim();
  const candidates: Array<[text: string, prefix: string]> = [
    [expenseText, `Transfer ke ${income.project.name}`],
    [incomeText, `Transfer dari ${expense.project.name}`],
  ];
  for (const [text, prefix] of candidates) {
    if (text === prefix) return "";
    const separator = `${prefix}${NOTE_SEPARATOR}`;
    if (text.startsWith(separator)) return text.slice(separator.length).trim();
  }

  // Both parties may have been renamed after the transfer. Generated
  // descriptions still share the " — <note>" suffix at the end.
  const expenseGenerated = expenseText.startsWith("Transfer ke ");
  const incomeGenerated = incomeText.startsWith("Transfer dari ");
  if (expenseGenerated && incomeGenerated) {
    let index = expenseText.indexOf(NOTE_SEPARATOR);
    while (index !== -1) {
      const suffix = expenseText.slice(index);
      if (incomeText.endsWith(suffix)) {
        return suffix.slice(NOTE_SEPARATOR.length).trim();
      }
      index = expenseText.indexOf(NOTE_SEPARATOR, index + 1);
    }
    return "";
  }
  return expenseText;
}

export const reportService = {
  async summary(filters: ReportFilters): Promise<ReportTotals> {
    assertReportLookupFilters(filters);
    const groups = await prisma.transaction.groupBy({
      by: ["type"],
      where: buildTransactionWhere(filters),
      _sum: { amount: true },
      _count: { _all: true },
    });
    const bucket = newBucket();
    for (const group of groups) addToBucket(bucket, group.type, group);
    return totalsFrom(bucket);
  },

  /**
   * Fund-flow view: ordinary income/expense are external flows, while paired
   * transfer rows are reported once as source -> destination movements. Works
   * for all saldos/projects or a single one (the counterpart leg is still
   * loaded for display, but only in-scope legs affect summary totals).
   */
  async fundFlow(filters: FundFlowFilters): Promise<FundFlowReport> {
    assertReportLookupFilters(filters);
    const scopedRows = await prisma.transaction.findMany({
      where: buildTransactionWhere({
        saldoId: filters.saldoId,
        projectId: filters.projectId,
        from: filters.from,
        to: filters.to,
      }),
      include: FLOW_INCLUDE,
      orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });

    const groupIds = [
      ...new Set(
        scopedRows
          .map((row) => row.transferGroupId)
          .filter((id): id is string => id !== null),
      ),
    ];

    // When a saldo/project filter hides one side of a transfer, load its
    // counterpart so the pair is still reported as one movement.
    let partnerRows: FlowTransaction[] = [];
    if ((filters.saldoId || filters.projectId) && groupIds.length > 0) {
      partnerRows = await prisma.transaction.findMany({
        where: {
          ...buildTransactionWhere({ from: filters.from, to: filters.to }),
          transferGroupId: { in: groupIds },
        },
        include: FLOW_INCLUDE,
        orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      });
    }

    const scopedIds = new Set(scopedRows.map((row) => row.id));
    const allRows = new Map<string, FlowTransaction>();
    for (const row of scopedRows) allRows.set(row.id, row);
    for (const row of partnerRows) allRows.set(row.id, row);

    const groups = new Map<string, FlowTransaction[]>();
    for (const row of allRows.values()) {
      if (!row.transferGroupId) continue;
      const rows = groups.get(row.transferGroupId) ?? [];
      rows.push(row);
      groups.set(row.transferGroupId, rows);
    }

    let externalIncome = ZERO;
    let externalExpense = ZERO;
    let transferIn = ZERO;
    let transferOut = ZERO;
    let transferTotal = ZERO;
    const classified = new Set<string>();
    const saldoBuckets = new Map<string, FlowSaldoBucket>();
    const transfers: Array<{ transfer: FundFlowTransfer; createdAt: string }> = [];

    const bucketFor = (row: FlowTransaction): FlowSaldoBucket => {
      const saldo = row.project.saldo;
      let bucket = saldoBuckets.get(saldo.id);
      if (!bucket) {
        bucket = {
          saldoId: saldo.id,
          saldoCode: saldo.code,
          saldoName: saldo.name,
          externalIncome: ZERO,
          externalExpense: ZERO,
          transferIn: ZERO,
          transferOut: ZERO,
        };
        saldoBuckets.set(saldo.id, bucket);
      }
      return bucket;
    };

    for (const rows of groups.values()) {
      // A valid pair is exactly one EXPENSE and one INCOME row for the same
      // amount on different projects. Anything else is treated as ordinary flow.
      if (rows.length !== 2) continue;
      const expense = rows.find((row) => row.type === "EXPENSE");
      const income = rows.find((row) => row.type === "INCOME");
      if (!expense || !income) continue;
      if (!expense.amount.eq(income.amount)) continue;
      if (expense.project.id === income.project.id) continue;

      classified.add(expense.id);
      classified.add(income.id);
      transferTotal = transferTotal.plus(expense.amount);
      const from = flowParty(expense);
      const to = flowParty(income);
      const transfer: FundFlowTransfer = {
        id: expense.transferGroupId!,
        transactionDate: expense.transactionDate.toISOString().slice(0, 10),
        amount: expense.amount.toFixed(2),
        description: transferNote(expense, income),
        from,
        to,
        sameSaldo: from.saldoId === to.saldoId,
      };
      const createdAt = (expense.createdAt > income.createdAt
        ? expense.createdAt
        : income.createdAt
      ).toISOString();
      transfers.push({ transfer, createdAt });

      for (const row of rows) {
        if (!scopedIds.has(row.id)) continue;
        const bucket = bucketFor(row);
        if (row.type === "EXPENSE") {
          transferOut = transferOut.plus(row.amount);
          bucket.transferOut = bucket.transferOut.plus(row.amount);
        } else {
          transferIn = transferIn.plus(row.amount);
          bucket.transferIn = bucket.transferIn.plus(row.amount);
        }
      }
    }

    for (const row of scopedRows) {
      // Unpaired/edited transfer rows fall back to external flow so the report
      // still reconciles with ledger totals.
      if (classified.has(row.id)) continue;
      const bucket = bucketFor(row);
      if (row.type === "INCOME") {
        externalIncome = externalIncome.plus(row.amount);
        bucket.externalIncome = bucket.externalIncome.plus(row.amount);
      } else {
        externalExpense = externalExpense.plus(row.amount);
        bucket.externalExpense = bucket.externalExpense.plus(row.amount);
      }
    }

    transfers.sort(
      (a, b) =>
        b.transfer.transactionDate.localeCompare(a.transfer.transactionDate) ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.transfer.id.localeCompare(b.transfer.id),
    );

    const saldos: FundFlowSaldoRow[] = [...saldoBuckets.values()]
      .sort(
        (a, b) =>
          a.saldoCode.localeCompare(b.saldoCode) || a.saldoName.localeCompare(b.saldoName),
      )
      .map((bucket) => ({
        saldoId: bucket.saldoId,
        saldoCode: bucket.saldoCode,
        saldoName: bucket.saldoName,
        externalIncome: bucket.externalIncome.toFixed(2),
        externalExpense: bucket.externalExpense.toFixed(2),
        transferIn: bucket.transferIn.toFixed(2),
        transferOut: bucket.transferOut.toFixed(2),
        netFlow: bucket.externalIncome
          .plus(bucket.transferIn)
          .minus(bucket.externalExpense)
          .minus(bucket.transferOut)
          .toFixed(2),
      }));

    const netFlow = externalIncome
      .plus(transferIn)
      .minus(externalExpense)
      .minus(transferOut);

    return {
      summary: {
        externalIncome: externalIncome.toFixed(2),
        externalExpense: externalExpense.toFixed(2),
        transferIn: transferIn.toFixed(2),
        transferOut: transferOut.toFixed(2),
        transferCount: transfers.length,
        transferTotal: transferTotal.toFixed(2),
        netFlow: netFlow.toFixed(2),
      },
      transfers: transfers.map((item) => item.transfer),
      saldos,
    };
  },

  async monthly(filters: ReportFilters): Promise<MonthlyReportPoint[]> {
    assertReportLookupFilters(filters);
    const groups = await prisma.transaction.groupBy({
      by: ["transactionDate", "type"],
      where: buildTransactionWhere(filters),
      _sum: { amount: true },
      _count: { _all: true },
    });

    const buckets = new Map<string, Bucket>();
    for (const group of groups) {
      const month = group.transactionDate.toISOString().slice(0, 7);
      const bucket = buckets.get(month) ?? newBucket();
      addToBucket(bucket, group.type === "INCOME" ? "INCOME" : "EXPENSE", {
        _sum: { amount: group._sum.amount },
        _count: { _all: group._count._all },
      });
      buckets.set(month, bucket);
    }

    // Explicit date bounds define the axis; data months are only a fallback.
    // This keeps zero-transaction months visible at both ends of the range.
    const dataMonths = [...buckets.keys()].sort();
    const start = filters.from?.slice(0, 7) ?? dataMonths[0];
    const end = filters.to?.slice(0, 7) ?? dataMonths.at(-1);
    const months = start && end
      ? monthRange(start, end)
      : start
        ? [start]
        : end
          ? [end]
          : [];

    return months.map((month) => ({
      month,
      ...totalsFrom(buckets.get(month) ?? newBucket()),
    }));
  },

  async byCatalog(filters: ReportFilters): Promise<CatalogReportRow[]> {
    assertReportLookupFilters(filters);
    const groups = await prisma.transaction.groupBy({
      by: ["catalogId", "type"],
      where: buildTransactionWhere(filters),
      _sum: { amount: true },
      _count: { _all: true },
    });
    if (groups.length === 0) return [];

    const catalogIds = groups
      .map((group) => group.catalogId)
      .filter((id): id is string => id !== null);
    const catalogs = catalogIds.length
      ? await prisma.catalog.findMany({
          where: { id: { in: [...new Set(catalogIds)] } },
          select: { id: true, name: true, type: true },
        })
      : [];
    const byId = new Map(catalogs.map((catalog) => [catalog.id, catalog]));

    return groups
      .flatMap((group) => {
        const totalAmount = (group._sum.amount ?? ZERO).toFixed(2);
        const transactionCount = group._count._all;
        // Catalog-less transactions still belong in the breakdown, split by flow type.
        if (!group.catalogId) {
          return [
            {
              catalogId: `tanpa-katalog-${group.type}`,
              name: "Tanpa katalog",
              type: group.type,
              totalAmount,
              transactionCount,
            },
          ];
        }
        const catalog = byId.get(group.catalogId);
        if (!catalog) return [];
        return [
          {
            catalogId: catalog.id,
            name: catalog.name,
            type: catalog.type,
            totalAmount,
            transactionCount,
          },
        ];
      })
      .sort(
        (a, b) =>
          new Prisma.Decimal(b.totalAmount).comparedTo(new Prisma.Decimal(a.totalAmount)) ||
          a.name.localeCompare(b.name) ||
          a.type.localeCompare(b.type) ||
          a.catalogId.localeCompare(b.catalogId),
      );
  },

  async byProject(filters: ReportFilters): Promise<ProjectReportRow[]> {
    assertReportLookupFilters(filters);
    const groups = await prisma.transaction.groupBy({
      by: ["projectId", "type"],
      where: buildTransactionWhere(filters),
      _sum: { amount: true },
      _count: { _all: true },
    });
    if (groups.length === 0) return [];

    const projects = await prisma.project.findMany({
      where: { id: { in: [...new Set(groups.map((group) => group.projectId))] } },
      select: { id: true, code: true, name: true },
      orderBy: [{ code: "asc" }],
    });
    const byId = new Map(projects.map((project) => [project.id, project]));
    const buckets = new Map<string, Bucket>();
    for (const group of groups) {
      const bucket = buckets.get(group.projectId) ?? newBucket();
      addToBucket(bucket, group.type, group);
      buckets.set(group.projectId, bucket);
    }

    return projects.flatMap((project) => {
      const bucket = buckets.get(project.id);
      if (!bucket) return [];
      return [
        {
          projectId: project.id,
          code: project.code,
          name: project.name,
          ...totalsFrom(bucket),
        },
      ];
    });
  },
};
