import type { FlowType } from "./catalog";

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
  type: FlowType;
  totalAmount: string;
  transactionCount: number;
}

export interface ProjectReportRow extends ReportTotals {
  projectId: string;
  code: string;
  name: string;
}

export interface ReportFilters {
  saldoId?: string;
  projectId?: string;
  type?: FlowType;
  from?: string;
  to?: string;
}

export interface FundFlowParty {
  projectId: string;
  projectCode: string;
  projectName: string;
  saldoId: string;
  saldoCode: string;
  saldoName: string;
}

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
  externalIncome: string;
  externalExpense: string;
  transferIn: string;
  transferOut: string;
  transferCount: number;
  transferTotal: string;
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

/** Fund flow only follows saldo, project and date filters so transfer pairs stay intact. */
export interface FundFlowFilters {
  saldoId?: string;
  projectId?: string;
  from?: string;
  to?: string;
}
