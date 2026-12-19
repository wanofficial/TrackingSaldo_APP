import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import request from "supertest";
import type { Response as SuperAgentResponse } from "superagent";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";

const app = createApp();
const email = "integration-admin@example.test";
const password = "integration-password-123";
let cookie = "";

async function cleanDatabase() {
  await prisma.session.deleteMany();
  await cleanLedgerData();
  await prisma.admin.deleteMany();
}

// Keep the admin session across tests, but isolate ledger/project data so
// balance-rule tests do not depend on totals left by earlier tests.
async function cleanLedgerData() {
  await prisma.transaction.deleteMany();
  await prisma.catalog.deleteMany();
  await prisma.project.deleteMany();
}

function parseBinary(
  res: SuperAgentResponse,
  callback: (error: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}

beforeAll(async () => {
  await cleanDatabase();
  await prisma.admin.create({
    data: { email, passwordHash: await bcrypt.hash(password, 4) },
  });
});

beforeEach(async () => {
  await cleanLedgerData();
});

afterAll(async () => {
  await cleanDatabase();
  await prisma.$disconnect();
});

describe("API integration", () => {
  it("keeps health public and data endpoints protected", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);

    const projects = await request(app).get("/api/projects");
    expect(projects.status).toBe(401);
    expect(projects.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects wrong credentials without disclosing the email", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email, password: "definitely-wrong" });
    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe("Email atau password salah.");
    expect(JSON.stringify(response.body)).not.toContain(email);
  });

  it("logs in with a secure session cookie and reports the admin", async () => {
    const login = await request(app).post("/api/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    const setCookie = String(login.headers["set-cookie"] ?? "");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=");
    cookie = setCookie.split(";")[0] ?? "";

    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.data).toEqual({ id: expect.any(String), email });
  });

  it("blocks expenses that exceed income for the project or the global total", async () => {
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "INCOME-FIRST", name: "Aturan Pemasukan" });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id as string;

    const blockedCreate = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-01",
        amount: "10.00",
        description: "Pengeluaran tanpa pemasukan",
      });
    expect(blockedCreate.status).toBe(409);
    expect(blockedCreate.body.error.message).toContain("tidak boleh melebihi");

    const income = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-01-03",
        amount: "100.00",
        description: "Pemasukan pertama",
      });
    expect(income.status).toBe(201);
    const incomeId = income.body.data.id as string;

    const expense = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-04",
        amount: "60.00",
        description: "Pengeluaran dalam batas",
      });
    expect(expense.status).toBe(201);
    const expenseId = expense.body.data.id as string;

    const overProject = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-05",
        amount: "50.00",
        description: "Pengeluaran melebihi pemasukan",
      });
    expect(overProject.status).toBe(409);
    expect(overProject.body.error.message).toContain("proyek");

    const overUpdate = await request(app)
      .put(`/api/transactions/${expenseId}`)
      .set("Cookie", cookie)
      .send({ amount: "120.00" });
    expect(overUpdate.status).toBe(409);

    const blockedIncomeUpdate = await request(app)
      .put(`/api/transactions/${incomeId}`)
      .set("Cookie", cookie)
      .send({ amount: "50.00" });
    expect(blockedIncomeUpdate.status).toBe(409);

    const blockedIncomeDelete = await request(app)
      .delete(`/api/transactions/${incomeId}`)
      .set("Cookie", cookie);
    expect(blockedIncomeDelete.status).toBe(409);

    const reduceExpense = await request(app)
      .put(`/api/transactions/${expenseId}`)
      .set("Cookie", cookie)
      .send({ amount: "40.00" });
    expect(reduceExpense.status).toBe(200);

    // Deleting an expense always improves the balance.
    const deleteExpense = await request(app)
      .delete(`/api/transactions/${expenseId}`)
      .set("Cookie", cookie);
    expect(deleteExpense.status).toBe(200);

    const otherProject = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "INCOME-FIRST-B", name: "Aturan Proyek Lain" });
    expect(otherProject.status).toBe(201);
    const otherProjectId = otherProject.body.data.id as string;
    const otherIncome = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId: otherProjectId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-01-01",
        amount: "500.00",
        description: "Pemasukan proyek lain",
      });
    expect(otherIncome.status).toBe(201);

    // Another project's large income cannot cover this project's expense.
    const crossProject = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-06",
        amount: "101.00",
        description: "Tidak boleh memakai saldo proyek lain",
      });
    expect(crossProject.status).toBe(409);

    // Moving an expense into a project without enough income is rejected.
    const otherExpense = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId: otherProjectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-02",
        amount: "150.00",
        description: "Pengeluaran proyek lain",
      });
    expect(otherExpense.status).toBe(201);
    const moveExpense = await request(app)
      .put(`/api/transactions/${otherExpense.body.data.id}`)
      .set("Cookie", cookie)
      .send({ projectId });
    expect(moveExpense.status).toBe(409);
  });

  it("also enforces the global total rule when legacy project deficits exist", async () => {
    const legacyProject = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "GLOBAL-LEGACY", name: "Proyek Legacy" });
    const goodProject = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "GLOBAL-GOOD", name: "Proyek Sehat" });
    const legacyProjectId = legacyProject.body.data.id as string;
    const goodProjectId = goodProject.body.data.id as string;

    const legacyIncome = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId: legacyProjectId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-02-01",
        amount: "100.00",
        description: "Pemasukan legacy",
      });
    const goodIncome = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId: goodProjectId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-02-01",
        amount: "200.00",
        description: "Pemasukan sehat",
      });
    expect(legacyIncome.status).toBe(201);
    expect(goodIncome.status).toBe(201);

    // Simulate legacy data that already violates the per-project rule.
    await prisma.transaction.create({
      data: {
        projectId: legacyProjectId,
        type: "EXPENSE",
        transactionDate: new Date("2026-02-02T00:00:00Z"),
        amount: "150.00",
        description: "Defisit legacy",
      },
    });

    // Keep the healthy project non-negative per project while pushing the
    // overall total below zero: the global guard must reject it.
    const blockedGlobal = await request(app)
      .put(`/api/transactions/${goodIncome.body.data.id}`)
      .set("Cookie", cookie)
      .send({ amount: "1.00" });
    expect(blockedGlobal.status).toBe(409);
    expect(blockedGlobal.body.error.message).toContain("saldo total");
  });

  it("runs the full ledger flow with decimal-safe totals", async () => {
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "TEST-P9", name: "Proyek Integration" });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id as string;

    const incomeCatalog = await request(app)
      .post(`/api/projects/${projectId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Pemasukan Test", type: "INCOME" });
    const expenseCatalog = await request(app)
      .post(`/api/projects/${projectId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Pengeluaran Test", type: "EXPENSE" });
    expect(incomeCatalog.status).toBe(201);
    expect(expenseCatalog.status).toBe(201);

    const income = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: incomeCatalog.body.data.id,
        type: "INCOME",
        transactionDate: "2026-02-10",
        amount: "100000.50",
        description: "Pemasukan integration",
      });
    const expense = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: expenseCatalog.body.data.id,
        type: "EXPENSE",
        transactionDate: "2026-02-20",
        amount: "20000.00",
        description: "Pengeluaran integration",
      });
    expect(income.status).toBe(201);
    expect(expense.status).toBe(201);

    const summary = await request(app)
      .get(`/api/reports/summary?projectId=${projectId}`)
      .set("Cookie", cookie);
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({
      totalIncome: "100000.50",
      totalExpense: "20000.00",
      balance: "80000.50",
      transactionCount: 2,
    });

    const invalid = await request(app)
      .get("/api/reports/summary?from=2026-05-01&to=2026-01-01")
      .set("Cookie", cookie);
    expect(invalid.status).toBe(400);

    const exportResponse = await request(app)
      .get(`/api/reports/export?projectId=${projectId}`)
      .set("Cookie", cookie);
    expect(exportResponse.status).toBe(200);
    expect(exportResponse.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    const pdfResponse = await request(app)
      .get(`/api/reports/export/pdf?projectId=${projectId}`)
      .set("Cookie", cookie);
    expect(pdfResponse.status).toBe(200);
    expect(pdfResponse.headers["content-type"]).toContain("application/pdf");
    expect(Buffer.isBuffer(pdfResponse.body)).toBe(true);
    expect(pdfResponse.body.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("scopes exports to the selected project and keeps catalog source project", async () => {
    const projectA = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "EXPORT-SCOPE-A", name: "Proyek Ekspor A" });
    const projectB = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "EXPORT-SCOPE-B", name: "Proyek Ekspor B" });
    expect(projectA.status).toBe(201);
    expect(projectB.status).toBe(201);
    const projectAId = projectA.body.data.id as string;
    const projectBId = projectB.body.data.id as string;

    const incomeA = await request(app)
      .post(`/api/projects/${projectAId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Katalog A", type: "INCOME" });
    const expenseA = await request(app)
      .post(`/api/projects/${projectAId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Pengeluaran A", type: "EXPENSE" });
    const incomeB = await request(app)
      .post(`/api/projects/${projectBId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Katalog B", type: "INCOME" });
    expect(incomeA.status).toBe(201);
    expect(expenseA.status).toBe(201);
    expect(incomeB.status).toBe(201);

    const entries = [
      {
        projectId: projectAId,
        catalogId: incomeA.body.data.id,
        type: "INCOME",
        transactionDate: "2026-04-01",
        amount: "100.50",
        description: "Pemasukan katalog A",
      },
      {
        projectId: projectAId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-04-02",
        amount: "40.00",
        description: "Pemasukan tanpa katalog A",
      },
      {
        projectId: projectAId,
        catalogId: expenseA.body.data.id,
        type: "EXPENSE",
        transactionDate: "2026-04-03",
        amount: "20.25",
        description: "Pengeluaran katalog A",
      },
      {
        projectId: projectBId,
        catalogId: incomeB.body.data.id,
        type: "INCOME",
        transactionDate: "2026-04-04",
        amount: "999.99",
        description: "Pemasukan proyek B",
      },
    ] as const;
    for (const entry of entries) {
      const created = await request(app)
        .post("/api/transactions")
        .set("Cookie", cookie)
        .send(entry);
      expect(created.status).toBe(201);
    }

    const byCatalog = await request(app)
      .get(`/api/reports/by-catalog?projectId=${projectAId}`)
      .set("Cookie", cookie);
    expect(byCatalog.status).toBe(200);
    expect(byCatalog.body.data).toHaveLength(3);
    for (const row of byCatalog.body.data) {
      expect(row.projectId).toBe(projectAId);
      expect(row.projectCode).toBe("EXPORT-SCOPE-A");
      expect(row.projectName).toBe("Proyek Ekspor A");
    }
    expect(byCatalog.body.data).toContainEqual(
      expect.objectContaining({
        name: "Tanpa katalog",
        projectCode: "EXPORT-SCOPE-A",
        projectName: "Proyek Ekspor A",
      }),
    );

    const exportResponse = await request(app)
      .get(`/api/reports/export?projectId=${projectAId}`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(exportResponse.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    // ExcelJS ships an old global Buffer declaration that conflicts with @types/node.
    await workbook.xlsx.load(exportResponse.body as never);

    const summarySheet = workbook.getWorksheet("Ringkasan");
    const summaryValues = new Map<string, unknown>();
    summarySheet?.eachRow((row) => {
      const label = row.getCell(1).value;
      if (typeof label === "string") summaryValues.set(label, row.getCell(2).value);
    });
    expect(summaryValues.get("Proyek")).toBe("Proyek Ekspor A (EXPORT-SCOPE-A)");
    expect(summaryValues.get("Total Pemasukan")).toBe(140.5);
    expect(summaryValues.get("Total Pengeluaran")).toBe(20.25);
    expect(summaryValues.get("Saldo")).toBe(120.25);
    expect(summaryValues.get("Jumlah Transaksi")).toBe(3);
    expect(JSON.stringify([...summaryValues.values()])).not.toContain("Proyek Ekspor B");

    const catalogSheet = workbook.getWorksheet("Per Katalog");
    const catalogRows: Array<{
      name: string;
      projectCode: string;
      projectName: string;
      total: number;
    }> = [];
    catalogSheet?.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      catalogRows.push({
        name: String(row.getCell(1).value),
        projectCode: String(row.getCell(3).value),
        projectName: String(row.getCell(4).value),
        total: Number(row.getCell(5).value),
      });
    });
    expect(catalogRows).toHaveLength(3);
    expect(
      catalogRows.every(
        (row) =>
          row.projectCode === "EXPORT-SCOPE-A" && row.projectName === "Proyek Ekspor A",
      ),
    ).toBe(true);
    expect(catalogRows).toContainEqual(
      expect.objectContaining({
        name: "Tanpa katalog",
        projectCode: "EXPORT-SCOPE-A",
        projectName: "Proyek Ekspor A",
        total: 40,
      }),
    );
    expect(catalogRows.map((row) => row.name)).not.toContain("Katalog B");

    const projectSheet = workbook.getWorksheet("Per Proyek");
    expect(projectSheet?.rowCount).toBe(2);
    expect(projectSheet?.getCell("A2").value).toBe("EXPORT-SCOPE-A");

    const transactionSheet = workbook.getWorksheet("Transaksi");
    const transactionProjects = new Set<string>();
    transactionSheet?.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const projectName = String(row.getCell(2).value ?? "");
      if (projectName) transactionProjects.add(projectName);
    });
    expect([...transactionProjects]).toEqual(["Proyek Ekspor A"]);

    const pdfResponse = await request(app)
      .get(`/api/reports/export/pdf?projectId=${projectAId}`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(pdfResponse.status).toBe(200);
    expect(pdfResponse.headers["content-type"]).toContain("application/pdf");
    expect((pdfResponse.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
  });

  it("records transactions without a catalog and can clear a catalog later", async () => {
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "NO-CATALOG", name: "Tanpa Katalog" });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id as string;

    const catalog = await request(app)
      .post(`/api/projects/${projectId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Pemasukan Opsional", type: "INCOME" });
    expect(catalog.status).toBe(201);

    const created = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-03-01",
        amount: "75.00",
        description: "Pemasukan tanpa katalog",
      });
    expect(created.status).toBe(201);
    expect(created.body.data.catalogId).toBeNull();
    expect(created.body.data.catalogName).toBeNull();

    const id = created.body.data.id as string;
    const linked = await request(app)
      .put(`/api/transactions/${id}`)
      .set("Cookie", cookie)
      .send({ catalogId: catalog.body.data.id });
    expect(linked.status).toBe(200);
    expect(linked.body.data.catalogName).toBe("Pemasukan Opsional");

    const cleared = await request(app)
      .put(`/api/transactions/${id}`)
      .set("Cookie", cookie)
      .send({ catalogId: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.catalogId).toBeNull();
    expect(cleared.body.data.catalogName).toBeNull();

    const byCatalog = await request(app)
      .get(`/api/reports/by-catalog?projectId=${projectId}`)
      .set("Cookie", cookie);
    expect(byCatalog.status).toBe(200);
    expect(byCatalog.body.data).toContainEqual(
      expect.objectContaining({ name: "Tanpa katalog", type: "INCOME" }),
    );
  });

  it("returns a JSON conflict for duplicate project codes", async () => {
    const payload = { code: "DUP-REGRESSION", name: "Duplikat" };
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send(payload);
    expect(project.status).toBe(201);

    const duplicate = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ ...payload, code: payload.code.toLowerCase() });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("CONFLICT");
    expect(JSON.stringify(duplicate.body)).not.toContain("<html");

    const catalog = await request(app)
      .post(`/api/projects/${project.body.data.id}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Katalog unik", type: "INCOME" });
    expect(catalog.status).toBe(201);

    const duplicateCatalog = await request(app)
      .post(`/api/projects/${project.body.data.id}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "KATALOG UNIK", type: "INCOME" });
    expect(duplicateCatalog.status).toBe(409);
  });

  it("validates merged project dates on partial updates", async () => {
    const created = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({
        code: "DATES-REGRESSION",
        name: "Rentang tanggal",
        startDate: "2026-01-01",
        endDate: "2026-02-01",
      });
    expect(created.status).toBe(201);

    const invalid = await request(app)
      .put(`/api/projects/${created.body.data.id}`)
      .set("Cookie", cookie)
      .send({ startDate: "2026-03-01" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.message).toContain("Tanggal akhir");
  });

  it("keeps archived projects read-only but allows reactivation", async () => {
    const created = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "ARCHIVE-REGRESSION", name: "Proyek arsip" });
    const id = created.body.data.id as string;

    const archived = await request(app)
      .patch(`/api/projects/${id}/status`)
      .set("Cookie", cookie)
      .send({ status: "ARCHIVED" });
    expect(archived.status).toBe(200);
    expect(archived.body.data.summary).toBeDefined();

    const update = await request(app)
      .put(`/api/projects/${id}`)
      .set("Cookie", cookie)
      .send({ name: "Tidak boleh diubah" });
    expect(update.status).toBe(409);

    const remove = await request(app).delete(`/api/projects/${id}`).set("Cookie", cookie);
    expect(remove.status).toBe(409);

    const reactivate = await request(app)
      .patch(`/api/projects/${id}/status`)
      .set("Cookie", cookie)
      .send({ status: "ACTIVE" });
    expect(reactivate.status).toBe(200);
  });

  it("fills zero-transaction months in the monthly report", async () => {
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "MONTHS-REGRESSION", name: "Bulan kosong" });
    const projectId = project.body.data.id as string;
    const catalog = await request(app)
      .post(`/api/projects/${projectId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Pemasukan bulan", type: "INCOME" });
    const catalogId = catalog.body.data.id as string;

    for (const [date, amount] of [
      ["2026-01-05", "10.00"],
      ["2026-03-05", "20.00"],
    ] as const) {
      const created = await request(app)
        .post("/api/transactions")
        .set("Cookie", cookie)
        .send({
          projectId,
          catalogId,
          type: "INCOME",
          transactionDate: date,
          amount,
          description: `Transaksi ${date}`,
        });
      expect(created.status).toBe(201);
    }

    const monthly = await request(app)
      .get(`/api/reports/monthly?projectId=${projectId}&from=2026-01-01&to=2026-03-31`)
      .set("Cookie", cookie);
    expect(monthly.status).toBe(200);
    expect(monthly.body.data.map((point: { month: string }) => point.month)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
    expect(monthly.body.data[1]).toMatchObject({
      totalIncome: "0.00",
      totalExpense: "0.00",
      balance: "0.00",
      transactionCount: 0,
    });
  });

  it("paginates deterministically when sort values repeat", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const created = await request(app)
        .post("/api/projects")
        .set("Cookie", cookie)
        .send({ code: `PAGE-REGRESSION-${index}`, name: "Nama sama" });
      expect(created.status).toBe(201);
      ids.push(created.body.data.id);
    }

    const params = "search=Nama sama&sortBy=name&sortOrder=asc&limit=2";
    const first = await request(app)
      .get(`/api/projects?${params}&page=1`)
      .set("Cookie", cookie);
    const second = await request(app)
      .get(`/api/projects?${params}&page=2`)
      .set("Cookie", cookie);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const visible = [
      ...first.body.data.map((item: { id: string }) => item.id),
      ...second.body.data.map((item: { id: string }) => item.id),
    ];
    expect(new Set(visible).size).toBe(visible.length);
    expect(visible).toHaveLength(3);
  });

  it("rejects mismatched or unknown export filters", async () => {
    const projectA = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "EXPORT-A", name: "Ekspor A" });
    const projectB = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "EXPORT-B", name: "Ekspor B" });
    const foreignCatalog = await request(app)
      .post(`/api/projects/${projectB.body.data.id}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Katalog B", type: "INCOME" });

    const mismatch = await request(app)
      .get(
        `/api/reports/export?projectId=${projectA.body.data.id}&catalogId=${foreignCatalog.body.data.id}`,
      )
      .set("Cookie", cookie);
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.message).toContain("Katalog tidak sesuai");

    const unknown = await request(app)
      .get("/api/reports/export?projectId=unknown-project")
      .set("Cookie", cookie);
    expect(unknown.status).toBe(404);
  });

  it("accepts multipart fields with attachments disabled and can clear an attachment", async () => {
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "FORM-REGRESSION", name: "Form multipart" });
    const projectId = project.body.data.id as string;
    const catalog = await request(app)
      .post(`/api/projects/${projectId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Katalog form", type: "INCOME" });
    const catalogId = catalog.body.data.id as string;

    const created = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .field("projectId", projectId)
      .field("catalogId", catalogId)
      .field("type", "INCOME")
      .field("transactionDate", "2026-04-01")
      .field("amount", "10.25")
      .field("description", "Transaksi multipart");
    expect(created.status).toBe(201);

    const cleared = await request(app)
      .put(`/api/transactions/${created.body.data.id}`)
      .set("Cookie", cookie)
      .field("clearAttachment", "true");
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.attachmentPath).toBeNull();
  });

  it("invalidates the session on logout", async () => {
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookie)).status).toBe(200);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(401);
  });
});
