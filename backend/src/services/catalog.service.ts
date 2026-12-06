import { Prisma, type Catalog, type Project } from "@prisma/client";
import { prisma } from "../config/prisma";
import { conflict, notFound } from "../utils/errors";
import type {
  CatalogRecord,
  CatalogWithSummary,
  ListCatalogsResult,
} from "../types/catalog.types";
import type {
  CreateCatalogInput,
  ListCatalogsQuery,
  UpdateCatalogInput,
} from "../validators/catalog.validator";

const ZERO = new Prisma.Decimal(0);

interface CatalogAggregate {
  count: number;
  total: Prisma.Decimal;
}

function serialize(catalog: Catalog): CatalogRecord {
  return {
    id: catalog.id,
    projectId: catalog.projectId,
    name: catalog.name,
    type: catalog.type,
    description: catalog.description,
    status: catalog.status,
    createdAt: catalog.createdAt.toISOString(),
    updatedAt: catalog.updatedAt.toISOString(),
  };
}

async function requireProject(projectId: string, mutable = false): Promise<Project> {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw notFound("Proyek tidak ditemukan.");
  if (mutable && project.status === "ARCHIVED") {
    throw conflict("Proyek diarsipkan bersifat read-only. Aktifkan kembali proyek untuk mengubah katalog.");
  }
  return project;
}

async function aggregatesFor(projectId: string, catalogIds: string[]): Promise<Map<string, CatalogAggregate>> {
  const result = new Map<string, CatalogAggregate>();
  for (const id of catalogIds) result.set(id, { count: 0, total: ZERO });
  if (catalogIds.length === 0) return result;

  const groups = await prisma.transaction.groupBy({
    by: ["catalogId"],
    where: { projectId, catalogId: { in: catalogIds } },
    _sum: { amount: true },
    _count: { _all: true },
  });
  for (const group of groups) {
    if (!group.catalogId) continue;
    result.set(group.catalogId, {
      count: group._count._all,
      total: group._sum.amount ?? ZERO,
    });
  }
  return result;
}

function withSummary(
  catalog: Catalog,
  aggregates: Map<string, CatalogAggregate>,
): CatalogWithSummary {
  const aggregate = aggregates.get(catalog.id) ?? { count: 0, total: ZERO };
  return {
    ...serialize(catalog),
    summary: {
      transactionCount: aggregate.count,
      totalAmount: aggregate.total.toFixed(2),
    },
  };
}

async function requireCatalog(projectId: string, id: string): Promise<Catalog> {
  const catalog = await prisma.catalog.findUnique({ where: { id } });
  if (!catalog || catalog.projectId !== projectId) {
    throw notFound("Katalog tidak ditemukan pada proyek ini.");
  }
  return catalog;
}

async function ensureNameAvailable(
  projectId: string,
  type: "INCOME" | "EXPENSE",
  name: string,
  exceptId?: string,
) {
  const existing = await prisma.catalog.findFirst({
    where: {
      projectId,
      type,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (existing) throw conflict("Nama katalog sudah digunakan untuk jenis ini pada proyek ini.");
}

export const catalogService = {
  async listCatalogs(projectId: string, filters: ListCatalogsQuery): Promise<ListCatalogsResult> {
    await requireProject(projectId);

    const where: Prisma.CatalogWhereInput = { projectId };
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: "insensitive" } },
        { description: { contains: filters.search, mode: "insensitive" } },
      ];
    }
    if (filters.type) where.type = filters.type;
    if (filters.status) where.status = filters.status;

    const orderBy = [
      { [filters.sortBy]: filters.sortOrder },
      { id: "asc" },
    ] as Prisma.CatalogOrderByWithRelationInput[];
    const [catalogs, total] = await prisma.$transaction([
      prisma.catalog.findMany({
        where,
        orderBy,
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
      prisma.catalog.count({ where }),
    ]);

    const aggregates = await aggregatesFor(projectId, catalogs.map((catalog) => catalog.id));
    return {
      items: catalogs.map((catalog) => withSummary(catalog, aggregates)),
      meta: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  },

  async getCatalog(projectId: string, id: string): Promise<CatalogWithSummary> {
    await requireProject(projectId);
    const catalog = await requireCatalog(projectId, id);
    const aggregates = await aggregatesFor(projectId, [id]);
    return withSummary(catalog, aggregates);
  },

  async createCatalog(projectId: string, input: CreateCatalogInput): Promise<CatalogWithSummary> {
    await requireProject(projectId, true);
    await ensureNameAvailable(projectId, input.type, input.name);

    const catalog = await prisma.catalog.create({
      data: {
        projectId,
        name: input.name,
        type: input.type,
        description: input.description ?? null,
        status: input.status ?? "ACTIVE",
      },
    });
    return withSummary(catalog, new Map());
  },

  async updateCatalog(
    projectId: string,
    id: string,
    input: UpdateCatalogInput,
  ): Promise<CatalogWithSummary> {
    await requireProject(projectId, true);
    const existing = await requireCatalog(projectId, id);

    if (input.name) await ensureNameAvailable(projectId, existing.type, input.name, id);

    const catalog = await prisma.catalog.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description ?? null } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    const aggregates = await aggregatesFor(projectId, [id]);
    return withSummary(catalog, aggregates);
  },

  async setStatus(
    projectId: string,
    id: string,
    status: "ACTIVE" | "INACTIVE",
  ): Promise<CatalogWithSummary> {
    await requireProject(projectId, true);
    await requireCatalog(projectId, id);
    const catalog = await prisma.catalog.update({ where: { id }, data: { status } });
    const aggregates = await aggregatesFor(projectId, [id]);
    return withSummary(catalog, aggregates);
  },

  async deleteCatalog(projectId: string, id: string): Promise<{ id: string }> {
    await requireProject(projectId, true);
    const catalog = await prisma.catalog.findUnique({
      where: { id },
      include: { _count: { select: { transactions: true } } },
    });
    if (!catalog || catalog.projectId !== projectId) {
      throw notFound("Katalog tidak ditemukan pada proyek ini.");
    }
    if (catalog._count.transactions > 0) {
      throw conflict(
        "Katalog memiliki riwayat transaksi dan tidak dapat dihapus. Nonaktifkan katalog ini sebagai gantinya.",
      );
    }
    await prisma.catalog.delete({ where: { id } });
    return { id };
  },
};
