import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function argument(name) {
  const prefix = `--${name}=`;
  const direct = process.argv.find((value) => value.startsWith(prefix));
  if (direct) return direct.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const email = (argument("email") ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = argument("password") ?? process.env.ADMIN_PASSWORD ?? "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Gunakan --email=<email> atau ADMIN_EMAIL dengan format email valid.");
  }
  if (password.length < 8) {
    throw new Error("Password minimal 8 karakter (--password=... atau ADMIN_PASSWORD).");
  }

  const existing = await prisma.admin.count();
  if (existing > 0) {
    throw new Error("Admin sudah ada. Aplikasi ini hanya mendukung satu admin.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.admin.create({
    data: { email, passwordHash },
    select: { id: true, email: true },
  });

  console.log(`Admin dibuat: ${admin.email} (${admin.id})`);
  console.log("Simpan kredensial di password manager Anda; tidak disimpan di repository.");
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
