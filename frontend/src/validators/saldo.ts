import Decimal from "decimal.js";
import { z } from "zod";
import { parseRupiahInput } from "@/lib/rupiah";

function isPositiveDecimal(value: string): boolean {
  try {
    return new Decimal(value).gt(0);
  } catch {
    return false;
  }
}

function normalizeRupiah(value: string): string {
  const parsed = parseRupiahInput(value).value;
  // Rupiah input cannot produce a negative value; keep an explicitly negative
  // string negative so the positive check below still rejects it.
  return value.includes("-") ? `-${parsed}` : parsed;
}

const money = z
  .string()
  .transform(normalizeRupiah)
  .pipe(
    z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/, "Gunakan angka dengan maksimal 2 desimal")
      .refine(isPositiveDecimal, "Jumlah harus lebih dari 0"),
  );

export const saldoFormSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode minimal 2 karakter")
    .max(64, "Kode maksimal 64 karakter")
    .regex(/^[A-Za-z0-9._-]+$/, "Gunakan huruf, angka, titik, _, atau -"),
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(150, "Nama maksimal 150 karakter"),
  description: z.string().trim().max(2000, "Deskripsi maksimal 2000 karakter").optional(),
  // Opening funds are only sent when the saldo is created.
  balance: z.union([money, z.literal("")]).optional(),
});

export const fundFormSchema = z.object({
  amount: money,
  direction: z.enum(["IN", "OUT"]),
});

export type SaldoFormValues = z.infer<typeof saldoFormSchema>;
export type FundFormValues = z.infer<typeof fundFormSchema>;
