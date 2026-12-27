import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { sendSuccess } from "../utils/api-response";
import { badRequest } from "../utils/errors";
import { routeParam } from "../utils/request";
import { transactionService } from "../services/transaction.service";
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  TransferTransactionInput,
  UpdateTransactionInput,
} from "../validators/transaction.validator";
import type { AttachmentFile } from "../services/attachment.service";

function attachmentFiles(req: Request): AttachmentFile[] {
  const files = req.files as Express.Multer.File[] | undefined;
  return (files ?? []).map((file) => ({
    buffer: file.buffer,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
  }));
}

function safeContentDisposition(
  fileName: string,
  disposition: "inline" | "attachment",
): string {
  return `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function isPreviewRequest(req: Request): boolean {
  const preview = typeof req.query.preview === "string" ? req.query.preview : "";
  return preview === "1" || preview === "true";
}

export const transactionController = {
  async list(_req: Request, res: Response) {
    const filters = res.locals.query as ListTransactionsQuery;
    const result = await transactionService.listTransactions(filters);
    sendSuccess(res, result.items, 200, result.meta);
  },

  async getById(req: Request, res: Response) {
    const transaction = await transactionService.getTransaction(routeParam(req, "id"));
    sendSuccess(res, transaction);
  },

  async create(req: Request, res: Response) {
    const input = res.locals.body as CreateTransactionInput;
    const transaction = await transactionService.createTransaction(input, attachmentFiles(req));
    sendSuccess(res, transaction, 201);
  },

  async transfer(req: Request, res: Response) {
    const input = res.locals.body as TransferTransactionInput;
    const result = await transactionService.createTransfer(input);
    sendSuccess(res, result, 201);
  },

  async update(req: Request, res: Response) {
    const input = res.locals.body as UpdateTransactionInput;
    const files = attachmentFiles(req);
    if (files.length && input.clearAttachment) {
      throw badRequest("Lampiran tidak dapat diunggah dan dihapus dalam satu permintaan.");
    }
    const transaction = await transactionService.updateTransaction(
      routeParam(req, "id"),
      input,
      files,
      Boolean(input.clearAttachment),
    );
    sendSuccess(res, transaction);
  },

  async remove(req: Request, res: Response) {
    const result = await transactionService.deleteTransaction(routeParam(req, "id"));
    sendSuccess(res, result);
  },

  async download(req: Request, res: Response) {
    const attachment = await transactionService.getAttachment(routeParam(req, "id"));
    if (!attachment.legacy) throw badRequest("Lampiran tidak valid.");
    if (isPreviewRequest(req)) {
      res.type(attachment.fileName);
      res.setHeader(
        "Content-Disposition",
        safeContentDisposition(attachment.fileName, "inline"),
      );
      await pipeline(createReadStream(attachment.filePath), res);
      return;
    }
    res.download(attachment.filePath, attachment.fileName);
  },

  async downloadAttachment(req: Request, res: Response) {
    const attachment = await transactionService.getAttachment(
      routeParam(req, "id"),
      routeParam(req, "attachmentId"),
    );
    if (attachment.legacy) throw badRequest("Lampiran tidak valid.");
    res.setHeader("Content-Type", attachment.contentType);
    res.setHeader(
      "Content-Disposition",
      safeContentDisposition(
        attachment.fileName,
        isPreviewRequest(req) ? "inline" : "attachment",
      ),
    );
    await pipeline(Readable.fromWeb(attachment.stream as never), res);
  },
};
