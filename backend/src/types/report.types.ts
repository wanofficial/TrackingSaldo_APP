export interface ReportTotals {
  totalIncome: string;
  totalExpense: string;
  balance: string;
  transactionCount: number;
}

export interface MonthlyReportPoint extends ReportTotals {
  month: string;
}

export interface CatalogReportRow {
  catalogId: string;
  code: string;
  name: string;
  type: "INCOME" | "EXPENSE";
  totalAmount: string;
  transactionCount: number;
}

export interface ProjectReportRow extends ReportTotals {
  projectId: string;
  code: string;
  name: string;
}
