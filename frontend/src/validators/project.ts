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

export const projectFormSchema = z
  .object({
    saldoId: z.string().min(1, "Saldo wajib dipilih"),
    code: z
      .string()
      .trim()
      .min(2, "Kode minimal 2 karakter")
      .max(64, "Kode maksimal 64 karakter")
      .regex(/^[A-Za-z0-9._-]+$/, "Gunakan huruf, angka, titik, _, atau -"),
    name: z.string().trim().min(2, "Nama minimal 2 karakter").max(150, "Nama maksimal 150 karakter"),
    description: z.string().trim().max(2000, "Deskripsi maksimal 2000 karakter").optional(),
    startDate: z.union([dateString, z.literal("")]).optional(),
    endDate: z.union([dateString, z.literal("")]).optional(),
    status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]),
  })
  .refine((data) => !data.startDate || !data.endDate || data.endDate >= data.startDate, {
    message: "Tanggal akhir tidak boleh sebelum tanggal mulai",
    path: ["endDate"],
  });

export type ProjectFormValues = z.infer<typeof projectFormSchema>;
