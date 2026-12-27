import { Prisma } from "@prisma/client";
import { z } from "zod";

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Gunakan format YYYY-MM-DD")
  .refine(
    (value) => {
      const parsed = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    },
    { message: "Tanggal tidak valid" },
  );

// Excel stores numbers as IEEE-754 doubles; amounts above this cannot keep cents.
const maxAmount = new Prisma.Decimal(Number.MAX_SAFE_INTEGER);

function decimalOrNull(value: string): Prisma.Decimal | null {
  try {
    return new Prisma.Decimal(value);
  } catch {
    // Zod still runs refinements when an earlier check (like regex) fails.
    return null;
  }
}

const amount = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Gunakan angka dengan maksimal 2 desimal")
  .refine((value) => (decimalOrNull(value)?.gt(0) ?? false), "Jumlah harus lebih dari 0")
  .refine((value) => (decimalOrNull(value)?.lte(maxAmount) ?? false), "Jumlah terlalu besar");

const flowType = z.enum(["INCOME", "EXPENSE"]);

// Multipart sends an empty string for an unselected catalog; JSON clients may send null.
// undefined keeps the current value on update, null/"" explicitly removes it.
const optionalCatalogId = z.preprocess(
  (value) => (value === "" || value === null ? null : value),
  z.string().min(1, "Katalog tidak valid").nullable().optional(),
);

export const createTransactionSchema = z.object({
  projectId: z.string().min(1, "Proyek wajib dipilih"),
  catalogId: optionalCatalogId,
  type: flowType,
  transactionDate: dateString,
  amount,
  description: z
    .string()
    .trim()
    .min(1, "Keterangan wajib diisi")
    .max(2000, "Keterangan maksimal 2000 karakter"),
});

export const updateTransactionSchema = createTransactionSchema
  .partial()
  .extend({
    // Multipart fields arrive as strings, JSON clients send a boolean.
    clearAttachment: z.preprocess(
      (value) =>
        value === true || value === "true"
          ? true
          : value === false || value === "false" || value === ""
            ? undefined
            : value,
      z.literal(true).optional(),
    ),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Minimal satu field harus diubah",
  });

export const transferTransactionSchema = z
  .object({
    fromProjectId: z.string().min(1, "Proyek sumber wajib dipilih"),
    toProjectId: z.string().min(1, "Proyek tujuan wajib dipilih"),
    transactionDate: dateString,
    amount,
    description: z
      .string()
      .trim()
      .max(2000, "Keterangan maksimal 2000 karakter")
      .optional()
      .default(""),
  })
  .refine((data) => data.fromProjectId !== data.toProjectId, {
    message: "Proyek sumber dan tujuan tidak boleh sama",
    path: ["toProjectId"],
  });

export const listTransactionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    search: z.string().trim().max(100).optional(),
    saldoId: z.string().min(1).optional(),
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
export type TransferTransactionInput = z.infer<typeof transferTransactionSchema>;
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
