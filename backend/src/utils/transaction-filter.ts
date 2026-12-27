import { Prisma } from "@prisma/client";

export interface TransactionFilterValues {
  saldoId?: string;
  projectId?: string;
  catalogId?: string;
  type?: "INCOME" | "EXPENSE";
  from?: string;
  to?: string;
  search?: string;
}

/** Shared by transaction list queries and report aggregations. */
export function buildTransactionWhere(filters: TransactionFilterValues): Prisma.TransactionWhereInput {
  const where: Prisma.TransactionWhereInput = {};
  if (filters.saldoId) where.project = { saldoId: filters.saldoId };
  if (filters.projectId) where.projectId = filters.projectId;
  if (filters.catalogId) where.catalogId = filters.catalogId;
  if (filters.type) where.type = filters.type;
  if (filters.from || filters.to) {
    where.transactionDate = {
      ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00Z`) } : {}),
      ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
    };
  }
  if (filters.search) {
    where.OR = [
      { description: { contains: filters.search, mode: "insensitive" } },
      { catalog: { name: { contains: filters.search, mode: "insensitive" } } },
      { project: { name: { contains: filters.search, mode: "insensitive" } } },
    ];
  }
  return where;
}
