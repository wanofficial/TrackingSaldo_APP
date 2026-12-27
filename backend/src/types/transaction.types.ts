import type { FlowType } from "@prisma/client";

export interface TransactionAttachment {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  legacy: boolean;
}

export interface TransactionRecord {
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

export interface TransferTransactionsResult {
  expense: TransactionWithNames;
  income: TransactionWithNames;
}

export interface TransactionWithNames extends TransactionRecord {
  projectName: string;
  catalogName: string | null;
}

export interface TransactionTotals {
  totalIncome: string;
  totalExpense: string;
  balance: string;
}

export interface ListTransactionsResult {
  items: TransactionWithNames[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    summary: TransactionTotals;
  };
}
