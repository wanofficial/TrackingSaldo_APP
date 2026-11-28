import type { PaginationMeta } from "./api";

export type FlowType = "INCOME" | "EXPENSE";
export type CatalogStatus = "ACTIVE" | "INACTIVE";

export interface Catalog {
  id: string;
  projectId: string;
  code: string;
  name: string;
  type: FlowType;
  description: string | null;
  status: CatalogStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogSummary {
  transactionCount: number;
  totalAmount: string;
}

export interface CatalogWithSummary extends Catalog {
  summary: CatalogSummary;
}

export interface CatalogInput {
  code: string;
  name: string;
  type: FlowType;
  description?: string | null;
  status?: CatalogStatus;
}

export interface CatalogListParams {
  page?: number;
  limit?: number;
  search?: string;
  type?: FlowType;
  status?: CatalogStatus;
  sortBy?: "code" | "name" | "createdAt" | "status";
  sortOrder?: "asc" | "desc";
}

export interface CatalogListResult {
  items: CatalogWithSummary[];
  meta: PaginationMeta;
}
