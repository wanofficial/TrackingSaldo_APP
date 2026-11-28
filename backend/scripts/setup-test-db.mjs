import { spawnSync } from "node:child_process";

const url = process.env.TEST_DATABASE_URL ?? "mysql://root@localhost:3306/tracking_saldo_test";
const command = process.platform === "win32" ? "npx.cmd" : "npx";

console.log(`Preparing test database: ${url}`);
const result = spawnSync(command, ["prisma", "db", "push", "--skip-generate"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, DATABASE_URL: url },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
