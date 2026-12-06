import "dotenv/config";
import { defineConfig } from "prisma/config";

const databaseUrl = process.env.MYSQL_SOURCE_URL;
if (!databaseUrl) {
  throw new Error("Set MYSQL_SOURCE_URL to the legacy MySQL database.");
}

export default defineConfig({
  schema: "schema.prisma",
  migrations: {
    path: "migrations",
  },
  engine: "classic",
  datasource: {
    url: databaseUrl,
  },
});
