import { z } from "zod";

const catalogCode = z
  .string()
  .trim()
  .min(2, "Kode minimal 2 karakter")
  .max(64, "Kode maksimal 64 karakter")
  .regex(/^[A-Za-z0-9._-]+$/, "Kode hanya boleh huruf, angka, titik, garis bawah, dan tanda hubung");

const catalogName = z
  .string()
  .trim()
  .min(2, "Nama minimal 2 karakter")
  .max(150, "Nama maksimal 150 karakter");

const catalogDescription = z.string().trim().max(2000, "Deskripsi maksimal 2000 karakter").nullish();

const flowType = z.enum(["INCOME", "EXPENSE"]);
const catalogStatus = z.enum(["ACTIVE", "INACTIVE"]);

export const createCatalogSchema = z.object({
  code: catalogCode,
  name: catalogName,
  type: flowType,
  description: catalogDescription,
  status: catalogStatus.optional(),
});

// Type cannot be changed: transactions reference the catalog's type through a composite FK.
export const updateCatalogSchema = z
  .object({
    code: catalogCode.optional(),
    name: catalogName.optional(),
    description: catalogDescription,
    status: catalogStatus.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Minimal satu field harus diubah",
  });

export const catalogStatusSchema = z.object({ status: catalogStatus });

export const listCatalogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  type: flowType.optional(),
  status: catalogStatus.optional(),
  sortBy: z.enum(["code", "name", "createdAt", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateCatalogInput = z.infer<typeof createCatalogSchema>;
export type UpdateCatalogInput = z.infer<typeof updateCatalogSchema>;
export type ListCatalogsQuery = z.infer<typeof listCatalogsQuerySchema>;
