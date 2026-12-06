import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { RequestHandler } from "express";
import multer from "multer";
import { env } from "../config/env";
import { AppError } from "../utils/errors";

const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const allowedExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]);

export const uploadDirectory = path.resolve(env.UPLOAD_DIR);
if (env.ALLOW_ATTACHMENTS) {
  fs.mkdirSync(uploadDirectory, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, `${randomUUID()}${extension}`);
  },
});

const multerUpload = multer({
  storage,
  limits: { fileSize: Math.floor(env.MAX_ATTACHMENT_MB * 1024 * 1024), files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!allowedMimeTypes.has(file.mimetype) || !allowedExtensions.has(extension)) {
      callback(new AppError(400, "VALIDATION_ERROR", "Lampiran hanya boleh JPG, PNG, WEBP, atau PDF."));
      return;
    }
    callback(null, true);
  },
});

/**
 * Attachment storage is feature-flagged (disabled by default for local/dev safety),
 * but multipart fields must be parsed in both modes so the request contract does
 * not change with the flag. With the flag off, any file part is rejected.
 */
export const uploadAttachment: RequestHandler = env.ALLOW_ATTACHMENTS
  ? multerUpload.single("attachment")
  : multer().none();
