import { z } from "zod";

const projectStatus = z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]);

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

const projectFields = z.object({
  // Optional for backward compatibility: the service falls back to the oldest
  // fund (or bootstraps a default one) when the client does not choose.
  saldoId: z.string().trim().min(1, "Saldo tidak valid").optional(),
  code: z
    .string()
    .trim()
    .min(2, "Kode minimal 2 karakter")
    .max(64, "Kode maksimal 64 karakter")
    .regex(/^[A-Za-z0-9._-]+$/, "Kode hanya boleh huruf, angka, titik, garis bawah, dan tanda hubung"),
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(150, "Nama maksimal 150 karakter"),
  description: z.string().trim().max(2000, "Deskripsi maksimal 2000 karakter").nullish(),
  startDate: dateString.nullish(),
  endDate: dateString.nullish(),
  status: projectStatus.optional(),
});

const validDateRange = (data: { startDate?: string | null; endDate?: string | null }) =>
  !data.startDate || !data.endDate || data.endDate >= data.startDate;

export const createProjectSchema = projectFields.refine(validDateRange, {
  message: "Tanggal akhir tidak boleh sebelum tanggal mulai",
  path: ["endDate"],
});

export const updateProjectSchema = projectFields.partial().refine(validDateRange, {
  message: "Tanggal akhir tidak boleh sebelum tanggal mulai",
  path: ["endDate"],
});

export const projectStatusSchema = z.object({ status: projectStatus });

export const listProjectsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  saldoId: z.string().trim().min(1).optional(),
  status: projectStatus.optional(),
  sortBy: z.enum(["code", "name", "createdAt", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
