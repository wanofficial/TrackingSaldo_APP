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
      .send({ code: "TEST-IN", name: "Pemasukan Test", type: "INCOME" });
    const expenseCatalog = await request(app)
      .post(`/api/projects/${projectId}/catalogs`)
      .set("Cookie", cookie)
      .send({ code: "TEST-EX", name: "Pengeluaran Test", type: "EXPENSE" });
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
  });

  it("invalidates the session on logout", async () => {
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookie)).status).toBe(200);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(401);
  });
});
