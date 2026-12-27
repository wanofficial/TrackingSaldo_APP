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

async function addProject(code, name) {
  const response = await request("POST", "/projects", { code, name });
  expect(response.status, 201, `create ${code}`);
  created.projects.push(response.payload.data.id);
  return response.payload.data.id;
}

async function addCatalog(projectId, name, type) {
  const response = await request("POST", `/projects/${projectId}/catalogs`, { name, type });
  expect(response.status, 201, `create ${name}`);
  created.catalogs.push(response.payload.data.id);
  return response.payload.data.id;
}

async function addTransaction(projectId, catalogId, type, date, amount) {
  const response = await request("POST", "/transactions", {
    projectId, catalogId, type, transactionDate: date,
    amount, description: `Laporan ${date}`,
  });
  expect(response.status, 201, `transaction ${date}`);
  created.transactions.push(response.payload.data.id);
}

try {
  const projectA = await addProject("SMOKE-P5", "Proyek Laporan A");
  const incomeA = await addCatalog(projectA, "Pemasukan Laporan", "INCOME");
  const expenseA = await addCatalog(projectA, "Pengeluaran Laporan", "EXPENSE");
  await addTransaction(projectA, incomeA, "INCOME", "2026-01-10", "100000.50");
  await addTransaction(projectA, expenseA, "EXPENSE", "2026-01-20", "20000.00");
  await addTransaction(projectA, incomeA, "INCOME", "2026-03-15", "50000.00");

  const projectB = await addProject("SMOKE-P5B", "Proyek Laporan B");
  const incomeB = await addCatalog(projectB, "Pemasukan B", "INCOME");
  await addTransaction(projectB, incomeB, "INCOME", "2026-02-05", "75000.00");
  expect((await request("PATCH", `/projects/${projectB}/status`, { status: "ARCHIVED" })).status, 200, "archive project B");

  const all = await request("GET", "/reports/summary");
  expect(all.status, 200, "summary all");
  expect(all.payload.data.totalIncome, "225000.50", "all income");
  expect(all.payload.data.totalExpense, "20000.00", "all expense");
  expect(all.payload.data.balance, "205000.50", "all balance");
  expect(all.payload.data.transactionCount, 4, "all count");

  const scoped = await request("GET", `/reports/summary?projectId=${projectA}`);
  expect(scoped.payload.data.totalIncome, "150000.50", "project income");
  expect(scoped.payload.data.balance, "130000.50", "project balance");
  expect(scoped.payload.data.transactionCount, 3, "project count");

  const incomeOnly = await request("GET", "/reports/summary?type=INCOME");
  expect(incomeOnly.payload.data.totalIncome, "225000.50", "income-only total");
  expect(incomeOnly.payload.data.transactionCount, 3, "income-only count");

  const monthly = await request("GET", `/reports/monthly?projectId=${projectA}`);
  expect(monthly.status, 200, "monthly report");
  expect(monthly.payload.data.length, 3, "monthly buckets including gap");
  expect(monthly.payload.data[0].month, "2026-01", "first month");
  expect(monthly.payload.data[0].balance, "80000.50", "first month balance");
  expect(monthly.payload.data[1].month, "2026-02", "gap month");
  expect(monthly.payload.data[1].transactionCount, 0, "gap month count");
  expect(monthly.payload.data[2].totalIncome, "50000.00", "third month income");

  const byCatalog = await request("GET", `/reports/by-catalog?projectId=${projectA}`);
  expect(byCatalog.status, 200, "catalog report");
  expect(byCatalog.payload.data.length, 2, "catalog rows");
  expect(byCatalog.payload.data[0].totalAmount, "150000.50", "largest catalog first");

  const byProject = await request("GET", "/reports/by-project");
  expect(byProject.status, 200, "project report");
  expect(byProject.payload.data.length, 2, "project rows (archived included)");
  expect(byProject.payload.data.find((row) => row.code === "SMOKE-P5").balance, "130000.50", "project A balance");
  expect(byProject.payload.data.find((row) => row.code === "SMOKE-P5B").totalIncome, "75000.00", "archived project income");

  expect((await request("GET", "/reports/summary?from=2026-05-01&to=2026-01-01")).status, 400, "invalid date range");
  expect((await request("GET", "/reports/summary?type=INVALID")).status, 400, "invalid type");

  console.log("Report smoke test passed.");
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
