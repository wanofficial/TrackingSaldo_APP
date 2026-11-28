import { z } from "zod";

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Gunakan format YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), {
    message: "Tanggal tidak valid",
  });

export const reportFilterSchema = z
  .object({
    projectId: z.string().min(1).optional(),
    catalogId: z.string().min(1).optional(),
    type: z.enum(["INCOME", "EXPENSE"]).optional(),
    from: dateString.optional(),
    to: dateString.optional(),
    search: z.string().trim().max(100).optional(),
  })
  .refine((data) => !data.from || !data.to || data.to >= data.from, {
    message: "Tanggal akhir tidak boleh sebelum tanggal mulai",
    path: ["to"],
  });

export type ReportFilters = z.infer<typeof reportFilterSchema>;
