import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.NETLIFY_DB_URL ?? process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set NETLIFY_DB_URL or DATABASE_URL before running this script.");
}

export const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
