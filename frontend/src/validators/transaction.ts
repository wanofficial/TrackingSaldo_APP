import Decimal from "decimal.js";
import { z } from "zod";

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Gunakan format YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), {
    message: "Tanggal tidak valid",
  });

export const transactionFormSchema = z
  .object({
    projectId: z.string().min(1, "Proyek wajib dipilih"),
    type: z.enum(["INCOME", "EXPENSE"]),
    catalogId: z.string().min(1, "Katalog wajib dipilih"),
    transactionDate: dateString,
    amount: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Gunakan angka dengan maksimal 2 desimal")
      .refine((value) => new Decimal(value).gt(0), "Jumlah harus lebih dari 0"),
    description: z
      .string()
      .trim()
      .min(1, "Keterangan wajib diisi")
      .max(2000, "Keterangan maksimal 2000 karakter"),
    attachment: z.instanceof(File).optional().nullable(),
  })
  .refine(
    (data) => !data.attachment || data.attachment.size <= 5 * 1024 * 1024,
    { message: "Ukuran lampiran maksimal 5 MB", path: ["attachment"] },
  );

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;
