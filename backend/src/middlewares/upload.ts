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

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Math.floor(env.MAX_ATTACHMENT_MB * 1024 * 1024),
    files: env.MAX_ATTACHMENT_FILES,
  },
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
  ? multerUpload.array("attachments", env.MAX_ATTACHMENT_FILES)
  : multer().none();
