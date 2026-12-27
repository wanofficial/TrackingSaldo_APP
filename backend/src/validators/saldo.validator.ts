import { Prisma } from "@prisma/client";
import { z } from "zod";

const maxAmount = new Prisma.Decimal(Number.MAX_SAFE_INTEGER);

function decimalOrNull(value: string): Prisma.Decimal | null {
  try {
    return new Prisma.Decimal(value);
  } catch {
    return null;
  }
}

const amount = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Gunakan angka dengan maksimal 2 desimal")
  .refine((value) => (decimalOrNull(value)?.gt(0) ?? false), "Jumlah harus lebih dari 0")
  .refine((value) => (decimalOrNull(value)?.lte(maxAmount) ?? false), "Jumlah terlalu besar");

const saldoCode = z
  .string()
  .trim()
  .min(2, "Kode minimal 2 karakter")
  .max(64, "Kode maksimal 64 karakter")
  .regex(/^[A-Za-z0-9._-]+$/, "Kode hanya boleh huruf, angka, titik, garis bawah, dan tanda hubung");

const saldoName = z
  .string()
  .trim()
  .min(2, "Nama minimal 2 karakter")
  .max(150, "Nama maksimal 150 karakter");

const saldoDescription = z
  .string()
  .trim()
  .max(2000, "Deskripsi maksimal 2000 karakter")
  .nullish();

export const createSaldoSchema = z.object({
  code: saldoCode,
  name: saldoName,
  description: saldoDescription,
  // Optional opening funds; omitted means the fund starts at zero.
  balance: amount.optional(),
});

export const updateSaldoSchema = z
  .object({
    code: saldoCode.optional(),
    name: saldoName.optional(),
    description: saldoDescription,
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Minimal satu field harus diubah",
  });

export const adjustSaldoFundsSchema = z.object({
  amount,
  // IN adds funds, OUT withdraws them (blocked when the fund is insufficient).
  direction: z.enum(["IN", "OUT"]).default("IN"),
});

export const listSaldosQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(["code", "name", "balance", "createdAt"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateSaldoInput = z.infer<typeof createSaldoSchema>;
export type UpdateSaldoInput = z.infer<typeof updateSaldoSchema>;
export type AdjustSaldoFundsInput = z.infer<typeof adjustSaldoFundsSchema>;
export type ListSaldosQuery = z.infer<typeof listSaldosQuerySchema>;
