import "dotenv/config";
import { prisma } from "./prisma-client.mjs";
import { captureSaldoState, restoreSaldoState } from "./smoke-saldo.mjs";
import { smokeHeaders } from "./smoke-headers.mjs";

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
const saldoState = await captureSaldoState();

try {
  const project = await request("POST", "/projects", { code: "SMOKE-P4", name: "Proyek Uji Transaksi" });
  expect(project.status, 201, "create project");
  const projectId = project.payload.data.id;
  created.projects.push(projectId);

  const other = await request("POST", "/projects", { code: "SMOKE-P4B", name: "Proyek Lain" });
  const otherId = other.payload.data.id;
  created.projects.push(otherId);

  expect((await request("POST", "/transactions", {
    projectId,
    catalogId: null,
    type: "EXPENSE",
    transactionDate: "2026-01-01",
    amount: "1.00",
    description: "Ditolak sebelum ada pemasukan",
  })).status, 409, "expense rejected before any income");

  const income = await request("POST", `/projects/${projectId}/catalogs`, {
    name: "Pemasukan Transaksi", type: "INCOME",
  });
  const incomeId = income.payload.data.id;
  created.catalogs.push(incomeId);
  const expense = await request("POST", `/projects/${projectId}/catalogs`, {
    name: "Pengeluaran Transaksi", type: "EXPENSE",
  });
  const expenseId = expense.payload.data.id;
  created.catalogs.push(expenseId);
  const otherCatalog = await request("POST", `/projects/${otherId}/catalogs`, {
    name: "Katalog Proyek Lain", type: "INCOME",
  });
  const otherCatalogId = otherCatalog.payload.data.id;
  created.catalogs.push(otherCatalogId);

  const baseInput = {
    projectId,
    catalogId: incomeId,
    type: "INCOME",
    description: "Pemasukan uji",
  };
  const first = await request("POST", "/transactions", {
    ...baseInput, transactionDate: "2026-01-15", amount: "125000.50",
  });
  expect(first.status, 201, "create income transaction");
  const firstId = first.payload.data.id;
  created.transactions.push(firstId);
  expect(first.payload.data.amount, "125000.50", "decimal round-trip");

  const second = await request("POST", "/transactions", {
    ...baseInput, transactionDate: "2026-02-10", amount: "50000.00", description: "Pemasukan kedua",
  });
  expect(second.status, 201, "create second income");
  created.transactions.push(second.payload.data.id);
  const third = await request("POST", "/transactions", {
    ...baseInput, catalogId: expenseId, type: "EXPENSE", transactionDate: "2026-02-20",
    amount: "30000.00", description: "Pengeluaran uji",
  });
  expect(third.status, 201, "create expense");
  created.transactions.push(third.payload.data.id);

  expect((await request("POST", "/transactions", {
    ...baseInput, catalogId: otherCatalogId, transactionDate: "2026-02-21", amount: "10.00",
  })).status, 400, "cross-project catalog rejected");
  expect((await request("POST", "/transactions", {
    ...baseInput, catalogId: expenseId, transactionDate: "2026-02-21", amount: "10.00",
  })).status, 400, "wrong type catalog rejected");
  expect((await request("POST", "/transactions", {
    ...baseInput, transactionDate: "2026-02-21", amount: "0",
  })).status, 400, "zero amount rejected");
  expect((await request("POST", "/transactions", {
    ...baseInput, transactionDate: "2026-02-21", amount: "1.234",
  })).status, 400, "three decimals rejected");

  const listed = await request("GET", `/transactions?projectId=${projectId}&limit=10`);
  expect(listed.status, 200, "list transactions");
  expect(listed.payload.data.length, 3, "list size");
  expect(listed.payload.meta.total, 3, "meta total");
  expect(listed.payload.meta.summary.totalIncome, "175000.50", "income total");
  expect(listed.payload.meta.summary.totalExpense, "30000.00", "expense total");
  expect(listed.payload.meta.summary.balance, "145000.50", "balance");

  const incomeOnly = await request("GET", `/transactions?projectId=${projectId}&type=INCOME`);
  expect(incomeOnly.payload.meta.summary.totalIncome, "175000.50", "filtered income total");
  expect(incomeOnly.payload.data.length, 2, "filtered income count");

  const ranged = await request("GET", `/transactions?projectId=${projectId}&from=2026-02-01&to=2026-02-28`);
  expect(ranged.payload.data.length, 2, "date range count");
  const searched = await request("GET", `/transactions?projectId=${projectId}&search=kedua`);
  expect(searched.payload.data.length, 1, "search count");
  expect(searched.payload.data[0].projectName, "Proyek Uji Transaksi", "project name joined");
  expect(searched.payload.data[0].catalogName, "Pemasukan Transaksi", "catalog name joined");

  expect((await request("GET", `/transactions/${firstId}`)).status, 200, "transaction detail");
  expect((await request("GET", `/transactions/${firstId}/attachment`)).status, 404, "missing attachment");

  const noCatalog = await request("POST", "/transactions", {
    projectId,
    catalogId: null,
    type: "EXPENSE",
    transactionDate: "2026-02-25",
    amount: "1500.00",
    description: "Pengeluaran tanpa katalog",
  });
  expect(noCatalog.status, 201, "transaction without catalog");
  expect(noCatalog.payload.data.catalogId, null, "catalogId stored as null");
  expect(noCatalog.payload.data.catalogName, null, "catalogName null without catalog");
  created.transactions.push(noCatalog.payload.data.id);

  expect((await request("PUT", `/transactions/${firstId}`, {
    type: "EXPENSE", transactionDate: "2026-01-15", amount: "126000.00",
  })).status, 400, "type change with old catalog rejected");
  expect((await request("PUT", `/transactions/${firstId}`, {
    catalogId: expenseId, type: "EXPENSE", amount: "126000.00",
  })).status, 200, "type change with matching catalog");
  expect((await request("PUT", `/transactions/${firstId}`, {
    amount: "125000.50", catalogId: incomeId, type: "INCOME",
  })).status, 200, "restore transaction");

  expect((await request("PATCH", `/projects/${projectId}/catalogs/${incomeId}/status`, {
    status: "INACTIVE",
  })).status, 200, "deactivate catalog");
  expect((await request("POST", "/transactions", {
    ...baseInput, transactionDate: "2026-03-01", amount: "10.00",
  })).status, 409, "inactive catalog rejected");
  expect((await request("PATCH", `/projects/${projectId}/catalogs/${incomeId}/status`, {
    status: "ACTIVE",
  })).status, 200, "reactivate catalog");

  expect((await request("PATCH", `/projects/${projectId}/status`, { status: "ARCHIVED" })).status, 200, "archive project");
  expect((await request("POST", "/transactions", {
    ...baseInput, transactionDate: "2026-03-02", amount: "10.00",
  })).status, 409, "archived project mutation rejected");
  expect((await request("DELETE", `/transactions/${firstId}`)).status, 409, "archived project delete rejected");
  expect((await request("GET", `/transactions?projectId=${projectId}`)).status, 200, "archived project read allowed");
  expect((await request("PATCH", `/projects/${projectId}/status`, { status: "ACTIVE" })).status, 200, "reactivate project");

  expect((await request("DELETE", `/transactions/${firstId}`)).status, 200, "delete transaction");

  console.log("Transaction smoke test passed.");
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
  await restoreSaldoState(saldoState);
  await prisma.$disconnect();
}
