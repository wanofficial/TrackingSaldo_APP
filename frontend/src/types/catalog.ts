import type { PaginationMeta } from "./api";

export type FlowType = "INCOME" | "EXPENSE";
export type CatalogStatus = "ACTIVE" | "INACTIVE";

export interface Catalog {
  id: string;
  projectId: string;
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
  sortBy?: "name" | "createdAt" | "status";
  sortOrder?: "asc" | "desc";
}

export interface CatalogListResult {
  items: CatalogWithSummary[];
  meta: PaginationMeta;
}
