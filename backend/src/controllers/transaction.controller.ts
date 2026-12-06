import path from "node:path";
import type { Request, Response } from "express";
import { sendSuccess } from "../utils/api-response";
import { badRequest } from "../utils/errors";
import { routeParam } from "../utils/request";
import { transactionService } from "../services/transaction.service";
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  UpdateTransactionInput,
} from "../validators/transaction.validator";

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
    const attachmentPath = req.file ? path.basename(req.file.path) : null;
    const transaction = await transactionService.createTransaction(input, attachmentPath);
    sendSuccess(res, transaction, 201);
  },

  async update(req: Request, res: Response) {
    const input = res.locals.body as UpdateTransactionInput;
    if (req.file && input.clearAttachment) {
      throw badRequest("Lampiran tidak dapat diunggah dan dihapus dalam satu permintaan.");
    }
    // undefined = keep the existing file, null = explicitly remove it.
    const attachmentPath = req.file
      ? path.basename(req.file.path)
      : input.clearAttachment
        ? null
        : undefined;
    const transaction = await transactionService.updateTransaction(
      routeParam(req, "id"),
      input,
      attachmentPath,
    );
    sendSuccess(res, transaction);
  },

  async remove(req: Request, res: Response) {
    const result = await transactionService.deleteTransaction(routeParam(req, "id"));
    sendSuccess(res, result);
  },

  async download(req: Request, res: Response) {
    const { filePath, fileName } = await transactionService.getAttachment(routeParam(req, "id"));
    res.download(filePath, fileName);
  },
};
