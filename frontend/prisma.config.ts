import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

dotenv.config({ path: ".env.local" });
dotenv.config();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL before generating the Prisma client.");
}

export default defineConfig({
  schema: "../backend/prisma/schema.prisma",
  migrations: {
    path: "../backend/prisma/migrations",
  },
  engine: "classic",
  datasource: {
    url: databaseUrl,
  },
});
