import type { PaginationMeta } from "./api";

export type ProjectStatus = "ACTIVE" | "COMPLETED" | "ARCHIVED";

export interface Project {
  id: string;
  saldoId: string;
  saldoCode: string;
  saldoName: string;
  saldoBalance: string;
  code: string;
  name: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary {
  totalIncome: string;
  totalExpense: string;
  balance: string;
  transactionCount: number;
  catalogCount: number;
}

export interface RecentTransaction {
  id: string;
  description: string;
  type: "INCOME" | "EXPENSE";
  amount: string;
  transactionDate: string;
  createdAt: string;
  catalogName: string | null;
}

export interface ProjectWithSummary extends Project {
  summary: ProjectSummary;
}

export interface ProjectDetail extends ProjectWithSummary {
  recentTransactions: RecentTransaction[];
}

export interface ProjectInput {
  saldoId?: string;
  code: string;
  name: string;
  description?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status?: ProjectStatus;
}

export interface ProjectListParams {
  page?: number;
  limit?: number;
  search?: string;
  saldoId?: string;
  status?: ProjectStatus;
  sortBy?: "code" | "name" | "createdAt" | "status";
  sortOrder?: "asc" | "desc";
}

export interface ProjectListResult {
  items: ProjectWithSummary[];
  meta: PaginationMeta;
}
