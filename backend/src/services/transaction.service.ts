import fs from "node:fs";
import path from "node:path";
import type { GetBlobResult } from "@vercel/blob";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { uploadDirectory } from "../middlewares/upload";
import { attachmentService, type AttachmentFile, type StoredAttachment } from "./attachment.service";
import { badRequest, conflict, notFound } from "../utils/errors";
import { buildTransactionWhere } from "../utils/transaction-filter";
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
const EXPORT_MAX_ROWS = 50_000;

type TransactionWithRelations = Prisma.TransactionGetPayload<{
  include: {
    project: { select: { name: true } };
    catalog: { select: { name: true } };
    attachments: true;
  };
}>;

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function serialize(transaction: TransactionWithRelations): TransactionWithNames {
  const attachments = transaction.attachments.map((attachment) => ({
    id: attachment.id,
    fileName: attachment.fileName,
    contentType: attachment.contentType,
    size: attachment.size,
    legacy: false,
  }));
  if (transaction.attachmentPath && attachments.length === 0) {
    attachments.push({
      id: "legacy",
      fileName: path.basename(transaction.attachmentPath),
      contentType: "application/octet-stream",
      size: 0,
      legacy: true,
    });
  }
  return {
    id: transaction.id,
    projectId: transaction.projectId,
    catalogId: transaction.catalogId,
    type: transaction.type,
    transactionDate: dateOnly(transaction.transactionDate),
    amount: transaction.amount.toFixed(2),
    description: transaction.description,
    attachmentPath: transaction.attachmentPath,
    hasAttachment: attachments.length > 0,
    attachments,
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString(),
    projectName: transaction.project.name,
    catalogName: transaction.catalog?.name ?? null,
  };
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

async function requireContext(
  projectId: string,
  catalogId: string | null,
  type: "INCOME" | "EXPENSE",
  mutable: boolean,
  db: Pick<typeof prisma, "project" | "catalog" | "transaction"> = prisma,
) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, status: true },
  });
  if (!project) throw badRequest("Proyek tidak ditemukan.");
  if (mutable && project.status === "ARCHIVED") {
    throw conflict("Proyek diarsipkan tidak dapat menerima atau mengubah transaksi.");
  }

  // A transaction is allowed without a catalog; project rules above still apply.
  if (catalogId) {
    const catalog = await db.catalog.findUnique({ where: { id: catalogId } });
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

  // Global business rule: an expense needs at least one income record somewhere.
  // Amount/balance is intentionally not enforced; deletion is also not blocked.
  if (mutable && type === "EXPENSE") {
    const incomeCount = await db.transaction.count({ where: { type: "INCOME" } });
    if (incomeCount === 0) {
      throw conflict("Pengeluaran belum dapat dicatat karena belum ada transaksi pemasukan.");
    }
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

async function removeStoredAttachments(attachments: StoredAttachment[]) {
  try {
    await attachmentService.remove(attachments.map((attachment) => attachment.url));
  } catch (error) {
    console.error("Failed to remove uploaded attachment blobs:", error);
  }
}

function attachmentCreateData(attachments: StoredAttachment[]) {
  return attachments.map((attachment) => ({
    url: attachment.url,
    fileName: attachment.fileName,
    contentType: attachment.contentType,
    size: attachment.size,
  }));
}

export const transactionService = {
  async listTransactions(filters: ListTransactionsQuery): Promise<ListTransactionsResult> {
    const where = buildTransactionWhere(filters);
    const [items, total, groups] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: [
          { [filters.sortBy]: filters.sortOrder },
          { id: "asc" },
        ] as Prisma.TransactionOrderByWithRelationInput[],
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
        include: {
          project: { select: { name: true } },
          catalog: { select: { name: true } },
          attachments: true,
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
        totalPages: Math.ceil(total / filters.limit),
        summary: totalsFrom(groups),
      },
    };
  },

  /** Unpaginated rows for Excel/PDF export, capped to protect memory. */
  async exportRows(filters: ListTransactionsQuery): Promise<TransactionWithNames[]> {
    const rows = await prisma.transaction.findMany({
      where: buildTransactionWhere(filters),
      orderBy: [
        { [filters.sortBy]: filters.sortOrder },
        { id: "asc" },
      ] as Prisma.TransactionOrderByWithRelationInput[],
      take: EXPORT_MAX_ROWS,
      include: {
        project: { select: { name: true } },
        catalog: { select: { name: true } },
        attachments: true,
      },
    });
    return rows.map(serialize);
  },

  async getTransaction(id: string): Promise<TransactionWithNames> {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      include: {
        project: { select: { name: true } },
        catalog: { select: { name: true } },
        attachments: true,
      },
    });
    if (!transaction) throw notFound("Transaksi tidak ditemukan.");
    return serialize(transaction);
  },

  async getAttachment(
    id: string,
    attachmentId?: string,
  ): Promise<
    | { filePath: string; fileName: string; legacy: true }
    | {
        stream: NonNullable<GetBlobResult["stream"]>;
        contentType: string;
        fileName: string;
        legacy: false;
      }
  > {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      select: {
        attachmentPath: true,
        attachments: attachmentId
          ? { where: { id: attachmentId }, take: 1 }
          : true,
      },
    });
    if (!transaction) throw notFound("Transaksi tidak ditemukan.");

    if (attachmentId) {
      const attachment = transaction.attachments[0];
      if (!attachment) throw notFound("Lampiran tidak ditemukan.");
      const result = await attachmentService.get(attachment.url);
      if (!result || result.statusCode !== 200 || !result.stream) {
        throw notFound("File lampiran tidak ditemukan.");
      }
      return {
        stream: result.stream,
        contentType: attachment.contentType,
        fileName: attachment.fileName,
        legacy: false,
      };
    }

    if (!transaction.attachmentPath) throw notFound("Lampiran tidak ditemukan.");
    const fileName = path.basename(transaction.attachmentPath);
    const filePath = path.join(uploadDirectory, fileName);
    if (path.dirname(path.resolve(filePath)) !== path.resolve(uploadDirectory)) {
      throw badRequest("Path lampiran tidak valid.");
    }
    if (!fs.existsSync(filePath)) throw notFound("File lampiran tidak ditemukan.");
    return { filePath, fileName, legacy: true };
  },

  async createTransaction(
    input: CreateTransactionInput,
    files: AttachmentFile[],
  ): Promise<TransactionWithNames> {
    let uploaded: StoredAttachment[] = [];
    try {
      uploaded = await attachmentService.upload(files);
      // Re-check the project/catalog context in the same transaction as the write.
      const transaction = await prisma.$transaction(async (tx) => {
        await requireContext(input.projectId, input.catalogId ?? null, input.type, true, tx);
        return tx.transaction.create({
          data: {
            projectId: input.projectId,
            catalogId: input.catalogId ?? null,
            type: input.type,
            transactionDate: new Date(`${input.transactionDate}T00:00:00Z`),
            amount: new Prisma.Decimal(input.amount),
            description: input.description,
            attachments: {
              create: attachmentCreateData(uploaded),
            },
          },
          include: {
            project: { select: { name: true } },
            catalog: { select: { name: true } },
            attachments: true,
          },
        });
      });
      return serialize(transaction);
    } catch (error) {
      await removeStoredAttachments(uploaded);
      throw error;
    }
  },

  async updateTransaction(
    id: string,
    input: UpdateTransactionInput,
    files: AttachmentFile[],
    clearAttachment: boolean,
  ): Promise<TransactionWithNames> {
    let uploaded: StoredAttachment[] = [];
    try {
      uploaded = await attachmentService.upload(files);
      const { transaction, previousPath, previousUrls } = await prisma.$transaction(async (tx) => {
        const existing = await tx.transaction.findUnique({
          where: { id },
          include: { attachments: true },
        });
        if (!existing) throw notFound("Transaksi tidak ditemukan.");

        const projectId = input.projectId ?? existing.projectId;
        // null explicitly clears the catalog; undefined keeps the existing one.
        const catalogId =
          input.catalogId !== undefined ? input.catalogId : existing.catalogId;
        const type = input.type ?? existing.type;
        await requireContext(projectId, catalogId, type, true, tx);
        const replaceAttachments = uploaded.length > 0 || clearAttachment;

        const updated = await tx.transaction.update({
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
            ...(replaceAttachments ? { attachmentPath: null } : {}),
            ...(replaceAttachments
              ? {
                  attachments: {
                    deleteMany: {},
                    create: attachmentCreateData(uploaded),
                  },
                }
              : {}),
          },
          include: {
            project: { select: { name: true } },
            catalog: { select: { name: true } },
            attachments: true,
          },
        });
        return {
          transaction: updated,
          previousPath: existing.attachmentPath,
          previousUrls: existing.attachments.map((attachment) => attachment.url),
        };
      });

      if (uploaded.length || clearAttachment) {
        await removeStoredAttachments(
          previousUrls.map((url) => ({
            url,
            fileName: "",
            contentType: "",
            size: 0,
          })),
        );
        await removeAttachmentFile(previousPath);
      }
      return serialize(transaction);
    } catch (error) {
      await removeStoredAttachments(uploaded);
      throw error;
    }
  },

  async deleteTransaction(id: string): Promise<{ id: string }> {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      include: {
        project: { select: { status: true } },
        attachments: true,
      },
    });
    if (!transaction) throw notFound("Transaksi tidak ditemukan.");
    if (transaction.project.status === "ARCHIVED") {
      throw conflict("Transaksi pada proyek arsip tidak dapat dihapus.");
    }

    await prisma.transaction.delete({ where: { id } });
    await removeStoredAttachments(
      transaction.attachments.map((attachment) => ({
        url: attachment.url,
        fileName: attachment.fileName,
        contentType: attachment.contentType,
        size: attachment.size,
      })),
    );
    await removeAttachmentFile(transaction.attachmentPath);
    return { id };
  },
};
