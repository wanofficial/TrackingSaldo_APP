import type { FlowType } from "./catalog";
import type { PaginationMeta } from "./api";

export interface Transaction {
  id: string;
  projectId: string;
  catalogId: string | null;
  type: FlowType;
  transactionDate: string;
  amount: string;
  description: string;
  attachmentPath: string | null;
  hasAttachment: boolean;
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
  /** Set on update to remove the stored attachment without uploading a new one. */
  clearAttachment?: true;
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
