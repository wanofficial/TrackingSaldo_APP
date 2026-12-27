import type { FlowType } from "./catalog";
import type { PaginationMeta } from "./api";

export interface TransactionAttachment {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  legacy: boolean;
}

export interface Transaction {
  id: string;
  projectId: string;
  saldoId: string;
  saldoCode: string;
  saldoName: string;
  catalogId: string | null;
  transferGroupId: string | null;
  type: FlowType;
  transactionDate: string;
  amount: string;
  description: string;
  attachmentPath: string | null;
  hasAttachment: boolean;
  attachments: TransactionAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface TransactionWithNames extends Transaction {
  projectName: string;
  catalogName: string | null;
}

export interface TransactionTotals {
  totalIncome: string;
  totalExpense: string;
  balance: string;
}

export interface TransactionInput {
  projectId: string;
  catalogId: string | null;
  type: FlowType;
  transactionDate: string;
  amount: string;
  description: string;
  /** Set on update to remove all stored attachments without uploading new ones. */
  clearAttachment?: true;
}

export interface TransferTransactionInput {
  fromProjectId: string;
  toProjectId: string;
  transactionDate: string;
  amount: string;
  description?: string;
}

export interface TransferTransactionsResult {
  expense: TransactionWithNames;
  income: TransactionWithNames;
}

export interface TransactionListParams {
  page?: number;
  limit?: number;
  search?: string;
  projectId?: string;
  catalogId?: string;
  type?: FlowType;
  from?: string;
  to?: string;
  sortBy?: "transactionDate" | "amount" | "description" | "createdAt";
  sortOrder?: "asc" | "desc";
}

export interface TransactionListResult {
  items: TransactionWithNames[];
  meta: PaginationMeta & { summary: TransactionTotals };
}
