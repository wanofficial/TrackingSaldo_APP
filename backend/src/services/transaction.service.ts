import fs from "node:fs";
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
// Serializes ledger mutations so two requests cannot both pass the balance
// check before either write becomes visible.
const LEDGER_LOCK_KEY = 764123901;

type DbClient = Prisma.TransactionClient;

interface BalancePair {
  income: Prisma.Decimal;
  expense: Prisma.Decimal;
  balance: Prisma.Decimal;
}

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

function makePair(income = ZERO, expense = ZERO): BalancePair {
  return { income, expense, balance: income.minus(expense) };
}

function addGroup(
  pair: BalancePair,
  type: "INCOME" | "EXPENSE",
  amount: Prisma.Decimal | null,
) {
  const value = amount ?? ZERO;
  if (type === "INCOME") pair.income = pair.income.plus(value);
  else pair.expense = pair.expense.plus(value);
  pair.balance = pair.income.minus(pair.expense);
}

async function lockLedger(db: DbClient) {
  // pg_advisory_xact_lock returns PostgreSQL `void`; cast to text so Prisma's
  // raw query deserializer receives a supported scalar type.
  await db.$queryRaw`SELECT pg_advisory_xact_lock(${LEDGER_LOCK_KEY}::bigint)::text AS locked`;
}

async function projectBalances(
  db: DbClient,
  projectIds: string[],
): Promise<Map<string, BalancePair>> {
  const ids = [...new Set(projectIds)];
  const balances = new Map<string, BalancePair>(ids.map((id) => [id, makePair()]));
  if (ids.length === 0) return balances;

  const groups = await db.transaction.groupBy({
    by: ["projectId", "type"],
    where: { projectId: { in: ids } },
    _sum: { amount: true },
  });
  for (const group of groups) {
    const pair = balances.get(group.projectId);
    if (pair) addGroup(pair, group.type, group._sum.amount);
  }
  return balances;
}

function assertExpenseAllowed(
  before: Map<string, BalancePair>,
  after: Map<string, BalancePair>,
  projectIds: string[],
) {
  for (const projectId of new Set(projectIds)) {
    const previous = before.get(projectId) ?? makePair();
    const next = after.get(projectId) ?? makePair();

    // Only guard changes that add expense to the project. Editing metadata,
    // reducing an expense, deleting an expense, or moving it out is allowed.
    if (next.expense.lte(previous.expense)) continue;

    // Legacy data may already be negative. Let it stay at the same deficit,
    // but never allow a new expense to make it worse.
    const floor = previous.balance.isNegative() ? previous.balance : ZERO;
    if (next.balance.gte(floor)) continue;

    const addedExpense = next.expense.minus(previous.expense);
    const available = previous.balance;
    const message = available.lte(ZERO)
      ? available.isZero()
        ? "Pengeluaran tidak dapat dicatat karena saldo proyek masih Rp 0,00. Catat pemasukan terlebih dahulu."
        : `Pengeluaran tidak dapat dicatat karena saldo proyek minus Rp ${available.abs().toFixed(2)}. Catat pemasukan terlebih dahulu.`
      : `Pengeluaran melebihi saldo proyek. Saldo tersedia Rp ${available.toFixed(2)}, jumlah pengeluaran Rp ${addedExpense.toFixed(2)}.`;

    throw conflict(message, {
      projectId,
      available: available.toFixed(2),
      requested: addedExpense.toFixed(2),
      balance: next.balance.toFixed(2),
    });
  }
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
      // Re-check the project/catalog context and balance rule in the same
      // transaction as the write.
      const transaction = await prisma.$transaction(async (tx) => {
        await lockLedger(tx);
        await requireContext(input.projectId, input.catalogId ?? null, input.type, true, tx);
        const before =
          input.type === "EXPENSE"
            ? await projectBalances(tx, [input.projectId])
            : null;
        const created = await tx.transaction.create({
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
        if (before) {
          const after = await projectBalances(tx, [input.projectId]);
          assertExpenseAllowed(before, after, [input.projectId]);
        }
        return created;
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
        await lockLedger(tx);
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
        const affectedProjects = [existing.projectId, projectId];
        const before = await projectBalances(tx, affectedProjects);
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
        const after = await projectBalances(tx, affectedProjects);
        assertExpenseAllowed(before, after, affectedProjects);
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
