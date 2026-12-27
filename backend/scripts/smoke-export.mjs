import "dotenv/config";
import ExcelJS from "exceljs";
import { prisma } from "./prisma-client.mjs";
import { captureSaldoState, restoreSaldoState } from "./smoke-saldo.mjs";
import { smokeHeaders } from "./smoke-headers.mjs";

const base = process.env.SMOKE_BASE_URL ?? "http://localhost:4000/api";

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
const saldoState = await captureSaldoState();

try {
  const project = await jsonRequest("POST", "/projects", {
    code: "SMOKE-P7",
    name: "Proyek Export",
  });
  expect(project.status, 201, "create project");
  const projectId = project.payload.data.id;
  created.projects.push(projectId);

  const income = await jsonRequest("POST", `/projects/${projectId}/catalogs`, {
    name: "Pemasukan Export",
    type: "INCOME",
  });
  expect(income.status, 201, "create income catalog");
  const incomeId = income.payload.data.id;
  created.catalogs.push(incomeId);

  const expense = await jsonRequest("POST", `/projects/${projectId}/catalogs`, {
    name: "Pengeluaran Export",
    type: "EXPENSE",
  });
  expect(expense.status, 201, "create expense catalog");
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

  // Excel: five report sheets with reconciled totals.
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
  expect(catalogSheet.getCell("C2").value, 150000.5, "largest catalog total");

  const projectSheet = workbook.getWorksheet("Per Proyek");
  expect(projectSheet.getCell("E2").value, 130000.5, "project balance");

  const transactionSheet = workbook.getWorksheet("Transaksi");
  expect(transactionSheet.rowCount, 5, "transaction rows including header and total");
  const signedTotal =
    transactionSheet.getCell("F2").value +
    transactionSheet.getCell("F3").value +
    transactionSheet.getCell("F4").value;
  expect(Math.round(signedTotal * 100) / 100, 130000.5, "signed transaction total");
  expect(transactionSheet.getCell("F5").value, 130000.5, "transaction total row");

  // PDF: same filters, correct content type and a valid PDF signature.
  const pdfResponse = await fetch(
    `${base}/reports/export/pdf?projectId=${projectId}`,
    { headers: smokeHeaders() },
  );
  console.log(`GET /reports/export/pdf -> ${pdfResponse.status}`);
  expect(pdfResponse.status, 200, "pdf export status");
  expect(pdfResponse.headers.get("content-type"), "application/pdf", "pdf content type");
  expect(
    pdfResponse.headers.get("content-disposition")?.includes(".pdf"),
    true,
    "pdf filename",
  );
  const pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());
  expect(pdfBuffer.subarray(0, 4).toString(), "%PDF", "pdf signature");
  expect(pdfBuffer.length > 1000, true, "pdf has content");

  expect(
    (await jsonRequest("GET", "/reports/export?from=2026-05-01&to=2026-01-01")).status,
    400,
    "invalid range rejected",
  );
  expect(
    (await jsonRequest("GET", "/reports/export/pdf?from=2026-05-01&to=2026-01-01")).status,
    400,
    "invalid pdf range rejected",
  );

  console.log("Excel and PDF export smoke tests passed.");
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
