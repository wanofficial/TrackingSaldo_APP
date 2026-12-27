import fs from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { uploadDirectory } from "../config/storage";
import {
  attachmentService,
  type AttachmentFile,
  type AttachmentStream,
  type StoredAttachment,
} from "./attachment.service";
import { badRequest, conflict, notFound } from "../utils/errors";
import { lockLedger, signedAmount } from "../utils/ledger";
import { buildTransactionWhere } from "../utils/transaction-filter";
import type {
  ListTransactionsResult,
  TransactionTotals,
  TransactionWithNames,
  TransferTransactionsResult,
} from "../types/transaction.types";
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  TransferTransactionInput,
  UpdateTransactionInput,
} from "../validators/transaction.validator";

const ZERO = new Prisma.Decimal(0);
const EXPORT_MAX_ROWS = 50_000;

type DbClient = Prisma.TransactionClient;

const TRANSACTION_INCLUDE = {
  project: {
    select: {
      name: true,
      saldo: { select: { id: true, code: true, name: true } },
    },
  },
  catalog: { select: { name: true } },
  attachments: true,
} as const satisfies Prisma.TransactionInclude;

type TransactionWithRelations = Prisma.TransactionGetPayload<{
  include: typeof TRANSACTION_INCLUDE;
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
    saldoId: transaction.project.saldo.id,
    saldoCode: transaction.project.saldo.code,
    saldoName: transaction.project.saldo.name,
    catalogId: transaction.catalogId,
    transferGroupId: transaction.transferGroupId,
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

/**
 * Applies a signed amount to the stored fund balance. The caller must already
 * hold the ledger lock. A negative delta is rejected when it would push the
 * fund below zero (legacy negative funds may stay at the same deficit).
 */
async function applySaldoDelta(
  db: DbClient,
  saldoId: string,
  delta: Prisma.Decimal,
  guard = true,
): Promise<void> {
  if (guard && delta.isNegative()) {
    const saldo = await db.saldo.findUnique({ where: { id: saldoId } });
    if (!saldo) throw conflict("Saldo proyek tidak ditemukan.");

    const next = saldo.balance.plus(delta);
    const floor = saldo.balance.isNegative() ? saldo.balance : ZERO;
    if (next.lt(floor)) {
      const available = saldo.balance;
      const needed = delta.abs();
      const message = available.lte(ZERO)
        ? available.isZero()
          ? "Transaksi tidak dapat dicatat karena dana saldo masih Rp 0,00. Tambahkan dana saldo atau catat pemasukan terlebih dahulu."
          : `Transaksi tidak dapat dicatat karena dana saldo minus Rp ${available.abs().toFixed(2)}. Tambahkan dana saldo atau catat pemasukan terlebih dahulu.`
        : `Transaksi melebihi dana saldo. Dana tersedia Rp ${available.toFixed(2)}, jumlah yang dibutuhkan Rp ${needed.toFixed(2)}.`;

      throw conflict(message, {
        saldoId,
        available: available.toFixed(2),
        requested: needed.toFixed(2),
        balance: next.toFixed(2),
      });
    }
  }
  await db.saldo.update({ where: { id: saldoId }, data: { balance: { increment: delta } } });
}

async function requireContext(
  projectId: string,
  catalogId: string | null,
  type: "INCOME" | "EXPENSE",
  mutable: boolean,
  db: Pick<typeof prisma, "project" | "catalog" | "transaction" | "saldo"> = prisma,
) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true, saldoId: true, status: true },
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
  return project;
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
        include: TRANSACTION_INCLUDE,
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
      include: TRANSACTION_INCLUDE,
    });
    return rows.map(serialize);
  },

  async getTransaction(id: string): Promise<TransactionWithNames> {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      include: TRANSACTION_INCLUDE,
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
        stream: AttachmentStream["stream"];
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
      if (!result) {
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
      // Re-check the project/catalog context and fund balance in the same
      // transaction as the write.
      const transaction = await prisma.$transaction(async (tx) => {
        await lockLedger(tx);
        const project = await requireContext(
          input.projectId,
          input.catalogId ?? null,
          input.type,
          true,
          tx,
        );
        await applySaldoDelta(
          tx,
          project.saldoId,
          signedAmount(input.type, new Prisma.Decimal(input.amount)),
        );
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
          include: TRANSACTION_INCLUDE,
        });
      });
      return serialize(transaction);
    } catch (error) {
      await removeStoredAttachments(uploaded);
      throw error;
    }
  },

  async createTransfer(input: TransferTransactionInput): Promise<TransferTransactionsResult> {
    const amount = new Prisma.Decimal(input.amount);
    const transactionDate = new Date(`${input.transactionDate}T00:00:00Z`);
    const note = input.description.trim();
    const transferGroupId = randomUUID();

    const result = await prisma.$transaction(async (tx) => {
      await lockLedger(tx);
      const fromProject = await requireContext(input.fromProjectId, null, "EXPENSE", true, tx);
      const toProject = await requireContext(input.toProjectId, null, "INCOME", true, tx);

      const suffix = note ? ` — ${note}` : "";
      // Moving funds out of the source and into the destination is written as
      // two ledger rows so each project/saldo keeps its own income/expense view.
      // A move within one saldo nets to zero and must not be rejected by the
      // temporary dip of its first leg; only cross-saldo moves change a fund.
      if (fromProject.saldoId !== toProject.saldoId) {
        await applySaldoDelta(tx, fromProject.saldoId, signedAmount("EXPENSE", amount));
        await applySaldoDelta(tx, toProject.saldoId, signedAmount("INCOME", amount));
      }

      const expense = await tx.transaction.create({
        data: {
          projectId: input.fromProjectId,
          catalogId: null,
          transferGroupId,
          type: "EXPENSE",
          transactionDate,
          amount,
          description: `Transfer ke ${toProject.name}${suffix}`,
        },
        include: TRANSACTION_INCLUDE,
      });
      const income = await tx.transaction.create({
        data: {
          projectId: input.toProjectId,
          catalogId: null,
          transferGroupId,
          type: "INCOME",
          transactionDate,
          amount,
          description: `Transfer dari ${fromProject.name}${suffix}`,
        },
        include: TRANSACTION_INCLUDE,
      });
      return { expense, income };
    });

    return { expense: serialize(result.expense), income: serialize(result.income) };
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
        await lockLedger(tx);
        const existing = await tx.transaction.findUnique({
          where: { id },
          include: { attachments: true, project: { select: { saldoId: true } } },
        });
        if (!existing) throw notFound("Transaksi tidak ditemukan.");

        const projectId = input.projectId ?? existing.projectId;
        // null explicitly clears the catalog; undefined keeps the existing one.
        const catalogId =
          input.catalogId !== undefined ? input.catalogId : existing.catalogId;
        const type = input.type ?? existing.type;
        const amount =
          input.amount !== undefined ? new Prisma.Decimal(input.amount) : existing.amount;
        const project = await requireContext(projectId, catalogId, type, true, tx);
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
          include: TRANSACTION_INCLUDE,
        });
        // Move the fund effect from the old values to the new ones. When the
        // fund changes, reverse the old effect and charge the new fund.
        const previousSigned = signedAmount(existing.type, existing.amount);
        const nextSigned = signedAmount(type, amount);
        if (existing.project.saldoId === project.saldoId) {
          await applySaldoDelta(tx, project.saldoId, nextSigned.minus(previousSigned));
        } else {
          await applySaldoDelta(tx, existing.project.saldoId, previousSigned.negated(), false);
          await applySaldoDelta(tx, project.saldoId, nextSigned);
        }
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
    // Read and validate inside the ledger lock so a concurrent edit cannot
    // leave the stored balance reversed by the previous amount/type.
    const transaction = await prisma.$transaction(async (tx) => {
      await lockLedger(tx);
      const existing = await tx.transaction.findUnique({
        where: { id },
        include: {
          project: { select: { status: true, saldoId: true } },
          attachments: true,
        },
      });
      if (!existing) throw notFound("Transaksi tidak ditemukan.");
      if (existing.project.status === "ARCHIVED") {
        throw conflict("Transaksi pada proyek arsip tidak dapat dihapus.");
      }
      // Deleting is never blocked by the fund rule; just reverse the stored effect.
      await applySaldoDelta(
        tx,
        existing.project.saldoId,
        signedAmount(existing.type, existing.amount).negated(),
        false,
      );
      await tx.transaction.delete({ where: { id } });
      return existing;
    });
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
