import { Prisma } from "@prisma/client";
import { z } from "zod";

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Gunakan format YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), {
    message: "Tanggal tidak valid",
  });

const amount = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Gunakan angka dengan maksimal 2 desimal")
  .refine((value) => new Prisma.Decimal(value).gt(0), "Jumlah harus lebih dari 0")
  .refine(
    (value) => new Prisma.Decimal(value).abs().lt(new Prisma.Decimal(10).pow(16)),
    "Jumlah terlalu besar",
  );

const flowType = z.enum(["INCOME", "EXPENSE"]);

export const createTransactionSchema = z.object({
  projectId: z.string().min(1, "Proyek wajib dipilih"),
  catalogId: z.string().min(1, "Katalog wajib dipilih"),
  type: flowType,
  transactionDate: dateString,
  amount,
  description: z
    .string()
    .trim()
    .min(1, "Keterangan wajib diisi")
    .max(2000, "Keterangan maksimal 2000 karakter"),
});

export const updateTransactionSchema = createTransactionSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "Minimal satu field harus diubah" },
);

export const listTransactionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    search: z.string().trim().max(100).optional(),
    projectId: z.string().min(1).optional(),
    catalogId: z.string().min(1).optional(),
    type: flowType.optional(),
    from: dateString.optional(),
    to: dateString.optional(),
    sortBy: z.enum(["transactionDate", "amount", "description", "createdAt"]).default("transactionDate"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine((data) => !data.from || !data.to || data.to >= data.from, {
    message: "Tanggal akhir tidak boleh sebelum tanggal mulai",
    path: ["to"],
  });

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
