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

export const reportFilterSchema = z
  .object({
    saldoId: z.string().min(1).optional(),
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
  })
  .refine(
    (data) => {
      if (!data.from || !data.to) return true;
      const [startYear, startMonth] = data.from.slice(0, 7).split("-").map(Number);
      const [endYear, endMonth] = data.to.slice(0, 7).split("-").map(Number);
      const months = (endYear! - startYear!) * 12 + (endMonth! - startMonth!);
      return months <= 240;
    },
    { message: "Rentang laporan maksimal 240 bulan", path: ["to"] },
  );

/** Fund-flow report ignores the type/catalog/search filters so both legs of a transfer stay paired. */
export const fundFlowFilterSchema = z
  .object({
    saldoId: z.string().min(1).optional(),
    projectId: z.string().min(1).optional(),
    from: dateString.optional(),
    to: dateString.optional(),
  })
  .refine((data) => !data.from || !data.to || data.to >= data.from, {
    message: "Tanggal akhir tidak boleh sebelum tanggal mulai",
    path: ["to"],
  })
  .refine(
    (data) => {
      if (!data.from || !data.to) return true;
      const [startYear, startMonth] = data.from.slice(0, 7).split("-").map(Number);
      const [endYear, endMonth] = data.to.slice(0, 7).split("-").map(Number);
      const months = (endYear! - startYear!) * 12 + (endMonth! - startMonth!);
      return months <= 240;
    },
    { message: "Rentang laporan maksimal 240 bulan", path: ["to"] },
  );

export type ReportFilters = z.infer<typeof reportFilterSchema>;
export type FundFlowFilters = z.infer<typeof fundFlowFilterSchema>;
