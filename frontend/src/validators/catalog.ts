import { z } from "zod";

export const catalogFormSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, "Kode minimal 2 karakter")
      .max(64, "Kode maksimal 64 karakter")
      .regex(/^[A-Za-z0-9._-]+$/, "Gunakan huruf, angka, titik, _, atau -"),
    name: z.string().trim().min(2, "Nama minimal 2 karakter").max(150, "Nama maksimal 150 karakter"),
    type: z.enum(["INCOME", "EXPENSE"]),
    description: z.string().trim().max(2000, "Deskripsi maksimal 2000 karakter").optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]),
  });

export type CatalogFormValues = z.infer<typeof catalogFormSchema>;
