export interface SaldoRecord {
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

export interface SaldoWithSummary extends SaldoRecord {
  summary: SaldoSummary;
}

export interface SaldoProjectItem {
  id: string;
  code: string;
  name: string;
  status: "ACTIVE" | "COMPLETED" | "ARCHIVED";
  balance: string;
  transactionCount: number;
}

export interface SaldoDetail extends SaldoWithSummary {
  projects: SaldoProjectItem[];
}

export interface ListSaldosResult {
  items: SaldoWithSummary[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
