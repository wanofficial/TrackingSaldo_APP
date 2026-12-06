import { spawnSync } from "node:child_process";

const url =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/tracking_saldo_test?schema=public";
const command = process.platform === "win32" ? "npx.cmd" : "npx";

console.log(`Preparing disposable test database: ${url}`);
// The test database is rebuilt from the schema; destructive changes are expected.
const result = spawnSync(
  command,
  ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, DATABASE_URL: url },
  },
);

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
