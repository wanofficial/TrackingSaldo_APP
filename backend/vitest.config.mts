import { defineConfig } from "vitest/config";

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/tracking_saldo_test?schema=public";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    env: {
      DATABASE_URL: testDatabaseUrl,
      NODE_ENV: "test",
      JWT_SECRET: "vitest-only-secret-not-for-production",
      ALLOW_ATTACHMENTS: "false",
      LOGIN_RATE_LIMIT_MAX: "1000",
    },
  },
});
