import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/tracking_saldo_test?schema=public";
const testUploadDir = path.join(os.tmpdir(), "tracking-saldo-vitest-uploads");

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    env: {
      DATABASE_URL: testDatabaseUrl,
      NODE_ENV: "test",
      JWT_SECRET: "vitest-only-secret-not-for-production",
      ALLOW_ATTACHMENTS: "true",
      // Force the local attachment fallback so tests never touch Vercel Blob.
      BLOB_READ_WRITE_TOKEN: "",
      UPLOAD_DIR: testUploadDir,
      LOGIN_RATE_LIMIT_MAX: "1000",
    },
  },
});
