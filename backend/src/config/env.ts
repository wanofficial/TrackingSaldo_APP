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
  MAX_ATTACHMENT_FILES: z.coerce.number().int().positive().default(10),
  ALLOW_ATTACHMENTS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  APP_TIMEZONE: z.string().default("Asia/Jakarta"),
  NODE_ENV: z.string().default("development"),
}).superRefine((value, context) => {
  const weakSecret =
    value.JWT_SECRET === "development-only-secret-change-me" ||
    value.JWT_SECRET.startsWith("CHANGE_ME") ||
    value.JWT_SECRET.length < 32;
  if (value.NODE_ENV === "production" && weakSecret) {
    context.addIssue({
      code: "custom",
      path: ["JWT_SECRET"],
      message: "JWT_SECRET must be a long random secret in production",
    });
  }
});

export const env = envSchema.parse({
  ...process.env,
  DATABASE_URL: process.env.NETLIFY_DB_URL ?? process.env.DATABASE_URL,
});

export const allowedOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
