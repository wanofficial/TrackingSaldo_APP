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
  totalAmount: string;
  transactionCount: number;
}

export interface ProjectReportRow extends ReportTotals {
  projectId: string;
  code: string;
  name: string;
}

/** Project + parent saldo at one end of a fund transfer. */
export interface FundFlowParty {
  projectId: string;
  projectCode: string;
  projectName: string;
  saldoId: string;
  saldoCode: string;
  saldoName: string;
}

/** One paired internal transfer (source EXPENSE + destination INCOME row). */
export interface FundFlowTransfer {
  id: string;
  transactionDate: string;
  amount: string;
  description: string;
  from: FundFlowParty;
  to: FundFlowParty;
  sameSaldo: boolean;
}

export interface FundFlowSummary {
  /** Income from ordinary (non-transfer) transactions in scope. */
  externalIncome: string;
  /** Expense from ordinary (non-transfer) transactions in scope. */
  externalExpense: string;
  /** In-scope legs of internal transfers entering their destination. */
  transferIn: string;
  /** In-scope legs of internal transfers leaving their source. */
  transferOut: string;
  transferCount: number;
  /** Distinct transfer value, counted once per pair. */
  transferTotal: string;
  /** externalIncome + transferIn - externalExpense - transferOut. */
  netFlow: string;
}

export interface FundFlowSaldoRow {
  saldoId: string;
  saldoCode: string;
  saldoName: string;
  externalIncome: string;
  externalExpense: string;
  transferIn: string;
  transferOut: string;
  netFlow: string;
}

export interface FundFlowReport {
  summary: FundFlowSummary;
  transfers: FundFlowTransfer[];
  saldos: FundFlowSaldoRow[];
}
