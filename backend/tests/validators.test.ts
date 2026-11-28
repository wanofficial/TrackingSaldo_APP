import { describe, expect, it } from "vitest";
import { loginSchema } from "../src/validators/auth.validator";
import { reportFilterSchema } from "../src/validators/report.validator";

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
