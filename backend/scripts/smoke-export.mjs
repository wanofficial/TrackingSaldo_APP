import "dotenv/config";
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";
import { smokeHeaders } from "./smoke-headers.mjs";

const prisma = new PrismaClient();
const base = "http://localhost:4000/api";

async function jsonRequest(method, path, body) {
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

function findValue(sheet, label) {
  let found;
  sheet.eachRow((row) => {
    if (row.getCell(1).value === label) found = row.getCell(2).value;
  });
  return found;
}

const created = { projects: [], catalogs: [], transactions: [] };

try {
  const project = await jsonRequest("POST", "/projects", {
    code: "SMOKE-P7",
    name: "Proyek Export Excel",
  });
  expect(project.status, 201, "create project");
  const projectId = project.payload.data.id;
  created.projects.push(projectId);

  const income = await jsonRequest("POST", `/projects/${projectId}/catalogs`, {
    code: "EXP-IN", name: "Pemasukan Export", type: "INCOME",
  });
  const incomeId = income.payload.data.id;
  created.catalogs.push(incomeId);
  const expense = await jsonRequest("POST", `/projects/${projectId}/catalogs`, {
    code: "EXP-EX", name: "Pengeluaran Export", type: "EXPENSE",
  });
  const expenseId = expense.payload.data.id;
  created.catalogs.push(expenseId);

  const rows = [
    { catalogId: incomeId, type: "INCOME", date: "2026-01-10", amount: "100000.50" },
    { catalogId: expenseId, type: "EXPENSE", date: "2026-01-20", amount: "20000.00" },
    { catalogId: incomeId, type: "INCOME", date: "2026-03-15", amount: "50000.00" },
  ];
  for (const row of rows) {
    const response = await jsonRequest("POST", "/transactions", {
      projectId,
      catalogId: row.catalogId,
      type: row.type,
      transactionDate: row.date,
      amount: row.amount,
      description: `Transaksi ${row.date}`,
    });
    expect(response.status, 201, `create transaction ${row.date}`);
    created.transactions.push(response.payload.data.id);
  }

  const response = await fetch(`${base}/reports/export?projectId=${projectId}`, {
    headers: smokeHeaders(),
  });
  console.log(`GET /reports/export -> ${response.status}`);
  expect(response.status, 200, "export status");
  expect(
    response.headers.get("content-type"),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "export content type",
  );
  expect(
    response.headers.get("content-disposition")?.includes("tracking-saldo-report-"),
    true,
    "export filename",
  );

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await response.arrayBuffer()));
  expect(
    workbook.worksheets.map((sheet) => sheet.name).join(","),
    "Ringkasan,Bulanan,Per Katalog,Per Proyek,Transaksi",
    "sheet names",
  );

  const summary = workbook.getWorksheet("Ringkasan");
  expect(findValue(summary, "Total Pemasukan"), 150000.5, "summary income");
  expect(findValue(summary, "Total Pengeluaran"), 20000, "summary expense");
  expect(findValue(summary, "Saldo"), 130000.5, "summary balance");
  expect(findValue(summary, "Jumlah Transaksi"), 3, "summary count");

  const monthly = workbook.getWorksheet("Bulanan");
  expect(monthly.rowCount, 4, "monthly rows including header");
  expect(monthly.getCell("A2").value, "2026-01", "first month");
  expect(monthly.getCell("D2").value, 80000.5, "first month balance");
  expect(monthly.getCell("E3").value, 0, "gap month count");
  expect(monthly.getCell("B4").value, 50000, "third month income");

  const catalogSheet = workbook.getWorksheet("Per Katalog");
  expect(catalogSheet.getCell("D2").value, 150000.5, "largest catalog total");

  const transactionSheet = workbook.getWorksheet("Transaksi");
  expect(transactionSheet.rowCount, 4, "transaction rows including header");
  const signedTotal = transactionSheet.getCell("F2").value + transactionSheet.getCell("F3").value + transactionSheet.getCell("F4").value;
  expect(Math.round(signedTotal * 100) / 100, 130000.5, "signed transaction total");

  expect((await jsonRequest("GET", "/reports/export?from=2026-05-01&to=2026-01-01")).status, 400, "invalid range rejected");

  console.log("Excel export smoke test passed.");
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
