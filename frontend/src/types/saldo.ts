import type { PaginationMeta } from "./api";
import type { ProjectStatus } from "./project";

export interface Saldo {
  id: string;
  code: string;
  name: string;
  description: string | null;
  balance: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaldoSummary {
  projectCount: number;
  activeProjectCount: number;
  transactionCount: number;
  totalIncome: string;
  totalExpense: string;
}

export interface SaldoWithSummary extends Saldo {
  summary: SaldoSummary;
}

export interface SaldoProjectItem {
  id: string;
  code: string;
  name: string;
  status: ProjectStatus;
  balance: string;
  transactionCount: number;
}

export interface SaldoDetail extends SaldoWithSummary {
  projects: SaldoProjectItem[];
}

export interface SaldoInput {
  code: string;
  name: string;
  description?: string | null;
  balance?: string;
}

export interface SaldoListParams {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: "code" | "name" | "balance" | "createdAt";
  sortOrder?: "asc" | "desc";
}

export interface SaldoListResult {
  items: SaldoWithSummary[];
  meta: PaginationMeta;
}

export interface FundMutationInput {
  amount: string;
  direction?: "IN" | "OUT";
}
