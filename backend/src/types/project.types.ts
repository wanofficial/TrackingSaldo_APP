import type { ProjectStatus } from "@prisma/client";

export interface ProjectRecord {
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

export interface ProjectWithSummary extends ProjectRecord {
  summary: ProjectSummary;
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

export interface ProjectDetail extends ProjectWithSummary {
  recentTransactions: RecentTransaction[];
}

export interface ListProjectsResult {
  items: ProjectWithSummary[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
