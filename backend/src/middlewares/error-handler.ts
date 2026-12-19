import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "../config/env";
import { AppError } from "../utils/errors";
import { sendError } from "../utils/api-response";

export function notFoundHandler(_req: Request, res: Response) {
  sendError(res, 404, "NOT_FOUND", "Endpoint tidak ditemukan.");
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      field: issue.path.join(".") || "request",
      message: issue.message,
    }));
    sendError(res, 400, "VALIDATION_ERROR", "Periksa kembali input Anda.", details);
    return;
  }

  if (error instanceof multer.MulterError) {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? `Ukuran lampiran maksimal ${env.MAX_ATTACHMENT_MB} MB.`
        : error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE"
          ? env.ALLOW_ATTACHMENTS
            ? `Maksimal ${env.MAX_ATTACHMENT_FILES} lampiran per transaksi.`
            : "Fitur lampiran sedang dinonaktifkan."
          : "Lampiran tidak dapat diproses.";
    sendError(res, 400, "VALIDATION_ERROR", message);
    return;
  }

  if (error instanceof AppError) {
    sendError(res, error.statusCode, error.code, error.message, error.details);
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      const rawTarget: unknown = error.meta?.target;
      const target = Array.isArray(rawTarget)
        ? rawTarget.join(", ")
        : typeof rawTarget === "string"
          ? rawTarget
          : "data";
      sendError(res, 409, "DUPLICATE", `Nilai ${target} sudah digunakan.`, undefined);
      return;
    }
    if (error.code === "P2025") {
      sendError(res, 404, "NOT_FOUND", "Data tidak ditemukan.");
      return;
    }
    if (error.code === "P2003") {
      sendError(res, 409, "CONFLICT", "Data masih digunakan oleh transaksi lain.");
      return;
    }
  }

  console.error("Unhandled API error:", error);
  sendError(res, 500, "INTERNAL_ERROR", "Terjadi kesalahan pada server.");
}
