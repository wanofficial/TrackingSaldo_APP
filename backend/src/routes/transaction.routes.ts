import { Router } from "express";
import { transactionController } from "../controllers/transaction.controller";
import { uploadAttachment } from "../middlewares/upload";
import { validate } from "../middlewares/validate";
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  transferTransactionSchema,
  updateTransactionSchema,
} from "../validators/transaction.validator";

export const transactionRoutes = Router();

transactionRoutes.get("/", validate(listTransactionsQuerySchema, "query"), transactionController.list);
transactionRoutes.post("/", uploadAttachment, validate(createTransactionSchema), transactionController.create);
transactionRoutes.post(
  "/transfer",
  validate(transferTransactionSchema),
  transactionController.transfer,
);
transactionRoutes.get("/:id", transactionController.getById);
transactionRoutes.put("/:id", uploadAttachment, validate(updateTransactionSchema), transactionController.update);
transactionRoutes.delete("/:id", transactionController.remove);
transactionRoutes.get("/:id/attachment", transactionController.download);
transactionRoutes.get("/:id/attachments/:attachmentId", transactionController.downloadAttachment);
