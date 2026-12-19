import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { buildTransactionWhere } from "../utils/transaction-filter";
import type {
  CatalogReportRow,
  MonthlyReportPoint,
  ProjectReportRow,
  ReportTotals,
} from "../types/report.types";
import type { ReportFilters } from "../validators/report.validator";

const ZERO = new Prisma.Decimal(0);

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

export const reportService = {
  async summary(filters: ReportFilters): Promise<ReportTotals> {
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

  async monthly(filters: ReportFilters): Promise<MonthlyReportPoint[]> {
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
    const groups = await prisma.transaction.groupBy({
      by: ["catalogId", "projectId", "type"],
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
    const projects = await prisma.project.findMany({
      where: { id: { in: [...new Set(groups.map((group) => group.projectId))] } },
      select: { id: true, code: true, name: true },
    });
    const byId = new Map(catalogs.map((catalog) => [catalog.id, catalog]));
    const projectById = new Map(projects.map((project) => [project.id, project]));

    return groups
      .flatMap((group) => {
        const totalAmount = (group._sum.amount ?? ZERO).toFixed(2);
        const transactionCount = group._count._all;
        const project = projectById.get(group.projectId);
        if (!project) return [];
        // Catalog-less transactions still belong in the breakdown, split by flow type.
        if (!group.catalogId) {
          return [
            {
              catalogId: `tanpa-katalog-${group.projectId}-${group.type}`,
              name: "Tanpa katalog",
              type: group.type,
              projectId: project.id,
              projectCode: project.code,
              projectName: project.name,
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
            projectId: project.id,
            projectCode: project.code,
            projectName: project.name,
            totalAmount,
            transactionCount,
          },
        ];
      })
      .sort((a, b) => new Prisma.Decimal(b.totalAmount).comparedTo(new Prisma.Decimal(a.totalAmount)));
  },

  async byProject(filters: ReportFilters): Promise<ProjectReportRow[]> {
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
