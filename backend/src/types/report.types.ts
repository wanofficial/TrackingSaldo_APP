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
  name: string;
  type: "INCOME" | "EXPENSE";
  projectId: string;
  projectCode: string;
  projectName: string;
  totalAmount: string;
  transactionCount: number;
}

export interface ProjectReportRow extends ReportTotals {
  projectId: string;
  code: string;
  name: string;
}
