import { describe, expect, it } from "vitest";
import { loginSchema } from "../src/validators/auth.validator";
import { reportFilterSchema } from "../src/validators/report.validator";
import {
  createTransactionSchema,
  updateTransactionSchema,
} from "../src/validators/transaction.validator";

describe("reportFilterSchema", () => {
  it("accepts valid filters and trims search text", () => {
    const result = reportFilterSchema.safeParse({
      projectId: "project-1",
      type: "INCOME",
      from: "2026-01-01",
      to: "2026-12-31",
      search: "  dashboard  ",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.search).toBe("dashboard");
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
