import "dotenv/config";
import { Prisma, PrismaClient as PostgresPrismaClient } from "@prisma/client";
import { PrismaClient as LegacyPrismaClient } from "../generated/mysql-client/index.js";

const sourceUrl = process.env.MYSQL_SOURCE_URL;
const targetUrl = process.env.POSTGRES_TARGET_URL;
const apply = process.argv.includes("--apply");
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (!sourceUrl || !targetUrl) {
  throw new Error("Set MYSQL_SOURCE_URL and POSTGRES_TARGET_URL before running this migration.");
}
if (!sourceUrl.startsWith("mysql://")) {
  throw new Error("MYSQL_SOURCE_URL must use the mysql:// protocol.");
}
if (!/^postgres(?:ql)?:\/\//i.test(targetUrl)) {
  throw new Error("POSTGRES_TARGET_URL must use the PostgreSQL protocol.");
}

const source = new LegacyPrismaClient({ datasources: { db: { url: sourceUrl } } });
const target = new PostgresPrismaClient({ datasources: { db: { url: targetUrl } } });

function redactUrl(message) {
  return message.replace(/\b(?:mysql|postgres(?:ql)?):\/\/[^\s)"']+/gi, "[redacted database URL]");
}

try {
  const [projects, catalogs, transactions, admins, targetCounts] = await Promise.all([
    source.project.findMany({ orderBy: { id: "asc" } }),
    source.catalog.findMany({ orderBy: { id: "asc" } }),
    source.transaction.findMany({ orderBy: { id: "asc" } }),
    source.admin.findMany({ orderBy: { id: "asc" } }),
    Promise.all([
      target.project.count(),
      target.catalog.count(),
      target.transaction.count(),
      target.admin.count(),
      target.session.count(),
      target.saldo.count(),
    ]),
  ]);

  const counts = {
    projects: projects.length,
    catalogs: catalogs.length,
    transactions: transactions.length,
    admins: admins.length,
  };
  console.log(`MySQL source rows: ${JSON.stringify(counts)}`);

  if (targetCounts.some((count) => count !== 0)) {
    throw new Error(
      "PostgreSQL target must be empty (including sessions and saldo); no data has been written.",
    );
  }

  const allIds = [
    ...projects.map(({ id }) => id),
    ...catalogs.map(({ id }) => id),
    ...transactions.map(({ id }) => id),
    ...admins.map(({ id }) => id),
  ];
  if (allIds.some((id) => !uuidPattern.test(id))) {
    throw new Error("A source record has a non-UUID ID; no data has been written.");
  }

  if (!apply) {
    console.log("Dry run complete. Target is empty; rerun with --apply to copy these rows.");
  } else {
    const copiedCounts = await target.$transaction(async (tx) => {
      // Projects now live under a fund; legacy MySQL has no saldo table.
      let saldoId = null;
      if (projects.length) {
        saldoId = crypto.randomUUID();
        await tx.saldo.create({
          data: {
            id: saldoId,
            code: "SALDO-UTAMA",
            name: "Saldo Utama",
            description: "Dibuat otomatis saat migrasi data MySQL",
          },
        });
        await tx.project.createMany({
          data: projects.map((project) => ({ ...project, saldoId })),
        });
      }
      if (catalogs.length) {
        await tx.catalog.createMany({ data: catalogs });
      }
      if (transactions.length) {
        await tx.transaction.createMany({
          data: transactions.map((transaction) => ({
            ...transaction,
            transactionDate: new Date(
              `${transaction.transactionDate.toISOString().slice(0, 10)}T00:00:00.000Z`,
            ),
            amount: transaction.amount.toString(),
          })),
        });
      }
      if (admins.length) {
        await tx.admin.createMany({ data: admins });
      }
      if (saldoId) {
        const [income, expense] = await Promise.all([
          tx.transaction.aggregate({ where: { type: "INCOME" }, _sum: { amount: true } }),
          tx.transaction.aggregate({ where: { type: "EXPENSE" }, _sum: { amount: true } }),
        ]);
        await tx.saldo.update({
          where: { id: saldoId },
          data: {
            balance: (income._sum.amount ?? new Prisma.Decimal(0)).minus(
              expense._sum.amount ?? new Prisma.Decimal(0),
            ),
          },
        });
      }

      const actualCounts = {
        projects: await tx.project.count(),
        catalogs: await tx.catalog.count(),
        transactions: await tx.transaction.count(),
        admins: await tx.admin.count(),
      };
      if (JSON.stringify(actualCounts) !== JSON.stringify(counts)) {
        throw new Error("Post-copy row counts do not match the source; transaction rolled back.");
      }
      return actualCounts;
    });

    console.log(`PostgreSQL rows copied: ${JSON.stringify(copiedCounts)}`);
    console.log("Legacy sessions were intentionally not copied.");
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Migration failed: ${redactUrl(message)}`);
  process.exitCode = 1;
} finally {
  await Promise.all([source.$disconnect(), target.$disconnect()]);
}
