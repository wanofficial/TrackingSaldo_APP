import { z } from "zod";

export const catalogFormSchema = z
  .object({
    name: z.string().trim().min(2, "Nama minimal 2 karakter").max(150, "Nama maksimal 150 karakter"),
    type: z.enum(["INCOME", "EXPENSE"]),
    description: z.string().trim().max(2000, "Deskripsi maksimal 2000 karakter").optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]),
  });

export type CatalogFormValues = z.infer<typeof catalogFormSchema>;
