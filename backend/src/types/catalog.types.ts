import type { CatalogStatus, FlowType } from "@prisma/client";

export interface CatalogRecord {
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

export interface CatalogWithSummary extends CatalogRecord {
  summary: CatalogSummary;
}

export interface ListCatalogsResult {
  items: CatalogWithSummary[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
