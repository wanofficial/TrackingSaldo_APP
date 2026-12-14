import Decimal from "decimal.js";
import { z } from "zod";

function decimalOrNull(value: string): Decimal | null {
  try {
    return new Decimal(value);
  } catch {
    // Zod still runs refinements when an earlier check (like regex) fails.
    return null;
  }
}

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

export const transactionFormSchema = z
  .object({
    projectId: z.string().min(1, "Proyek wajib dipilih"),
    type: z.enum(["INCOME", "EXPENSE"]),
    // Empty string means "Tanpa katalog"; the API stores null.
    catalogId: z.string(),
    transactionDate: dateString,
    amount: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Gunakan angka dengan maksimal 2 desimal")
      .refine((value) => (decimalOrNull(value)?.gt(0) ?? false), "Jumlah harus lebih dari 0")
      .refine(
        (value) => (decimalOrNull(value)?.lte(Number.MAX_SAFE_INTEGER) ?? false),
        "Jumlah terlalu besar",
      ),
    description: z
      .string()
      .trim()
      .min(1, "Keterangan wajib diisi")
      .max(2000, "Keterangan maksimal 2000 karakter"),
    clearAttachment: z.boolean().optional(),
    // Do not evaluate `File` at module load: client components are prerendered on the server.
    attachments: z
      .array(
        z.custom<File>(
          (value) => typeof File !== "undefined" && value instanceof File,
          "Lampiran tidak valid",
        ),
      )
      .max(10, "Maksimal 10 lampiran"),
  })
  .refine(
    (data) => data.attachments.every((file) => file.size <= 5 * 1024 * 1024),
    { message: "Ukuran setiap lampiran maksimal 5 MB", path: ["attachments"] },
  );

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;
