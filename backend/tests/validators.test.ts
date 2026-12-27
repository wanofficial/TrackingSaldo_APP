import { describe, expect, it } from "vitest";
import { loginSchema } from "../src/validators/auth.validator";
import { fundFlowFilterSchema, reportFilterSchema } from "../src/validators/report.validator";
import {
  adjustSaldoFundsSchema,
  createSaldoSchema,
  updateSaldoSchema,
} from "../src/validators/saldo.validator";
import {
  createTransactionSchema,
  transferTransactionSchema,
  updateTransactionSchema,
} from "../src/validators/transaction.validator";

describe("reportFilterSchema", () => {
  it("accepts valid filters including saldoId and trims search text", () => {
    const result = reportFilterSchema.safeParse({
      saldoId: "saldo-1",
      projectId: "project-1",
      type: "INCOME",
      from: "2026-01-01",
      to: "2026-12-31",
      search: "  dashboard  ",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.saldoId).toBe("saldo-1");
      expect(result.data.search).toBe("dashboard");
    }
  });

  it("rejects an inverted date range", () => {
    const result = reportFilterSchema.safeParse({ from: "2026-05-01", to: "2026-01-01" });
    expect(result.success).toBe(false);
  });

  it("rejects malformed dates and unknown flow types", () => {
    expect(reportFilterSchema.safeParse({ from: "01-01-2026" }).success).toBe(false);
    expect(reportFilterSchema.safeParse({ type: "TRANSFER" }).success).toBe(false);
  });
});

describe("fundFlowFilterSchema", () => {
  it("accepts saldo, project and date filters", () => {
    const result = fundFlowFilterSchema.safeParse({
      saldoId: "saldo-1",
      projectId: "project-1",
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.saldoId).toBe("saldo-1");
  });

  it("rejects an inverted range and malformed dates", () => {
    expect(fundFlowFilterSchema.safeParse({ from: "2026-05-01", to: "2026-01-01" }).success).toBe(
      false,
    );
    expect(fundFlowFilterSchema.safeParse({ from: "01-01-2026" }).success).toBe(false);
  });

  it("ignores unknown filter keys such as type so transfer legs stay paired", () => {
    const result = fundFlowFilterSchema.safeParse({ type: "INCOME", projectId: "project-1" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ projectId: "project-1" });
    }
  });
});

describe("loginSchema", () => {
  it("normalizes email and enforces password length", () => {
    const result = loginSchema.safeParse({
      email: "  ADMIN@Example.COM ",
      password: "long-enough-password",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe("admin@example.com");

    expect(loginSchema.safeParse({ email: "admin@example.com", password: "short" }).success).toBe(
      false,
    );
  });
});

describe("transaction catalog validation", () => {
  const base = {
    projectId: "project-1",
    type: "INCOME" as const,
    transactionDate: "2026-01-01",
    amount: "100.00",
    description: "Tanpa katalog",
  };

  it("accepts a transaction without a catalog", () => {
    const result = createTransactionSchema.safeParse({ ...base, catalogId: null });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.catalogId).toBeNull();
  });

  it("normalizes an empty multipart catalog field to null", () => {
    const result = createTransactionSchema.safeParse({ ...base, catalogId: "" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.catalogId).toBeNull();
  });

  it("rejects an empty amount without throwing a DecimalError", () => {
    const result = createTransactionSchema.safeParse({ ...base, amount: "" });
    expect(result.success).toBe(false);
  });

  it("distinguishes clearing a catalog from omitting it on update", () => {
    const cleared = updateTransactionSchema.safeParse({ catalogId: null });
    expect(cleared.success).toBe(true);
    if (cleared.success) expect(cleared.data.catalogId).toBeNull();

    const omitted = updateTransactionSchema.safeParse({ amount: "200.00" });
    expect(omitted.success).toBe(true);
    if (omitted.success) expect(omitted.data.catalogId).toBeUndefined();
  });
});

describe("transfer validation", () => {
  const base = {
    fromProjectId: "project-a",
    toProjectId: "project-b",
    transactionDate: "2026-04-01",
    amount: "50000000.00",
  };

  it("accepts a transfer between two different projects", () => {
    const result = transferTransactionSchema.safeParse({
      ...base,
      description: "  Dana operasional  ",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.description).toBe("Dana operasional");
  });

  it("defaults an omitted description to an empty string", () => {
    const result = transferTransactionSchema.safeParse(base);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.description).toBe("");
  });

  it("rejects same-project transfers and invalid amounts", () => {
    expect(
      transferTransactionSchema.safeParse({ ...base, toProjectId: "project-a" }).success,
    ).toBe(false);
    expect(transferTransactionSchema.safeParse({ ...base, amount: "0" }).success).toBe(false);
    expect(transferTransactionSchema.safeParse({ ...base, amount: "-5" }).success).toBe(false);
    expect(
      transferTransactionSchema.safeParse({ ...base, amount: "1.234" }).success,
    ).toBe(false);
  });
});

describe("saldo validation", () => {
  it("accepts a saldo with optional opening funds", () => {
    expect(createSaldoSchema.safeParse({ code: "FUND-1", name: "Dana 1" }).success).toBe(true);
    expect(
      createSaldoSchema.safeParse({ code: "FUND-1", name: "Dana 1", balance: "1000.50" }).success,
    ).toBe(true);
  });

  it("rejects invalid codes and non-positive fund amounts", () => {
    expect(createSaldoSchema.safeParse({ code: "A B", name: "Dana" }).success).toBe(false);
    expect(createSaldoSchema.safeParse({ code: "FUND", name: "Dana", balance: "0" }).success).toBe(
      false,
    );
    expect(createSaldoSchema.safeParse({ code: "FUND", name: "Dana", balance: "-5" }).success).toBe(
      false,
    );
    expect(
      createSaldoSchema.safeParse({ code: "FUND", name: "Dana", balance: "1.234" }).success,
    ).toBe(false);
  });

  it("defaults the fund direction to IN and rejects an empty update", () => {
    const funds = adjustSaldoFundsSchema.safeParse({ amount: "10.00" });
    expect(funds.success).toBe(true);
    if (funds.success) expect(funds.data.direction).toBe("IN");

    expect(updateSaldoSchema.safeParse({}).success).toBe(false);
    expect(updateSaldoSchema.safeParse({ name: "Dana Baru" }).success).toBe(true);
  });
});
