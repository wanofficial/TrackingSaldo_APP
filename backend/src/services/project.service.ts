import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { badRequest, conflict, notFound } from "../utils/errors";
import { lockLedger } from "../utils/ledger";
import { resolveDefaultSaldoId } from "./saldo.service";
import type {
  ListProjectsResult,
  ProjectDetail,
  ProjectRecord,
  ProjectWithSummary,
  RecentTransaction,
} from "../types/project.types";
import type {
  CreateProjectInput,
  ListProjectsQuery,
  UpdateProjectInput,
} from "../validators/project.validator";

const ZERO = new Prisma.Decimal(0);

const SALDO_INCLUDE = {
  saldo: { select: { code: true, name: true, balance: true } },
} as const;

type ProjectWithSaldo = Prisma.ProjectGetPayload<{ include: typeof SALDO_INCLUDE }>;

interface Aggregates {
  income: Prisma.Decimal;
  expense: Prisma.Decimal;
  count: number;
}

function dateOnly(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function asDate(value?: string | null): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return new Date(`${value}T00:00:00Z`);
}

function serialize(project: ProjectWithSaldo): ProjectRecord {
  return {
    id: project.id,
    saldoId: project.saldoId,
    saldoCode: project.saldo.code,
    saldoName: project.saldo.name,
    saldoBalance: project.saldo.balance.toFixed(2),
    code: project.code,
    name: project.name,
    description: project.description,
    startDate: dateOnly(project.startDate),
    endDate: dateOnly(project.endDate),
    status: project.status,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

async function aggregateFor(projectIds: string[]): Promise<Map<string, Aggregates>> {
  const result = new Map<string, Aggregates>();
  for (const id of projectIds) {
    result.set(id, { income: ZERO, expense: ZERO, count: 0 });
  }
  if (projectIds.length === 0) return result;

  const groups = await prisma.transaction.groupBy({
    by: ["projectId", "type"],
    where: { projectId: { in: projectIds } },
    _sum: { amount: true },
    _count: { _all: true },
  });

  for (const group of groups) {
    const entry = result.get(group.projectId) ?? { income: ZERO, expense: ZERO, count: 0 };
    const amount = group._sum.amount ?? ZERO;
    if (group.type === "INCOME") entry.income = entry.income.plus(amount);
    else entry.expense = entry.expense.plus(amount);
    entry.count += group._count._all;
    result.set(group.projectId, entry);
  }
  return result;
}

async function catalogCounts(projectIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (projectIds.length === 0) return result;

  const groups = await prisma.catalog.groupBy({
    by: ["projectId"],
    where: { projectId: { in: projectIds } },
    _count: { _all: true },
  });
  for (const group of groups) result.set(group.projectId, group._count._all);
  return result;
}

function withSummary(
  project: ProjectWithSaldo,
  aggregates: Map<string, Aggregates>,
  catalogs: Map<string, number>,
): ProjectWithSummary {
  const totals = aggregates.get(project.id) ?? { income: ZERO, expense: ZERO, count: 0 };
  return {
    ...serialize(project),
    summary: {
      totalIncome: totals.income.toFixed(2),
      totalExpense: totals.expense.toFixed(2),
      balance: totals.income.minus(totals.expense).toFixed(2),
      transactionCount: totals.count,
      catalogCount: catalogs.get(project.id) ?? 0,
    },
  };
}

async function ensureCodeIsAvailable(code: string, exceptId?: string) {
  const existing = await prisma.project.findFirst({
    where: {
      code: { equals: code, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (existing) throw conflict("Kode proyek sudah digunakan.");
}

async function requireSaldoId(saldoId: string): Promise<string> {
  const saldo = await prisma.saldo.findUnique({ where: { id: saldoId }, select: { id: true } });
  if (!saldo) throw badRequest("Saldo tidak ditemukan.");
  return saldo.id;
}

export const projectService = {
  async listProjects(filters: ListProjectsQuery): Promise<ListProjectsResult> {
    const where: Prisma.ProjectWhereInput = {};
    if (filters.search) {
      where.OR = [
        { code: { contains: filters.search, mode: "insensitive" } },
        { name: { contains: filters.search, mode: "insensitive" } },
        { description: { contains: filters.search, mode: "insensitive" } },
      ];
    }
    if (filters.status) where.status = filters.status;
    if (filters.saldoId) where.saldoId = filters.saldoId;

    // A unique tiebreaker keeps LIMIT/OFFSET pages stable when sort values repeat.
    const orderBy = [
      { [filters.sortBy]: filters.sortOrder },
      { id: "asc" },
    ] as Prisma.ProjectOrderByWithRelationInput[];
    const [projects, total] = await prisma.$transaction([
      prisma.project.findMany({
        where,
        orderBy,
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
        include: SALDO_INCLUDE,
      }),
      prisma.project.count({ where }),
    ]);

    const ids = projects.map((project) => project.id);
    const [aggregates, catalogs] = await Promise.all([
      aggregateFor(ids),
      catalogCounts(ids),
    ]);

    return {
      items: projects.map((project) => withSummary(project, aggregates, catalogs)),
      meta: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  },

  async getProject(id: string): Promise<ProjectDetail> {
    const project = await prisma.project.findUnique({ where: { id }, include: SALDO_INCLUDE });
    if (!project) throw notFound("Proyek tidak ditemukan.");

    const [aggregates, catalogs, recent] = await Promise.all([
      aggregateFor([id]),
      catalogCounts([id]),
      prisma.transaction.findMany({
        where: { projectId: id },
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
        take: 5,
        select: {
          id: true,
          description: true,
          type: true,
          amount: true,
          transactionDate: true,
          createdAt: true,
          catalog: { select: { name: true } },
        },
      }),
    ]);

    const recentTransactions: RecentTransaction[] = recent.map((item) => ({
      id: item.id,
      description: item.description,
      type: item.type,
      amount: item.amount.toFixed(2),
      transactionDate: dateOnly(item.transactionDate)!,
      createdAt: item.createdAt.toISOString(),
      catalogName: item.catalog?.name ?? null,
    }));

    return { ...withSummary(project, aggregates, catalogs), recentTransactions };
  },

  async createProject(input: CreateProjectInput): Promise<ProjectWithSummary> {
    await ensureCodeIsAvailable(input.code);
    const saldoId = input.saldoId
      ? await requireSaldoId(input.saldoId)
      : await resolveDefaultSaldoId();
    const project = await prisma.project.create({
      data: {
        saldoId,
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        startDate: asDate(input.startDate),
        endDate: asDate(input.endDate),
        status: input.status ?? "ACTIVE",
      },
      include: SALDO_INCLUDE,
    });
    return withSummary(project, new Map(), new Map());
  },

  async updateProject(id: string, input: UpdateProjectInput): Promise<ProjectWithSummary> {
    const existing = await prisma.project.findUnique({ where: { id } });
    if (!existing) throw notFound("Proyek tidak ditemukan.");

    // Archived projects are read-only; the only allowed PUT is reactivation.
    const changingFields = Object.keys(input);
    const isReactivation = changingFields.length === 1 && input.status === "ACTIVE";
    if (existing.status === "ARCHIVED" && !isReactivation) {
      throw conflict("Proyek diarsipkan bersifat read-only. Aktifkan kembali proyek untuk mengubahnya.");
    }

    // The request body is partial, so validate the range after merging with
    // the persisted values. Otherwise PUT { startDate } can persist start > end.
    const start = input.startDate !== undefined ? input.startDate : dateOnly(existing.startDate);
    const end = input.endDate !== undefined ? input.endDate : dateOnly(existing.endDate);
    if (start && end && end < start) {
      throw badRequest("Tanggal akhir tidak boleh sebelum tanggal mulai.");
    }

    if (input.code) await ensureCodeIsAvailable(input.code, id);

    const movingSaldo = input.saldoId !== undefined && input.saldoId !== existing.saldoId;
    const updateData: Prisma.ProjectUncheckedUpdateInput = {
      ...(input.saldoId !== undefined ? { saldoId: input.saldoId } : {}),
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: input.description ?? null }
        : {}),
      ...(input.startDate !== undefined ? { startDate: asDate(input.startDate) } : {}),
      ...(input.endDate !== undefined ? { endDate: asDate(input.endDate) } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    };

    let project: ProjectWithSaldo;
    if (movingSaldo) {
      // Moving a project to another fund would leave its ledger effect behind on
      // the old fund, so the move is only allowed while the project is empty.
      // Hold the ledger lock while checking and moving so a concurrent
      // transaction cannot attach to the old fund after the check.
      project = await prisma.$transaction(async (tx) => {
        await lockLedger(tx);
        const current = await tx.project.findUnique({
          where: { id },
          include: { _count: { select: { transactions: true } } },
        });
        if (!current) throw notFound("Proyek tidak ditemukan.");
        if (current.status === "ARCHIVED" && !isReactivation) {
          throw conflict(
            "Proyek diarsipkan bersifat read-only. Aktifkan kembali proyek untuk mengubahnya.",
          );
        }
        const targetSaldo = await tx.saldo.findUnique({
          where: { id: input.saldoId! },
          select: { id: true },
        });
        if (!targetSaldo) throw badRequest("Saldo tidak ditemukan.");
        if (current._count.transactions > 0) {
          throw conflict(
            "Saldo proyek tidak dapat dipindahkan karena proyek sudah memiliki riwayat transaksi.",
          );
        }
        return tx.project.update({
          where: { id },
          data: updateData,
          include: SALDO_INCLUDE,
        });
      });
    } else {
      project = await prisma.project.update({
        where: { id },
        data: updateData,
        include: SALDO_INCLUDE,
      });
    }

    const [aggregates, catalogs] = await Promise.all([
      aggregateFor([id]),
      catalogCounts([id]),
    ]);
    return withSummary(project, aggregates, catalogs);
  },

  async setStatus(
    id: string,
    status: "ACTIVE" | "COMPLETED" | "ARCHIVED",
  ): Promise<ProjectWithSummary> {
    const existing = await prisma.project.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw notFound("Proyek tidak ditemukan.");
    const project = await prisma.project.update({
      where: { id },
      data: { status },
      include: SALDO_INCLUDE,
    });
    const [aggregates, catalogs] = await Promise.all([
      aggregateFor([id]),
      catalogCounts([id]),
    ]);
    return withSummary(project, aggregates, catalogs);
  },

  async deleteProject(id: string): Promise<{ id: string }> {
    const project = await prisma.project.findUnique({
      where: { id },
      include: { _count: { select: { transactions: true } } },
    });
    if (!project) throw notFound("Proyek tidak ditemukan.");
    if (project.status === "ARCHIVED") {
      throw conflict("Proyek diarsipkan bersifat read-only. Aktifkan kembali proyek untuk menghapusnya.");
    }
    if (project._count.transactions > 0) {
      throw conflict("Proyek memiliki riwayat transaksi dan tidak dapat dihapus.");
    }

    await prisma.$transaction(async (tx) => {
      // No transactions exist, so every catalog of this project is unused.
      await tx.catalog.deleteMany({ where: { projectId: id } });
      await tx.project.delete({ where: { id } });
    });
    return { id };
  },
};
