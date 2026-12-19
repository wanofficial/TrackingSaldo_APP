import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";

const app = createApp();
const email = "integration-admin@example.test";
const password = "integration-password-123";
let cookie = "";

async function cleanDatabase() {
  await prisma.session.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.catalog.deleteMany();
  await prisma.project.deleteMany();
  await prisma.admin.deleteMany();
}

beforeAll(async () => {
  await cleanDatabase();
  await prisma.admin.create({
    data: { email, passwordHash: await bcrypt.hash(password, 4) },
  });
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

  it("requires at least one income before creating or editing an expense", async () => {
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
    expect(blockedCreate.body.error.message).toContain("belum ada transaksi pemasukan");

    // Seed a legacy expense directly so the update path can be checked too.
    const legacy = await prisma.transaction.create({
      data: {
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: new Date("2026-01-02T00:00:00Z"),
        amount: "15.00",
        description: "Pengeluaran lama",
      },
    });
    const blockedUpdate = await request(app)
      .put(`/api/transactions/${legacy.id}`)
      .set("Cookie", cookie)
      .send({ description: "Dicoba diubah" });
    expect(blockedUpdate.status).toBe(409);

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

    const allowedUpdate = await request(app)
      .put(`/api/transactions/${legacy.id}`)
      .set("Cookie", cookie)
      .send({ description: "Dicoba diubah setelah ada pemasukan" });
    expect(allowedUpdate.status).toBe(200);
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
