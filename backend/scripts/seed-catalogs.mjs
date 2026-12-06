import "dotenv/config";
import { prisma } from "./prisma-client.mjs";

const EXPENSES = [
  "Kasbon/gaji pekerja",
  "Kantin",
  "Material",
  "Fee proyek",
  "Cicilan pickup",
  "Cicilan mobil",
  "Cicilan A27",
  "Fee pinjaman",
  "Fee marketing",
  "Tiket pekerja",
  "Gaji karyawan",
  "Kasbon karyawan",
  "Thr karyawan",
  "Lembur karyawan",
  "Bonus karyawan",
  "Pengadaan acara/meeting",
  "Atk kantor",
  "Listrik air wifi",
  "Cicilan dana makmur",
  "Bensin kendaraan",
  "Bensin mesin",
  "Operasional direksi",
  "Sewa alat/mesin",
  "Service mesin",
  "Service kendaraan",
  "Bayar Pemborong Pak Subekhi",
  "Bayar Pemborong Pak Pathol (Gondrong)",
  "Bayar Pemborong Pak Ulil",
  "Bayar Pemborong Pak Warno",
  "Bayar Pemborong Pak Boker (Muid)",
  "Bayar Pemborong Pak Sani",
  "Bayar Pemborong Pak Arianto",
  "Bayar Pemborong Pak Sutres",
  "Bayar Pemborong Pak Ali",
  "Bayar Pemborong Pak Barot",
  "Bayar Pemborong Pak Teguh",
  "Bayar Pemborong Pak Ginting",
  "Bayar Pemborong Pak Wondo",
  "Bayar Pemborong Pak Cecep",
  "Bayar Pemborong Pak Darmo",
  "Bayar Pemborong Wondo",
  "Bayar Pemborong Ali",
  "Bayar Pemborong Arianto",
  "Bayar Pemborong Kantin",
];

const INCOMES = [
  "Tagihan proyek zhong Tong",
  "Tagihan proyek zhong cheng",
  "Tagihan proyek chang qing",
  "Tagihan proyek sukajadi",
  "Tagihan proyek panbil",
  "Tagihan proyek central",
  "Konsumen GB",
  "Pinjaman",
  "Piutang",
  "Dana pribadi",
];

function argument(name) {
  const prefix = `--${name}=`;
  const direct = process.argv.find((value) => value.startsWith(prefix));
  if (direct) return direct.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function uniqueNames(names, type) {
  const seen = new Set();
  return names.filter((name) => {
    const key = name.trim().toLocaleLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((name) => ({ name: name.trim(), type }));
}

async function main() {
  const codes = (argument("projects") ?? "PR001,PR002")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);

  if (codes.length === 0) {
    throw new Error("Minimal satu kode proyek diperlukan (--projects=PR001,PR002).");
  }

  const projects = await prisma.project.findMany({
    where: { code: { in: codes } },
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });

  const missing = codes.filter((code) => !projects.some((project) => project.code === code));
  if (missing.length > 0) {
    throw new Error(`Proyek tidak ditemukan: ${missing.join(", ")}`);
  }

  const catalogs = [...uniqueNames(EXPENSES, "EXPENSE"), ...uniqueNames(INCOMES, "INCOME")];

  for (const project of projects) {
    await prisma.catalog.createMany({
      data: catalogs.map((catalog) => ({ ...catalog, projectId: project.id })),
      skipDuplicates: true,
    });

    const [expenseCount, incomeCount] = await Promise.all([
      prisma.catalog.count({ where: { projectId: project.id, type: "EXPENSE" } }),
      prisma.catalog.count({ where: { projectId: project.id, type: "INCOME" } }),
    ]);

    console.log(
      `${project.code} ${project.name}: ${expenseCount} pengeluaran, ${incomeCount} pemasukan katalog aktif/tersedia`,
    );
  }

  console.log("Seed katalog selesai (data yang sudah ada tidak diubah).");
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
