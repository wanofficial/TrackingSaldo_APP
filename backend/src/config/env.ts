import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  JWT_SECRET: z.string().min(1).default("development-only-secret-change-me"),
  SESSION_COOKIE_NAME: z.string().default("tracking_saldo_session"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(12),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  UPLOAD_DIR: z.string().default("./uploads"),
  MAX_ATTACHMENT_MB: z.coerce.number().positive().default(5),
  ALLOW_ATTACHMENTS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  APP_TIMEZONE: z.string().default("Asia/Jakarta"),
  NODE_ENV: z.string().default("development"),
});

export const env = envSchema.parse(process.env);

export const allowedOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
