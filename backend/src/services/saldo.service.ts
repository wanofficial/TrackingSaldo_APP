import { Prisma, type Saldo } from "@prisma/client";
import { prisma } from "../config/prisma";
import { conflict, notFound } from "../utils/errors";
import { lockLedger } from "../utils/ledger";
import type {
  ListSaldosResult,
  SaldoDetail,
  SaldoProjectItem,
  SaldoRecord,
  SaldoWithSummary,
} from "../types/saldo.types";
import type {
  AdjustSaldoFundsInput,
  CreateSaldoInput,
  ListSaldosQuery,
  UpdateSaldoInput,
} from "../validators/saldo.validator";

const ZERO = new Prisma.Decimal(0);
const DEFAULT_SALDO_CODE = "SALDO-UTAMA";

interface SummaryAccumulator {
  projectCount: number;
  activeProjectCount: number;
  transactionCount: number;
  income: Prisma.Decimal;
  expense: Prisma.Decimal;
}

type DbClient = Pick<typeof prisma, "saldo">;

function emptySummary(): SummaryAccumulator {
  return {
    projectCount: 0,
    activeProjectCount: 0,
    transactionCount: 0,
    income: ZERO,
    expense: ZERO,
  };
}

function serialize(saldo: Saldo): SaldoRecord {
  return {
    id: saldo.id,
    code: saldo.code,
    name: saldo.name,
    description: saldo.description,
    balance: saldo.balance.toFixed(2),
    createdAt: saldo.createdAt.toISOString(),
    updatedAt: saldo.updatedAt.toISOString(),
  };
}

async function summariesFor(saldoIds: string[]): Promise<Map<string, SummaryAccumulator>> {
  const result = new Map<string, SummaryAccumulator>(
    saldoIds.map((id) => [id, emptySummary()]),
  );
  if (saldoIds.length === 0) return result;

  const projects = await prisma.project.findMany({
    where: { saldoId: { in: saldoIds } },
    select: { id: true, saldoId: true, status: true },
  });
  const saldoByProject = new Map(projects.map((project) => [project.id, project.saldoId]));
  for (const project of projects) {
    const entry = result.get(project.saldoId);
    if (!entry) continue;
    entry.projectCount += 1;
    if (project.status !== "ARCHIVED") entry.activeProjectCount += 1;
  }

  if (projects.length === 0) return result;
  const groups = await prisma.transaction.groupBy({
    by: ["projectId", "type"],
    where: { projectId: { in: projects.map((project) => project.id) } },
    _sum: { amount: true },
    _count: { _all: true },
  });
  for (const group of groups) {
    const saldoId = saldoByProject.get(group.projectId);
    const entry = saldoId ? result.get(saldoId) : undefined;
    if (!entry) continue;
    const amount = group._sum.amount ?? ZERO;
    if (group.type === "INCOME") entry.income = entry.income.plus(amount);
    else entry.expense = entry.expense.plus(amount);
    entry.transactionCount += group._count._all;
  }
  return result;
}

function withSummary(
  saldo: Saldo,
  summaries: Map<string, SummaryAccumulator>,
): SaldoWithSummary {
  const summary = summaries.get(saldo.id) ?? emptySummary();
  return {
    ...serialize(saldo),
    summary: {
      projectCount: summary.projectCount,
      activeProjectCount: summary.activeProjectCount,
      transactionCount: summary.transactionCount,
      totalIncome: summary.income.toFixed(2),
      totalExpense: summary.expense.toFixed(2),
    },
  };
}

async function requireSaldo(id: string): Promise<Saldo> {
  const saldo = await prisma.saldo.findUnique({ where: { id } });
  if (!saldo) throw notFound("Saldo tidak ditemukan.");
  return saldo;
}

async function ensureCodeAvailable(code: string, exceptId?: string) {
  const existing = await prisma.saldo.findFirst({
    where: {
      code: { equals: code, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (existing) throw conflict("Kode saldo sudah digunakan.");
}

/**
 * Projects always belong to a fund. When a client does not pick one (legacy
 * callers, tests), use the oldest fund or bootstrap a default one.
 */
export async function resolveDefaultSaldoId(db: DbClient = prisma): Promise<string> {
  const existing = await db.saldo.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (existing) return existing.id;

  try {
    const created = await db.saldo.create({
      data: {
        code: DEFAULT_SALDO_CODE,
        name: "Saldo Utama",
        description: "Saldo utama yang dibuat otomatis.",
      },
      select: { id: true },
    });
    return created.id;
  } catch (error) {
    // Another request created the default fund between the read and the write.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const fallback = await db.saldo.findFirst({
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (fallback) return fallback.id;
    }
    throw error;
  }
}

export const saldoService = {
  async listSaldos(filters: ListSaldosQuery): Promise<ListSaldosResult> {
    const where: Prisma.SaldoWhereInput = {};
    if (filters.search) {
      where.OR = [
        { code: { contains: filters.search, mode: "insensitive" } },
        { name: { contains: filters.search, mode: "insensitive" } },
        { description: { contains: filters.search, mode: "insensitive" } },
      ];
    }

    const orderBy = [
      { [filters.sortBy]: filters.sortOrder },
      { id: "asc" },
    ] as Prisma.SaldoOrderByWithRelationInput[];
    const [saldos, total] = await prisma.$transaction([
      prisma.saldo.findMany({
        where,
        orderBy,
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
      prisma.saldo.count({ where }),
    ]);

    const summaries = await summariesFor(saldos.map((saldo) => saldo.id));
    return {
      items: saldos.map((saldo) => withSummary(saldo, summaries)),
      meta: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  },

  async getSaldo(id: string): Promise<SaldoDetail> {
    const saldo = await requireSaldo(id);
    const [summaries, projects] = await Promise.all([
      summariesFor([id]),
      prisma.project.findMany({
        where: { saldoId: id },
        orderBy: [{ status: "asc" }, { createdAt: "asc" }],
        select: { id: true, code: true, name: true, status: true },
      }),
    ]);

    const projectIds = projects.map((project) => project.id);
    const balances = new Map<
      string,
      { income: Prisma.Decimal; expense: Prisma.Decimal; count: number }
    >(
      projectIds.map((projectId) => [
        projectId,
        { income: ZERO, expense: ZERO, count: 0 },
      ]),
    );
    if (projectIds.length > 0) {
      const groups = await prisma.transaction.groupBy({
        by: ["projectId", "type"],
        where: { projectId: { in: projectIds } },
        _sum: { amount: true },
        _count: { _all: true },
      });
      for (const group of groups) {
        const entry = balances.get(group.projectId);
        if (!entry) continue;
        const amount = group._sum.amount ?? ZERO;
        if (group.type === "INCOME") entry.income = entry.income.plus(amount);
        else entry.expense = entry.expense.plus(amount);
        entry.count += group._count._all;
      }
    }

    const projectItems: SaldoProjectItem[] = projects.map((project) => {
      const entry = balances.get(project.id) ?? { income: ZERO, expense: ZERO, count: 0 };
      return {
        id: project.id,
        code: project.code,
        name: project.name,
        status: project.status,
        balance: entry.income.minus(entry.expense).toFixed(2),
        transactionCount: entry.count,
      };
    });

    return { ...withSummary(saldo, summaries), projects: projectItems };
  },

  async createSaldo(input: CreateSaldoInput): Promise<SaldoWithSummary> {
    await ensureCodeAvailable(input.code);
    const saldo = await prisma.saldo.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        balance: input.balance ? new Prisma.Decimal(input.balance) : ZERO,
      },
    });
    return withSummary(saldo, new Map());
  },

  async updateSaldo(id: string, input: UpdateSaldoInput): Promise<SaldoWithSummary> {
    await requireSaldo(id);
    if (input.code) await ensureCodeAvailable(input.code, id);

    const saldo = await prisma.saldo.update({
      where: { id },
      data: {
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description ?? null }
          : {}),
      },
    });
    const summaries = await summariesFor([id]);
    return withSummary(saldo, summaries);
  },

  async adjustFunds(id: string, input: AdjustSaldoFundsInput): Promise<SaldoWithSummary> {
    const saldo = await prisma.$transaction(async (tx) => {
      await lockLedger(tx);
      const existing = await tx.saldo.findUnique({ where: { id } });
      if (!existing) throw notFound("Saldo tidak ditemukan.");

      const amount = new Prisma.Decimal(input.amount);
      const delta = input.direction === "OUT" ? amount.negated() : amount;
      const next = existing.balance.plus(delta);
      if (next.isNegative()) {
        throw conflict(
          `Dana saldo tidak mencukupi. Saldo tersedia Rp ${existing.balance.toFixed(2)}, jumlah penarikan Rp ${amount.toFixed(2)}.`,
          { available: existing.balance.toFixed(2), requested: amount.toFixed(2) },
        );
      }
      return tx.saldo.update({ where: { id }, data: { balance: { increment: delta } } });
    });
    const summaries = await summariesFor([id]);
    return withSummary(saldo, summaries);
  },

  async deleteSaldo(id: string): Promise<{ id: string }> {
    const saldo = await prisma.saldo.findUnique({
      where: { id },
      include: { _count: { select: { projects: true } } },
    });
    if (!saldo) throw notFound("Saldo tidak ditemukan.");
    if (saldo._count.projects > 0) {
      throw conflict(
        "Saldo masih memiliki proyek dan tidak dapat dihapus. Pindahkan atau hapus proyeknya terlebih dahulu.",
      );
    }
    await prisma.saldo.delete({ where: { id } });
    return { id };
  },
};
