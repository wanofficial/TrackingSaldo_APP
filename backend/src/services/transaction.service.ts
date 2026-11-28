import fs from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { uploadDirectory } from "../middlewares/upload";
import { badRequest, conflict, notFound } from "../utils/errors";
import type {
  ListTransactionsResult,
  TransactionTotals,
  TransactionWithNames,
} from "../types/transaction.types";
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  UpdateTransactionInput,
} from "../validators/transaction.validator";

const ZERO = new Prisma.Decimal(0);

type TransactionWithRelations = Prisma.TransactionGetPayload<{
  include: {
    project: { select: { name: true } };
    catalog: { select: { name: true } };
  };
}>;

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function serialize(transaction: TransactionWithRelations): TransactionWithNames {
  return {
    id: transaction.id,
    projectId: transaction.projectId,
    catalogId: transaction.catalogId,
    type: transaction.type,
    transactionDate: dateOnly(transaction.transactionDate),
    amount: transaction.amount.toFixed(2),
    description: transaction.description,
    attachmentPath: transaction.attachmentPath,
    hasAttachment: Boolean(transaction.attachmentPath),
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString(),
    projectName: transaction.project.name,
    catalogName: transaction.catalog.name,
  };
}

function buildWhere(filters: ListTransactionsQuery): Prisma.TransactionWhereInput {
  const where: Prisma.TransactionWhereInput = {};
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
      { description: { contains: filters.search } },
      { catalog: { name: { contains: filters.search } } },
      { project: { name: { contains: filters.search } } },
    ];
  }
  return where;
}

function totalsFrom(groups: Array<{ type: "INCOME" | "EXPENSE"; _sum: { amount: Prisma.Decimal | null } }>): TransactionTotals {
  let income = ZERO;
  let expense = ZERO;
  for (const group of groups) {
    if (group.type === "INCOME") income = income.plus(group._sum.amount ?? ZERO);
    else expense = expense.plus(group._sum.amount ?? ZERO);
  }
  return {
    totalIncome: income.toFixed(2),
    totalExpense: expense.toFixed(2),
    balance: income.minus(expense).toFixed(2),
  };
}

async function requireContext(projectId: string, catalogId: string, type: "INCOME" | "EXPENSE", mutable: boolean) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, status: true },
  });
  if (!project) throw badRequest("Proyek tidak ditemukan.");
  if (mutable && project.status === "ARCHIVED") {
    throw conflict("Proyek diarsipkan tidak dapat menerima atau mengubah transaksi.");
  }

  const catalog = await prisma.catalog.findUnique({ where: { id: catalogId } });
  if (!catalog || catalog.projectId !== projectId) {
    throw badRequest("Katalog tidak sesuai dengan proyek yang dipilih.");
  }
  if (catalog.type !== type) {
    throw badRequest("Jenis transaksi tidak sesuai dengan jenis katalog.");
  }
  if (mutable && catalog.status !== "ACTIVE") {
    throw conflict("Katalog nonaktif tidak dapat digunakan untuk transaksi.");
  }
}

async function removeAttachmentFile(storedPath: string | null) {
  if (!storedPath) return;
  const filePath = path.join(uploadDirectory, path.basename(storedPath));
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // A missing file must never block a database operation.
  }
}

export const transactionService = {
  async listTransactions(filters: ListTransactionsQuery): Promise<ListTransactionsResult> {
    const where = buildWhere(filters);
    const [items, total, groups] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { [filters.sortBy]: filters.sortOrder } as Prisma.TransactionOrderByWithRelationInput,
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
        include: {
          project: { select: { name: true } },
          catalog: { select: { name: true } },
        },
      }),
      prisma.transaction.count({ where }),
      prisma.transaction.groupBy({
        by: ["type"],
        where,
        _sum: { amount: true },
      }),
    ]);

    return {
      items: items.map(serialize),
      meta: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        summary: totalsFrom(groups),
      },
    };
  },

  async getTransaction(id: string): Promise<TransactionWithNames> {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      include: {
        project: { select: { name: true } },
        catalog: { select: { name: true } },
      },
    });
    if (!transaction) throw notFound("Transaksi tidak ditemukan.");
    return serialize(transaction);
  },

  async getAttachment(id: string): Promise<{ filePath: string; fileName: string }> {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      select: { attachmentPath: true },
    });
    if (!transaction?.attachmentPath) throw notFound("Lampiran tidak ditemukan.");
    const fileName = path.basename(transaction.attachmentPath);
    const filePath = path.join(uploadDirectory, fileName);
    if (path.dirname(path.resolve(filePath)) !== path.resolve(uploadDirectory)) {
      throw badRequest("Path lampiran tidak valid.");
    }
    if (!fs.existsSync(filePath)) throw notFound("File lampiran tidak ditemukan.");
    return { filePath, fileName };
  },

  async createTransaction(
    input: CreateTransactionInput,
    attachmentPath: string | null,
  ): Promise<TransactionWithNames> {
    await requireContext(input.projectId, input.catalogId, input.type, true);
    const transaction = await prisma.transaction.create({
      data: {
        projectId: input.projectId,
        catalogId: input.catalogId,
        type: input.type,
        transactionDate: new Date(`${input.transactionDate}T00:00:00Z`),
        amount: new Prisma.Decimal(input.amount),
        description: input.description,
        attachmentPath,
      },
      include: {
        project: { select: { name: true } },
        catalog: { select: { name: true } },
      },
    });
    return serialize(transaction);
  },

  async updateTransaction(
    id: string,
    input: UpdateTransactionInput,
    attachmentPath: string | null | undefined,
  ): Promise<TransactionWithNames> {
    const existing = await prisma.transaction.findUnique({ where: { id } });
    if (!existing) throw notFound("Transaksi tidak ditemukan.");

    const projectId = input.projectId ?? existing.projectId;
    const catalogId = input.catalogId ?? existing.catalogId;
    const type = input.type ?? existing.type;
    await requireContext(projectId, catalogId, type, true);

    const transaction = await prisma.transaction.update({
      where: { id },
      data: {
        ...(input.projectId !== undefined ? { projectId } : {}),
        ...(input.catalogId !== undefined ? { catalogId } : {}),
        ...(input.type !== undefined ? { type } : {}),
        ...(input.transactionDate !== undefined
          ? { transactionDate: new Date(`${input.transactionDate}T00:00:00Z`) }
          : {}),
        ...(input.amount !== undefined ? { amount: new Prisma.Decimal(input.amount) } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(attachmentPath !== undefined ? { attachmentPath } : {}),
      },
      include: {
        project: { select: { name: true } },
        catalog: { select: { name: true } },
      },
    });

    if (attachmentPath && existing.attachmentPath) {
      await removeAttachmentFile(existing.attachmentPath);
    }
    return serialize(transaction);
  },

  async deleteTransaction(id: string): Promise<{ id: string }> {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      include: { project: { select: { status: true } } },
    });
    if (!transaction) throw notFound("Transaksi tidak ditemukan.");
    if (transaction.project.status === "ARCHIVED") {
      throw conflict("Transaksi pada proyek arsip tidak dapat dihapus.");
    }

    await prisma.transaction.delete({ where: { id } });
    await removeAttachmentFile(transaction.attachmentPath);
    return { id };
  },
};
