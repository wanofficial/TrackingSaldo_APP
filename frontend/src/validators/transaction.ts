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

const amount = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Gunakan angka dengan maksimal 2 desimal")
  .refine((value) => (decimalOrNull(value)?.gt(0) ?? false), "Jumlah harus lebih dari 0")
  .refine(
    (value) => (decimalOrNull(value)?.lte(Number.MAX_SAFE_INTEGER) ?? false),
    "Jumlah terlalu besar",
  );

export const transactionFormSchema = z
  .object({
    // "TRANSFER" is only offered while creating; editing uses the regular form.
    mode: z.enum(["SINGLE", "TRANSFER"]),
    // Saldo selects only narrow the project dropdown; the API resolves the
    // saldo from the chosen project.
    saldoId: z.string(),
    projectId: z.string(),
    type: z.enum(["INCOME", "EXPENSE"]),
    // Empty string means "Tanpa katalog"; the API stores null.
    catalogId: z.string(),
    fromSaldoId: z.string(),
    fromProjectId: z.string(),
    toSaldoId: z.string(),
    toProjectId: z.string(),
    transactionDate: dateString,
    amount,
    description: z.string().trim().max(2000, "Keterangan maksimal 2000 karakter"),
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
  .superRefine((data, ctx) => {
    if (data.mode === "SINGLE") {
      if (!data.saldoId) {
        ctx.addIssue({ code: "custom", path: ["saldoId"], message: "Saldo wajib dipilih" });
      }
      if (!data.projectId) {
        ctx.addIssue({ code: "custom", path: ["projectId"], message: "Proyek wajib dipilih" });
      }
      if (!data.description) {
        ctx.addIssue({
          code: "custom",
          path: ["description"],
          message: "Keterangan wajib diisi",
        });
      }
      if (!data.attachments.every((file) => file.size <= 5 * 1024 * 1024)) {
        ctx.addIssue({
          code: "custom",
          path: ["attachments"],
          message: "Ukuran setiap lampiran maksimal 5 MB",
        });
      }
      return;
    }

    if (!data.fromSaldoId) {
      ctx.addIssue({
        code: "custom",
        path: ["fromSaldoId"],
        message: "Saldo sumber wajib dipilih",
      });
    }
    if (!data.fromProjectId) {
      ctx.addIssue({
        code: "custom",
        path: ["fromProjectId"],
        message: "Proyek sumber wajib dipilih",
      });
    }
    if (!data.toSaldoId) {
      ctx.addIssue({
        code: "custom",
        path: ["toSaldoId"],
        message: "Saldo tujuan wajib dipilih",
      });
    }
    if (!data.toProjectId) {
      ctx.addIssue({
        code: "custom",
        path: ["toProjectId"],
        message: "Proyek tujuan wajib dipilih",
      });
    }
    if (
      data.fromProjectId &&
      data.toProjectId &&
      data.fromProjectId === data.toProjectId
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["toProjectId"],
        message: "Proyek sumber dan tujuan tidak boleh sama",
      });
    }
  });

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;
