import fs from "node:fs";
import bcrypt from "bcryptjs";
import * as ExcelJS from "exceljs";
import request from "supertest";
import type { Response as SuperAgentResponse } from "superagent";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";
import { uploadDirectory } from "../src/config/storage";

const app = createApp();
const email = "integration-admin@example.test";
const password = "integration-password-123";
let cookie = "";

function parseBinary(
  res: SuperAgentResponse,
  callback: (error: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}

async function cleanDatabase() {
  await prisma.session.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.catalog.deleteMany();
  await prisma.project.deleteMany();
  await prisma.saldo.deleteMany();
  await prisma.admin.deleteMany();
}

beforeAll(async () => {
  await cleanDatabase();
  await prisma.admin.create({
    data: { email, passwordHash: await bcrypt.hash(password, 4) },
  });
});

// The stored fund balance is shared by every project, so each test starts from
// zero instead of inheriting the previous test's ledger effect.
beforeEach(async () => {
  await prisma.saldo.updateMany({ data: { balance: 0 } });
});

afterAll(async () => {
  await cleanDatabase();
  fs.rmSync(uploadDirectory, { recursive: true, force: true });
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

  it("tracks the stored saldo balance through transactions and fund mutations", async () => {
    const saldo = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "FUND-A", name: "Dana A", balance: "1000.00" });
    expect(saldo.status).toBe(201);
    expect(saldo.body.data.balance).toBe("1000.00");
    const saldoId = saldo.body.data.id as string;

    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "FUND-PROJECT", name: "Proyek Dana", saldoId });
    expect(project.status).toBe(201);
    expect(project.body.data.saldoId).toBe(saldoId);
    const projectId = project.body.data.id as string;

    const expense = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        type: "EXPENSE",
        transactionDate: "2026-03-01",
        amount: "250.50",
        description: "Belanja",
      });
    expect(expense.status).toBe(201);

    let fund = await request(app).get(`/api/saldos/${saldoId}`).set("Cookie", cookie);
    expect(fund.body.data.balance).toBe("749.50");

    const income = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        type: "INCOME",
        transactionDate: "2026-03-02",
        amount: "100.25",
        description: "Masuk",
      });
    expect(income.status).toBe(201);

    // Editing the amount moves the fund by the difference only.
    const edited = await request(app)
      .put(`/api/transactions/${expense.body.data.id}`)
      .set("Cookie", cookie)
      .send({ amount: "200.00" });
    expect(edited.status).toBe(200);

    // Deleting reverses the stored effect.
    const removed = await request(app)
      .delete(`/api/transactions/${income.body.data.id}`)
      .set("Cookie", cookie);
    expect(removed.status).toBe(200);

    fund = await request(app).get(`/api/saldos/${saldoId}`).set("Cookie", cookie);
    expect(fund.body.data.balance).toBe("800.00");

    const topup = await request(app)
      .post(`/api/saldos/${saldoId}/funds`)
      .set("Cookie", cookie)
      .send({ amount: "50.00" });
    expect(topup.status).toBe(200);
    expect(topup.body.data.balance).toBe("850.00");

    const withdraw = await request(app)
      .post(`/api/saldos/${saldoId}/funds`)
      .set("Cookie", cookie)
      .send({ amount: "50.00", direction: "OUT" });
    expect(withdraw.status).toBe(200);
    expect(withdraw.body.data.balance).toBe("800.00");

    const blockedWithdraw = await request(app)
      .post(`/api/saldos/${saldoId}/funds`)
      .set("Cookie", cookie)
      .send({ amount: "999999.00", direction: "OUT" });
    expect(blockedWithdraw.status).toBe(409);

    const blockedDelete = await request(app)
      .delete(`/api/saldos/${saldoId}`)
      .set("Cookie", cookie);
    expect(blockedDelete.status).toBe(409);
  });

  it("blocks transactions when the fund balance is zero or insufficient", async () => {
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "INCOME-FIRST", name: "Aturan Saldo Proyek" });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id as string;

    const blockedAtZero = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-01",
        amount: "10.00",
        description: "Pengeluaran saat saldo nol",
      });
    expect(blockedAtZero.status).toBe(409);
    expect(blockedAtZero.body.error.message).toContain("Rp 0,00");

    const income = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-01-02",
        amount: "100.00",
        description: "Pemasukan pertama",
      });
    expect(income.status).toBe(201);

    const expense = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-03",
        amount: "60.00",
        description: "Pengeluaran dalam batas",
      });
    expect(expense.status).toBe(201);
    const expenseId = expense.body.data.id as string;

    const blockedOverBalance = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-04",
        amount: "50.00",
        description: "Pengeluaran melebihi saldo",
      });
    expect(blockedOverBalance.status).toBe(409);
    expect(blockedOverBalance.body.error.message).toContain("melebihi dana saldo");

    const blockedIncrease = await request(app)
      .put(`/api/transactions/${expenseId}`)
      .set("Cookie", cookie)
      .send({ amount: "110.00" });
    expect(blockedIncrease.status).toBe(409);

    const reduced = await request(app)
      .put(`/api/transactions/${expenseId}`)
      .set("Cookie", cookie)
      .send({ amount: "50.00" });
    expect(reduced.status).toBe(200);

    const spendToZero = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-05",
        amount: "50.00",
        description: "Menghabiskan saldo",
      });
    expect(spendToZero.status).toBe(201);

    const blockedNewExpenseAtZero = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-06",
        amount: "1.00",
        description: "Saldo sudah nol",
      });
    expect(blockedNewExpenseAtZero.status).toBe(409);
    expect(blockedNewExpenseAtZero.body.error.message).toContain("Rp 0,00");

    const editMetadata = await request(app)
      .put(`/api/transactions/${expenseId}`)
      .set("Cookie", cookie)
      .send({ description: "Ubah keterangan saat saldo nol" });
    expect(editMetadata.status).toBe(200);

    const blockedIncreaseAtZero = await request(app)
      .put(`/api/transactions/${expenseId}`)
      .set("Cookie", cookie)
      .send({ amount: "51.00" });
    expect(blockedIncreaseAtZero.status).toBe(409);

    // Legacy negative balances may be edited without worsening the deficit.
    const legacy = await prisma.transaction.create({
      data: {
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: new Date("2026-01-07T00:00:00Z"),
        amount: "5.00",
        description: "Defisit lama",
      },
    });
    // Mirror the legacy row in the stored fund so the deficit is consistent.
    await prisma.saldo.update({
      where: { id: project.body.data.saldoId },
      data: { balance: { decrement: "5.00" } },
    });
    const legacyMetadata = await request(app)
      .put(`/api/transactions/${legacy.id}`)
      .set("Cookie", cookie)
      .send({ description: "Ubah keterangan defisit lama" });
    expect(legacyMetadata.status).toBe(200);

    const legacyBlocked = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2026-01-08",
        amount: "1.00",
        description: "Tidak boleh menambah defisit",
      });
    expect(legacyBlocked.status).toBe(409);
    expect(legacyBlocked.body.error.message).toContain("minus Rp");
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

    const projectDetail = await request(app)
      .get(`/api/projects/${projectId}`)
      .set("Cookie", cookie);
    expect(projectDetail.status).toBe(200);
    expect(projectDetail.body.data.recentTransactions).toHaveLength(2);
    for (const item of projectDetail.body.data.recentTransactions) {
      expect(item.createdAt).toEqual(expect.any(String));
      expect(new Date(item.createdAt).toISOString()).toBe(item.createdAt);
    }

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

  it("accepts multipart fields and can clear an attachment", async () => {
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

  it("stores multiple attachments per transaction and supports preview, download, replace, and clear", async () => {
    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "ATTACH-MULTI", name: "Transaksi Multi Lampiran" });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id as string;

    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
    ]);
    const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n", "utf8");

    const created = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .field("projectId", projectId)
      .field("catalogId", "")
      .field("type", "INCOME")
      .field("transactionDate", "2026-05-01")
      .field("amount", "25.50")
      .field("description", "Transaksi dua lampiran")
      .attach("attachments", pngBytes, {
        filename: "nota-1.png",
        contentType: "image/png",
      })
      .attach("attachments", pdfBytes, {
        filename: "nota-2.pdf",
        contentType: "application/pdf",
      });
    expect(created.status).toBe(201);
    expect(created.body.data.hasAttachment).toBe(true);
    expect(created.body.data.attachments).toHaveLength(2);
    const attachmentList = created.body.data.attachments as Array<{
      id: string;
      fileName: string;
      contentType: string;
      size: number;
      legacy: boolean;
    }>;
    expect(attachmentList.map((attachment) => attachment.fileName).sort()).toEqual([
      "nota-1.png",
      "nota-2.pdf",
    ]);
    expect(attachmentList.every((attachment) => !attachment.legacy)).toBe(true);
    const transactionId = created.body.data.id as string;

    const listed = await request(app)
      .get(`/api/transactions?projectId=${projectId}`)
      .set("Cookie", cookie);
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].attachments).toHaveLength(2);
    expect(listed.body.data[0].hasAttachment).toBe(true);

    const imageAttachment = attachmentList.find(
      (attachment) => attachment.fileName === "nota-1.png",
    )!;
    const pdfAttachment = attachmentList.find(
      (attachment) => attachment.fileName === "nota-2.pdf",
    )!;
    expect(imageAttachment.size).toBe(pngBytes.length);
    expect(imageAttachment.contentType).toBe("image/png");
    expect(pdfAttachment.size).toBe(pdfBytes.length);
    expect(pdfAttachment.contentType).toBe("application/pdf");

    const imageDownload = await request(app)
      .get(`/api/transactions/${transactionId}/attachments/${imageAttachment.id}`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(imageDownload.status).toBe(200);
    expect(imageDownload.headers["content-type"]).toContain("image/png");
    expect(imageDownload.headers["content-disposition"]).toBe(
      "attachment; filename*=UTF-8''nota-1.png",
    );
    expect(imageDownload.body).toEqual(pngBytes);

    const imagePreview = await request(app)
      .get(`/api/transactions/${transactionId}/attachments/${imageAttachment.id}?preview=1`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(imagePreview.status).toBe(200);
    expect(imagePreview.headers["content-type"]).toContain("image/png");
    expect(imagePreview.headers["content-disposition"]).toBe(
      "inline; filename*=UTF-8''nota-1.png",
    );
    expect(imagePreview.body).toEqual(pngBytes);

    const pdfPreview = await request(app)
      .get(`/api/transactions/${transactionId}/attachments/${pdfAttachment.id}?preview=true`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(pdfPreview.status).toBe(200);
    expect(pdfPreview.headers["content-type"]).toContain("application/pdf");
    expect(pdfPreview.headers["content-disposition"]).toMatch(/^inline;/);
    expect(pdfPreview.body).toEqual(pdfBytes);

    const metadataUpdate = await request(app)
      .put(`/api/transactions/${transactionId}`)
      .set("Cookie", cookie)
      .send({ description: "Diubah tanpa mengganti lampiran" });
    expect(metadataUpdate.status).toBe(200);
    expect(metadataUpdate.body.data.attachments).toHaveLength(2);

    const replacementPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xaa, 0xbb, 0xcc, 0xdd,
    ]);
    const replacementPdf = Buffer.from("%PDF-1.7\nlampiran pengganti\n", "utf8");
    const replaced = await request(app)
      .put(`/api/transactions/${transactionId}`)
      .set("Cookie", cookie)
      .field("description", "Diganti dua lampiran baru")
      .attach("attachments", replacementPng, {
        filename: "pengganti-1.png",
        contentType: "image/png",
      })
      .attach("attachments", replacementPdf, {
        filename: "pengganti-2.pdf",
        contentType: "application/pdf",
      });
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.attachments).toHaveLength(2);
    const replacedList = replaced.body.data.attachments as Array<{
      id: string;
      fileName: string;
    }>;
    expect(replacedList.map((attachment) => attachment.fileName).sort()).toEqual([
      "pengganti-1.png",
      "pengganti-2.pdf",
    ]);
    expect(replacedList.map((attachment) => attachment.id)).not.toContain(
      imageAttachment.id,
    );

    const oldAttachment = await request(app)
      .get(`/api/transactions/${transactionId}/attachments/${imageAttachment.id}`)
      .set("Cookie", cookie);
    expect(oldAttachment.status).toBe(404);

    const replacementPreview = await request(app)
      .get(`/api/transactions/${transactionId}/attachments/${replacedList[0]!.id}?preview=1`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    const expectedReplacement = replacedList[0]!.fileName.endsWith(".png")
      ? replacementPng
      : replacementPdf;
    expect(replacementPreview.status).toBe(200);
    expect(replacementPreview.headers["content-disposition"]).toMatch(/^inline;/);
    expect(replacementPreview.body).toEqual(expectedReplacement);

    const cleared = await request(app)
      .put(`/api/transactions/${transactionId}`)
      .set("Cookie", cookie)
      .field("clearAttachment", "true");
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.hasAttachment).toBe(false);
    expect(cleared.body.data.attachments).toHaveLength(0);
    expect(cleared.body.data.attachmentPath).toBeNull();
    const removedFile = await request(app)
      .get(`/api/transactions/${transactionId}/attachments/${replacedList[0]!.id}`)
      .set("Cookie", cookie);
    expect(removedFile.status).toBe(404);
  });

  it("records a transfer as expense on the source and income on the destination", async () => {
    const saldo = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "XFER-SALDO", name: "Saldo Transfer" });
    expect(saldo.status).toBe(201);
    const saldoId = saldo.body.data.id as string;

    const ch = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "XFER-CH", name: "PROYEK CH", saldoId });
    const gb = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "XFER-GB", name: "PROYEK GB", saldoId });
    expect(ch.status).toBe(201);
    expect(gb.status).toBe(201);
    const chId = ch.body.data.id as string;
    const gbId = gb.body.data.id as string;

    const income = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId: chId,
        catalogId: null,
        type: "INCOME",
        transactionDate: "2026-04-01",
        amount: "100000000.00",
        description: "Pemasukan dari CH",
      });
    expect(income.status).toBe(201);

    const transfer = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: chId,
        toProjectId: gbId,
        transactionDate: "2026-04-02",
        amount: "50000000.00",
        description: "Dana proyek GB",
      });
    expect(transfer.status).toBe(201);
    expect(transfer.body.data.expense).toMatchObject({
      projectId: chId,
      type: "EXPENSE",
      amount: "50000000.00",
      description: "Transfer ke PROYEK GB — Dana proyek GB",
      saldoId,
      saldoName: "Saldo Transfer",
    });
    expect(transfer.body.data.income).toMatchObject({
      projectId: gbId,
      type: "INCOME",
      amount: "50000000.00",
      description: "Transfer dari PROYEK CH — Dana proyek GB",
      saldoId,
    });
    const transferGroupId = transfer.body.data.expense.transferGroupId as string;
    expect(transferGroupId).toEqual(expect.any(String));
    expect(transfer.body.data.income.transferGroupId).toBe(transferGroupId);

    const fund = await request(app).get(`/api/saldos/${saldoId}`).set("Cookie", cookie);
    expect(fund.body.data.balance).toBe("100000000.00");
    const fundProjects = fund.body.data.projects as Array<{
      name: string;
      balance: string;
      transactionCount: number;
    }>;
    expect(fundProjects.find((project) => project.name === "PROYEK CH")).toMatchObject({
      balance: "50000000.00",
      transactionCount: 2,
    });
    expect(fundProjects.find((project) => project.name === "PROYEK GB")).toMatchObject({
      balance: "50000000.00",
      transactionCount: 1,
    });

    const chDetail = await request(app).get(`/api/projects/${chId}`).set("Cookie", cookie);
    expect(chDetail.body.data.summary).toMatchObject({
      totalIncome: "100000000.00",
      totalExpense: "50000000.00",
      balance: "50000000.00",
    });
    const gbDetail = await request(app).get(`/api/projects/${gbId}`).set("Cookie", cookie);
    expect(gbDetail.body.data.summary).toMatchObject({
      totalIncome: "50000000.00",
      totalExpense: "0.00",
      balance: "50000000.00",
    });

    const sameProject = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: chId,
        toProjectId: chId,
        transactionDate: "2026-04-03",
        amount: "1.00",
      });
    expect(sameProject.status).toBe(400);
  });

  it("moves funds between different saldos and blocks insufficient transfers atomically", async () => {
    const source = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "XFER-SRC", name: "Saldo Sumber", balance: "500.00" });
    const destination = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "XFER-DST", name: "Saldo Tujuan" });
    expect(source.status).toBe(201);
    expect(destination.status).toBe(201);
    const sourceId = source.body.data.id as string;
    const destinationId = destination.body.data.id as string;

    const fromProject = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "XFER-FROM", name: "Proyek Sumber", saldoId: sourceId });
    const toProject = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "XFER-TO", name: "Proyek Tujuan", saldoId: destinationId });
    expect(fromProject.status).toBe(201);
    expect(toProject.status).toBe(201);

    const moved = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: fromProject.body.data.id,
        toProjectId: toProject.body.data.id,
        transactionDate: "2026-04-04",
        amount: "125.50",
      });
    expect(moved.status).toBe(201);
    expect(moved.body.data.expense.description).toBe("Transfer ke Proyek Tujuan");
    expect(moved.body.data.income.description).toBe("Transfer dari Proyek Sumber");

    let sourceFund = await request(app).get(`/api/saldos/${sourceId}`).set("Cookie", cookie);
    let destinationFund = await request(app)
      .get(`/api/saldos/${destinationId}`)
      .set("Cookie", cookie);
    expect(sourceFund.body.data.balance).toBe("374.50");
    expect(destinationFund.body.data.balance).toBe("125.50");

    const blocked = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: fromProject.body.data.id,
        toProjectId: toProject.body.data.id,
        transactionDate: "2026-04-05",
        amount: "400.00",
      });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain("melebihi dana saldo");

    sourceFund = await request(app).get(`/api/saldos/${sourceId}`).set("Cookie", cookie);
    destinationFund = await request(app)
      .get(`/api/saldos/${destinationId}`)
      .set("Cookie", cookie);
    expect(sourceFund.body.data.balance).toBe("374.50");
    expect(destinationFund.body.data.balance).toBe("125.50");
    const pairCount = await prisma.transaction.count({
      where: {
        projectId: { in: [fromProject.body.data.id, toProject.body.data.id] },
      },
    });
    expect(pairCount).toBe(2);

    const flowFrom = await request(app)
      .get(`/api/reports/fund-flow?projectId=${fromProject.body.data.id}`)
      .set("Cookie", cookie);
    expect(flowFrom.status).toBe(200);
    expect(flowFrom.body.data.summary).toMatchObject({
      externalIncome: "0.00",
      externalExpense: "0.00",
      transferIn: "0.00",
      transferOut: "125.50",
      transferCount: 1,
      transferTotal: "125.50",
      netFlow: "-125.50",
    });
    expect(flowFrom.body.data.transfers[0]).toMatchObject({
      amount: "125.50",
      description: "",
      sameSaldo: false,
      from: { projectId: fromProject.body.data.id, saldoId: sourceId },
      to: { projectId: toProject.body.data.id, saldoId: destinationId },
    });

    const flowTo = await request(app)
      .get(`/api/reports/fund-flow?projectId=${toProject.body.data.id}`)
      .set("Cookie", cookie);
    expect(flowTo.body.data.summary).toMatchObject({
      externalIncome: "0.00",
      externalExpense: "0.00",
      transferIn: "125.50",
      transferOut: "0.00",
      netFlow: "125.50",
    });
  });

  it("reports clear fund flow separating external transactions from paired transfers", async () => {
    const saldo = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "FLOW-SALDO", name: "Saldo Alur" });
    expect(saldo.status).toBe(201);
    const saldoId = saldo.body.data.id as string;

    const ch = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "FLOW-CH", name: "FLOW CH", saldoId });
    const gb = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "FLOW-GB", name: "FLOW GB", saldoId });
    expect(ch.status).toBe(201);
    expect(gb.status).toBe(201);
    const chId = ch.body.data.id as string;
    const gbId = gb.body.data.id as string;

    const seed = [
      {
        projectId: chId,
        type: "INCOME",
        transactionDate: "2031-01-05",
        amount: "100000000.00",
        description: "Pemasukan dari CH",
      },
      {
        projectId: chId,
        type: "EXPENSE",
        transactionDate: "2031-01-06",
        amount: "10000000.00",
        description: "Biaya operasional",
      },
      {
        // Description starts with "Transfer ke" but it has no transferGroupId,
        // so it must stay an ordinary external expense.
        projectId: chId,
        type: "EXPENSE",
        transactionDate: "2031-01-08",
        amount: "5000000.00",
        description: "Transfer ke PROYEK GB",
      },
    ];
    for (const item of seed) {
      const created = await request(app)
        .post("/api/transactions")
        .set("Cookie", cookie)
        .send({ ...item, catalogId: null });
      expect(created.status).toBe(201);
    }

    const transfer = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: chId,
        toProjectId: gbId,
        transactionDate: "2031-01-07",
        amount: "50000000.00",
        description: "Dana proyek GB",
      });
    expect(transfer.status).toBe(201);

    const range = "from=2031-01-01&to=2031-12-31";
    const all = await request(app)
      .get(`/api/reports/fund-flow?${range}`)
      .set("Cookie", cookie);
    expect(all.status).toBe(200);
    expect(all.body.data.summary).toMatchObject({
      externalIncome: "100000000.00",
      externalExpense: "15000000.00",
      transferIn: "50000000.00",
      transferOut: "50000000.00",
      transferCount: 1,
      transferTotal: "50000000.00",
      netFlow: "85000000.00",
    });
    expect(all.body.data.transfers).toHaveLength(1);
    expect(all.body.data.transfers[0]).toMatchObject({
      transactionDate: "2031-01-07",
      amount: "50000000.00",
      description: "Dana proyek GB",
      sameSaldo: true,
      from: {
        projectId: chId,
        projectCode: "FLOW-CH",
        projectName: "FLOW CH",
        saldoId,
        saldoCode: "FLOW-SALDO",
        saldoName: "Saldo Alur",
      },
      to: {
        projectId: gbId,
        projectCode: "FLOW-GB",
        projectName: "FLOW GB",
        saldoId,
        saldoCode: "FLOW-SALDO",
        saldoName: "Saldo Alur",
      },
    });
    expect(all.body.data.saldos).toEqual([
      {
        saldoId,
        saldoCode: "FLOW-SALDO",
        saldoName: "Saldo Alur",
        externalIncome: "100000000.00",
        externalExpense: "15000000.00",
        transferIn: "50000000.00",
        transferOut: "50000000.00",
        netFlow: "85000000.00",
      },
    ]);

    const chFlow = await request(app)
      .get(`/api/reports/fund-flow?projectId=${chId}&${range}`)
      .set("Cookie", cookie);
    expect(chFlow.status).toBe(200);
    expect(chFlow.body.data.summary).toMatchObject({
      externalIncome: "100000000.00",
      externalExpense: "15000000.00",
      transferIn: "0.00",
      transferOut: "50000000.00",
      transferCount: 1,
      transferTotal: "50000000.00",
      netFlow: "35000000.00",
    });
    // The counterpart outside the project filter is still shown for context.
    expect(chFlow.body.data.transfers[0].to.projectId).toBe(gbId);
    expect(chFlow.body.data.saldos).toEqual([
      {
        saldoId,
        saldoCode: "FLOW-SALDO",
        saldoName: "Saldo Alur",
        externalIncome: "100000000.00",
        externalExpense: "15000000.00",
        transferIn: "0.00",
        transferOut: "50000000.00",
        netFlow: "35000000.00",
      },
    ]);

    const chSummary = await request(app)
      .get(`/api/reports/summary?projectId=${chId}&${range}`)
      .set("Cookie", cookie);
    expect(chSummary.status).toBe(200);
    expect(chSummary.body.data.balance).toBe("35000000.00");
    expect(chFlow.body.data.summary.netFlow).toBe(chSummary.body.data.balance);

    const gbFlow = await request(app)
      .get(`/api/reports/fund-flow?projectId=${gbId}&${range}`)
      .set("Cookie", cookie);
    expect(gbFlow.body.data.summary).toMatchObject({
      externalIncome: "0.00",
      externalExpense: "0.00",
      transferIn: "50000000.00",
      transferOut: "0.00",
      netFlow: "50000000.00",
    });
    expect(gbFlow.body.data.transfers[0].from.projectId).toBe(chId);

    const empty = await request(app)
      .get("/api/reports/fund-flow?from=2032-01-01&to=2032-12-31")
      .set("Cookie", cookie);
    expect(empty.status).toBe(200);
    expect(empty.body.data).toMatchObject({
      transfers: [],
      saldos: [],
      summary: {
        externalIncome: "0.00",
        externalExpense: "0.00",
        transferIn: "0.00",
        transferOut: "0.00",
        transferCount: 0,
        transferTotal: "0.00",
        netFlow: "0.00",
      },
    });

    const badFilter = await request(app)
      .get("/api/reports/fund-flow?from=2031-12-31&to=2031-01-01")
      .set("Cookie", cookie);
    expect(badFilter.status).toBe(400);
    const badProject = await request(app)
      .get("/api/reports/fund-flow?projectId=not-a-uuid")
      .set("Cookie", cookie);
    expect(badProject.status).toBe(404);
  });

  it("allows a same-saldo transfer even when the shared fund has no available cash", async () => {
    const saldo = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "SAME-ZERO-SALDO", name: "Saldo Nol" });
    expect(saldo.status).toBe(201);
    const saldoId = saldo.body.data.id as string;
    expect(saldo.body.data.balance).toBe("0.00");

    const from = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "SAME-ZERO-A", name: "Proyek Asal Nol", saldoId });
    const to = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "SAME-ZERO-B", name: "Proyek Tujuan Nol", saldoId });
    expect(from.status).toBe(201);
    expect(to.status).toBe(201);
    const fromId = from.body.data.id as string;
    const toId = to.body.data.id as string;

    const transfer = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: fromId,
        toProjectId: toId,
        transactionDate: "2033-02-01",
        amount: "75.25",
        description: "Pindah internal",
      });
    expect(transfer.status).toBe(201);
    expect(transfer.body.data.expense.transferGroupId).toBe(
      transfer.body.data.income.transferGroupId,
    );
    expect(transfer.body.data.expense.description).toBe(
      "Transfer ke Proyek Tujuan Nol — Pindah internal",
    );
    expect(transfer.body.data.income.description).toBe(
      "Transfer dari Proyek Asal Nol — Pindah internal",
    );

    const fund = await request(app).get(`/api/saldos/${saldoId}`).set("Cookie", cookie);
    expect(fund.body.data.balance).toBe("0.00");
    const fromProject = await request(app).get(`/api/projects/${fromId}`).set("Cookie", cookie);
    expect(fromProject.body.data.summary).toMatchObject({
      totalIncome: "0.00",
      totalExpense: "75.25",
      balance: "-75.25",
    });
    const toProject = await request(app).get(`/api/projects/${toId}`).set("Cookie", cookie);
    expect(toProject.body.data.summary).toMatchObject({
      totalIncome: "75.25",
      totalExpense: "0.00",
      balance: "75.25",
    });

    const flow = await request(app)
      .get("/api/reports/fund-flow?from=2033-02-01&to=2033-02-28")
      .set("Cookie", cookie);
    expect(flow.status).toBe(200);
    expect(flow.body.data.summary).toMatchObject({
      externalIncome: "0.00",
      externalExpense: "0.00",
      transferIn: "75.25",
      transferOut: "75.25",
      transferCount: 1,
      transferTotal: "75.25",
      netFlow: "0.00",
    });
    expect(flow.body.data.transfers).toHaveLength(1);
    expect(flow.body.data.transfers[0]).toMatchObject({
      amount: "75.25",
      description: "Pindah internal",
      sameSaldo: true,
      from: { projectId: fromId, saldoId },
      to: { projectId: toId, saldoId },
    });
    expect(flow.body.data.saldos).toEqual([
      {
        saldoId,
        saldoCode: "SAME-ZERO-SALDO",
        saldoName: "Saldo Nol",
        externalIncome: "0.00",
        externalExpense: "0.00",
        transferIn: "75.25",
        transferOut: "75.25",
        netFlow: "0.00",
      },
    ]);
  });

  it("keeps a transfer note after both projects are renamed", async () => {
    const saldo = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "NOTE-SALDO", name: "Saldo Catatan", balance: "100.00" });
    expect(saldo.status).toBe(201);
    const saldoId = saldo.body.data.id as string;

    const from = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "NOTE-A", name: "Proyek Asal Lama", saldoId });
    const to = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "NOTE-B", name: "Proyek Tujuan Lama", saldoId });
    expect(from.status).toBe(201);
    expect(to.status).toBe(201);
    const fromId = from.body.data.id as string;
    const toId = to.body.data.id as string;

    const transfer = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: fromId,
        toProjectId: toId,
        transactionDate: "2034-03-01",
        amount: "25.00",
        description: "Dana bersama",
      });
    expect(transfer.status).toBe(201);

    const renameFrom = await request(app)
      .put(`/api/projects/${fromId}`)
      .set("Cookie", cookie)
      .send({ name: "Proyek Asal Baru" });
    const renameTo = await request(app)
      .put(`/api/projects/${toId}`)
      .set("Cookie", cookie)
      .send({ name: "Proyek Tujuan Baru" });
    expect(renameFrom.status).toBe(200);
    expect(renameTo.status).toBe(200);

    const flow = await request(app)
      .get("/api/reports/fund-flow?from=2034-03-01&to=2034-03-31")
      .set("Cookie", cookie);
    expect(flow.status).toBe(200);
    expect(flow.body.data.transfers).toHaveLength(1);
    expect(flow.body.data.transfers[0]).toMatchObject({
      amount: "25.00",
      description: "Dana bersama",
      from: { projectId: fromId, projectName: "Proyek Asal Baru" },
      to: { projectId: toId, projectName: "Proyek Tujuan Baru" },
    });
  });

  it("keeps the stored fund correct when an edit and delete race on the same transaction", async () => {
    const saldo = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "RACE-DEL-SALDO", name: "Saldo Race Hapus", balance: "100.00" });
    expect(saldo.status).toBe(201);
    const saldoId = saldo.body.data.id as string;

    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "RACE-DEL-PROJECT", name: "Proyek Race Hapus", saldoId });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id as string;

    const expense = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2035-03-01",
        amount: "40.00",
        description: "Belanja race",
      });
    expect(expense.status).toBe(201);
    const transactionId = expense.body.data.id as string;

    const [editResponse, deleteResponse] = await Promise.all([
      request(app)
        .put(`/api/transactions/${transactionId}`)
        .set("Cookie", cookie)
        .send({ amount: "70.00" }),
      request(app).delete(`/api/transactions/${transactionId}`).set("Cookie", cookie),
    ]);
    expect(deleteResponse.status).toBe(200);
    expect([200, 404]).toContain(editResponse.status);

    const fund = await request(app).get(`/api/saldos/${saldoId}`).set("Cookie", cookie);
    expect(fund.body.data.balance).toBe("100.00");
    const projectAfter = await request(app)
      .get(`/api/projects/${projectId}`)
      .set("Cookie", cookie);
    expect(projectAfter.body.data.summary).toMatchObject({
      totalIncome: "0.00",
      totalExpense: "0.00",
      balance: "0.00",
      transactionCount: 0,
    });
  });

  it("serializes moving an empty project with concurrent transaction creation", async () => {
    const saldoA = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "RACE-MOVE-A", name: "Saldo Pindah A" });
    const saldoB = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "RACE-MOVE-B", name: "Saldo Pindah B" });
    expect(saldoA.status).toBe(201);
    expect(saldoB.status).toBe(201);
    const saldoAId = saldoA.body.data.id as string;
    const saldoBId = saldoB.body.data.id as string;

    const project = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "RACE-MOVE-PROJECT", name: "Proyek Pindah Race", saldoId: saldoAId });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id as string;

    const [moveResponse, createResponse] = await Promise.all([
      request(app)
        .put(`/api/projects/${projectId}`)
        .set("Cookie", cookie)
        .send({ saldoId: saldoBId }),
      request(app)
        .post("/api/transactions")
        .set("Cookie", cookie)
        .send({
          projectId,
          catalogId: null,
          type: "INCOME",
          transactionDate: "2035-04-01",
          amount: "100.00",
          description: "Pemasukan race pindah",
        }),
    ]);
    expect(createResponse.status).toBe(201);
    expect([200, 409]).toContain(moveResponse.status);

    const projectAfter = await request(app)
      .get(`/api/projects/${projectId}`)
      .set("Cookie", cookie);
    const finalSaldoId = projectAfter.body.data.saldoId as string;
    const fundA = await request(app).get(`/api/saldos/${saldoAId}`).set("Cookie", cookie);
    const fundB = await request(app).get(`/api/saldos/${saldoBId}`).set("Cookie", cookie);
    if (moveResponse.status === 200) {
      expect(finalSaldoId).toBe(saldoBId);
      expect(fundA.body.data.balance).toBe("0.00");
      expect(fundB.body.data.balance).toBe("100.00");
    } else {
      expect(finalSaldoId).toBe(saldoAId);
      expect(fundA.body.data.balance).toBe("100.00");
      expect(fundB.body.data.balance).toBe("0.00");
    }
  });

  it("filters all reports and exports by saldo without truncating the catalog breakdown", async () => {
    const range = "from=2036-01-01&to=2036-01-31";
    const saldoA = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "REP-SALDO-A", name: "Saldo Laporan A", balance: "1000.00" });
    const saldoB = await request(app)
      .post("/api/saldos")
      .set("Cookie", cookie)
      .send({ code: "REP-SALDO-B", name: "Saldo Laporan B", balance: "2000.00" });
    expect(saldoA.status).toBe(201);
    expect(saldoB.status).toBe(201);
    const saldoAId = saldoA.body.data.id as string;
    const saldoBId = saldoB.body.data.id as string;

    const projectA1 = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "REP-A1", name: "Proyek A1", saldoId: saldoAId });
    const projectA2 = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "REP-A2", name: "Proyek A2", saldoId: saldoAId });
    const projectB = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({ code: "REP-B1", name: "Proyek B1", saldoId: saldoBId });
    expect(projectA1.status).toBe(201);
    expect(projectA2.status).toBe(201);
    expect(projectB.status).toBe(201);
    const projectA1Id = projectA1.body.data.id as string;
    const projectA2Id = projectA2.body.data.id as string;
    const projectBId = projectB.body.data.id as string;

    // 12 catalogs in saldo A exceed the UI's 10-row catalog page size.
    for (let index = 1; index <= 12; index += 1) {
      const catalog = await request(app)
        .post(`/api/projects/${projectA1Id}/catalogs`)
        .set("Cookie", cookie)
        .send({ name: `Katalog A ${index}`, type: "INCOME" });
      expect(catalog.status).toBe(201);
      const income = await request(app)
        .post("/api/transactions")
        .set("Cookie", cookie)
        .send({
          projectId: projectA1Id,
          catalogId: catalog.body.data.id,
          type: "INCOME",
          transactionDate: "2036-01-10",
          amount: (9 + index).toFixed(2),
          description: `Pemasukan A ${index}`,
        });
      expect(income.status).toBe(201);
    }
    const expenseA = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId: projectA2Id,
        catalogId: null,
        type: "EXPENSE",
        transactionDate: "2036-01-11",
        amount: "26.00",
        description: "Biaya A",
      });
    expect(expenseA.status).toBe(201);

    const catalogB = await request(app)
      .post(`/api/projects/${projectBId}/catalogs`)
      .set("Cookie", cookie)
      .send({ name: "Katalog B", type: "INCOME" });
    expect(catalogB.status).toBe(201);
    const incomeB = await request(app)
      .post("/api/transactions")
      .set("Cookie", cookie)
      .send({
        projectId: projectBId,
        catalogId: catalogB.body.data.id,
        type: "INCOME",
        transactionDate: "2036-01-12",
        amount: "40.00",
        description: "Pemasukan B",
      });
    expect(incomeB.status).toBe(201);

    const transfer = await request(app)
      .post("/api/transactions/transfer")
      .set("Cookie", cookie)
      .send({
        fromProjectId: projectA1Id,
        toProjectId: projectBId,
        transactionDate: "2036-01-13",
        amount: "60.00",
        description: "Pindah A ke B",
      });
    expect(transfer.status).toBe(201);

    const summaryA = await request(app)
      .get(`/api/reports/summary?saldoId=${saldoAId}&${range}`)
      .set("Cookie", cookie);
    expect(summaryA.status).toBe(200);
    expect(summaryA.body.data).toEqual({
      totalIncome: "186.00",
      totalExpense: "86.00",
      balance: "100.00",
      transactionCount: 14,
    });

    const summaryB = await request(app)
      .get(`/api/reports/summary?saldoId=${saldoBId}&${range}`)
      .set("Cookie", cookie);
    expect(summaryB.status).toBe(200);
    expect(summaryB.body.data).toEqual({
      totalIncome: "100.00",
      totalExpense: "0.00",
      balance: "100.00",
      transactionCount: 2,
    });

    const monthlyA = await request(app)
      .get(`/api/reports/monthly?saldoId=${saldoAId}&${range}`)
      .set("Cookie", cookie);
    expect(monthlyA.status).toBe(200);
    expect(monthlyA.body.data).toEqual([
      {
        month: "2036-01",
        totalIncome: "186.00",
        totalExpense: "86.00",
        balance: "100.00",
        transactionCount: 14,
      },
    ]);

    const byProjectA = await request(app)
      .get(`/api/reports/by-project?saldoId=${saldoAId}&${range}`)
      .set("Cookie", cookie);
    expect(byProjectA.status).toBe(200);
    expect(byProjectA.body.data).toHaveLength(2);
    expect(byProjectA.body.data.map((row: { projectId: string }) => row.projectId).sort()).toEqual(
      [projectA1Id, projectA2Id].sort(),
    );
    const byProjectB = await request(app)
      .get(`/api/reports/by-project?saldoId=${saldoBId}&${range}`)
      .set("Cookie", cookie);
    expect(byProjectB.body.data).toHaveLength(1);
    expect(byProjectB.body.data[0]).toMatchObject({ projectId: projectBId, balance: "100.00" });

    const byCatalogA = await request(app)
      .get(`/api/reports/by-catalog?saldoId=${saldoAId}&${range}`)
      .set("Cookie", cookie);
    expect(byCatalogA.status).toBe(200);
    expect(byCatalogA.body.data).toHaveLength(13);
    expect(byCatalogA.body.data).toContainEqual(
      expect.objectContaining({
        name: "Tanpa katalog",
        type: "EXPENSE",
        totalAmount: "86.00",
        transactionCount: 2,
      }),
    );
    const byCatalogB = await request(app)
      .get(`/api/reports/by-catalog?saldoId=${saldoBId}&${range}`)
      .set("Cookie", cookie);
    expect(byCatalogB.status).toBe(200);
    expect(byCatalogB.body.data).toHaveLength(2);
    expect(byCatalogB.body.data.map((row: { name: string }) => row.name).sort()).toEqual([
      "Katalog B",
      "Tanpa katalog",
    ]);

    const flowA = await request(app)
      .get(`/api/reports/fund-flow?saldoId=${saldoAId}&${range}`)
      .set("Cookie", cookie);
    expect(flowA.status).toBe(200);
    expect(flowA.body.data.summary).toEqual({
      externalIncome: "186.00",
      externalExpense: "26.00",
      transferIn: "0.00",
      transferOut: "60.00",
      transferCount: 1,
      transferTotal: "60.00",
      netFlow: "100.00",
    });
    expect(flowA.body.data.saldos).toEqual([
      {
        saldoId: saldoAId,
        saldoCode: "REP-SALDO-A",
        saldoName: "Saldo Laporan A",
        externalIncome: "186.00",
        externalExpense: "26.00",
        transferIn: "0.00",
        transferOut: "60.00",
        netFlow: "100.00",
      },
    ]);
    expect(flowA.body.data.transfers).toHaveLength(1);
    expect(flowA.body.data.transfers[0]).toMatchObject({
      amount: "60.00",
      description: "Pindah A ke B",
      sameSaldo: false,
      from: { saldoId: saldoAId, projectId: projectA1Id },
      to: { saldoId: saldoBId, projectId: projectBId },
    });

    const flowB = await request(app)
      .get(`/api/reports/fund-flow?saldoId=${saldoBId}&${range}`)
      .set("Cookie", cookie);
    expect(flowB.status).toBe(200);
    expect(flowB.body.data.summary).toMatchObject({
      externalIncome: "40.00",
      externalExpense: "0.00",
      transferIn: "60.00",
      transferOut: "0.00",
      netFlow: "100.00",
    });
    expect(flowB.body.data.saldos).toHaveLength(1);
    expect(flowB.body.data.saldos[0].saldoId).toBe(saldoBId);

    // Stored fund balance includes Dana Awal; reports are derived from transactions only.
    const storedA = await request(app).get(`/api/saldos/${saldoAId}`).set("Cookie", cookie);
    expect(storedA.body.data.balance).toBe("1100.00");
    expect(flowA.body.data.summary.netFlow).toBe(summaryA.body.data.balance);

    const invalidSaldo = await request(app)
      .get(`/api/reports/summary?saldoId=not-a-uuid&${range}`)
      .set("Cookie", cookie);
    expect(invalidSaldo.status).toBe(404);
    const invalidFlowSaldo = await request(app)
      .get(`/api/reports/fund-flow?saldoId=not-a-uuid&${range}`)
      .set("Cookie", cookie);
    expect(invalidFlowSaldo.status).toBe(404);

    // Pagination parameters from the UI must never truncate Excel/PDF exports.
    const exportResponse = await request(app)
      .get(`/api/reports/export?saldoId=${saldoAId}&${range}&page=2&limit=10`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(exportResponse.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportResponse.body as Buffer);
    expect(workbook.getWorksheet("Ringkasan")?.getCell("B2").value).toBe(
      "Saldo Laporan A (REP-SALDO-A)",
    );
    expect(workbook.getWorksheet("Per Katalog")?.rowCount).toBe(
      byCatalogA.body.data.length + 1,
    );
    expect(workbook.getWorksheet("Transaksi")?.rowCount).toBe(
      summaryA.body.data.transactionCount + 2,
    );

    const pdfResponse = await request(app)
      .get(`/api/reports/export/pdf?saldoId=${saldoAId}&${range}&page=2&limit=10`)
      .set("Cookie", cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(pdfResponse.status).toBe(200);
    expect((pdfResponse.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
  });

  it("invalidates the session on logout", async () => {
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookie)).status).toBe(200);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(401);
  });
});
