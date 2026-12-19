import fs from "node:fs";
import bcrypt from "bcryptjs";
import request from "supertest";
import type { Response as SuperAgentResponse } from "superagent";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

  it("blocks expenses when the project balance is zero or insufficient", async () => {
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
    expect(blockedOverBalance.body.error.message).toContain("melebihi saldo proyek");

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

  it("invalidates the session on logout", async () => {
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookie)).status).toBe(200);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(401);
  });
});
