import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { smokeHeaders } from "./smoke-headers.mjs";

const prisma = new PrismaClient();
const base = "http://localhost:4000/api";

async function request(method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: smokeHeaders(body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  console.log(`${method} ${path} -> ${response.status}`);
  return { status: response.status, payload };
}

function expect(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, received ${actual}`);
  }
}

const created = { projects: [], catalogs: [], transactions: [] };

try {
  const project = await request("POST", "/projects", {
    code: "SMOKE-P3",
    name: "Proyek Uji Katalog",
  });
  expect(project.status, 201, "create project");
  const projectId = project.payload.data.id;
  created.projects.push(projectId);

  const otherProject = await request("POST", "/projects", {
    code: "SMOKE-P3B",
    name: "Proyek Uji Katalog Lain",
  });
  expect(otherProject.status, 201, "create second project");
  const otherProjectId = otherProject.payload.data.id;
  created.projects.push(otherProjectId);

  const empty = await request("GET", `/projects/${projectId}/catalogs`);
  expect(empty.status, 200, "list empty catalogs");
  expect(empty.payload.data.length, 0, "empty catalog list");

  const income = await request("POST", `/projects/${projectId}/catalogs`, {
    code: "IN-CO",
    name: "Pemasukan Uji",
    type: "INCOME",
    description: "Katalog pemasukan",
  });
  expect(income.status, 201, "create income catalog");
  const incomeId = income.payload.data.id;
  created.catalogs.push(incomeId);

  const expense = await request("POST", `/projects/${projectId}/catalogs`, {
    code: "EX-CO",
    name: "Pengeluaran Uji",
    type: "EXPENSE",
  });
  expect(expense.status, 201, "create expense catalog");
  const expenseId = expense.payload.data.id;
  created.catalogs.push(expenseId);

  expect(
    (await request("POST", `/projects/${projectId}/catalogs`, {
      code: "in-co",
      name: "Kode Duplikat",
      type: "EXPENSE",
    })).status,
    409,
    "duplicate code (case-insensitive)",
  );
  expect(
    (await request("POST", `/projects/${projectId}/catalogs`, {
      code: "IN-CO-2",
      name: "pemasukan uji",
      type: "INCOME",
    })).status,
    409,
    "duplicate name within type",
  );
  expect(
    (await request("POST", `/projects/${projectId}/catalogs`, {
      code: "X",
      name: "",
      type: "INVALID",
    })).status,
    400,
    "invalid payload",
  );

  const filtered = await request("GET", `/projects/${projectId}/catalogs?type=INCOME&search=Pemasukan&sortBy=name&sortOrder=asc`);
  expect(filtered.status, 200, "filtered list");
  expect(filtered.payload.data.length, 1, "filtered list size");
  expect(filtered.payload.data[0].type, "INCOME", "filtered type");

  const detail = await request("GET", `/projects/${projectId}/catalogs/${incomeId}`);
  expect(detail.status, 200, "catalog detail");
  expect(detail.payload.data.summary.transactionCount, 0, "initial transaction count");

  expect(
    (await request("GET", `/projects/${otherProjectId}/catalogs/${incomeId}`)).status,
    404,
    "catalog from another project",
  );

  expect(
    (await request("PUT", `/projects/${projectId}/catalogs/${incomeId}`, {
      name: "Pemasukan Uji Diubah",
    })).status,
    200,
    "update catalog",
  );
  expect(
    (await request("PATCH", `/projects/${projectId}/catalogs/${incomeId}/status`, {
      status: "INACTIVE",
    })).status,
    200,
    "deactivate catalog",
  );

  // A catalog with history cannot be deleted, even though it is inactive.
  const transaction = await prisma.transaction.create({
    data: {
      projectId,
      catalogId: incomeId,
      type: "INCOME",
      transactionDate: new Date("2026-01-15T00:00:00Z"),
      amount: "125000.50",
      description: "Transaksi uji proteksi katalog",
    },
  });
  created.transactions.push(transaction.id);
  expect(
    (await request("DELETE", `/projects/${projectId}/catalogs/${incomeId}`)).status,
    400,
    "delete catalog with history",
  );

  const withHistory = await request("GET", `/projects/${projectId}/catalogs/${incomeId}`);
  expect(withHistory.payload.data.summary.transactionCount, 1, "transaction count after insert");
  expect(withHistory.payload.data.summary.totalAmount, "125000.50", "decimal total");

  expect(
    (await request("PATCH", `/projects/${projectId}/status`, { status: "ARCHIVED" })).status,
    200,
    "archive project",
  );
  expect(
    (await request("POST", `/projects/${projectId}/catalogs`, {
      code: "BLOCKED",
      name: "Diblokir",
      type: "INCOME",
    })).status,
    409,
    "mutation on archived project",
  );
  expect(
    (await request("GET", `/projects/${projectId}/catalogs`)).status,
    200,
    "read on archived project",
  );

  await prisma.transaction.delete({ where: { id: transaction.id } });
  created.transactions = [];
  await request("PATCH", `/projects/${projectId}/status`, { status: "ACTIVE" });

  expect(
    (await request("DELETE", `/projects/${projectId}/catalogs/${incomeId}`)).status,
    200,
    "delete unused catalog",
  );
  created.catalogs = created.catalogs.filter((id) => id !== incomeId);
  expect((await request("DELETE", `/projects/${projectId}/catalogs/${expenseId}`)).status, 200, "delete second catalog");
  created.catalogs = [];

  console.log("Catalog smoke test passed.");
} finally {
  if (created.transactions.length) {
    await prisma.transaction.deleteMany({ where: { id: { in: created.transactions } } });
  }
  if (created.catalogs.length) {
    await prisma.catalog.deleteMany({ where: { id: { in: created.catalogs } } });
  }
  if (created.projects.length) {
    await prisma.project.deleteMany({ where: { id: { in: created.projects } } });
  }
  await prisma.$disconnect();
}
