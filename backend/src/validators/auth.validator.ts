import { z } from "zod";

export const loginSchema = z.object({
  email: z.email("Format email tidak valid.").transform((value) => value.trim().toLowerCase()),
  password: z.string().min(8, "Password minimal 8 karakter.").max(128, "Password terlalu panjang."),
});

export type LoginInput = z.infer<typeof loginSchema>;
