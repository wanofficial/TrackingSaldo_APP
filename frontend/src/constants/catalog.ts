import type { CatalogStatus, FlowType } from "@/types/catalog";

export const flowTypeLabels: Record<FlowType, string> = {
  INCOME: "Pemasukan",
  EXPENSE: "Pengeluaran",
};

export const flowTypeStyles: Record<FlowType, string> = {
  INCOME: "bg-[#e7f6f0] text-income",
  EXPENSE: "bg-[#fdecef] text-expense",
};

export const catalogStatusLabels: Record<CatalogStatus, string> = {
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
};

export const catalogStatusStyles: Record<CatalogStatus, string> = {
  ACTIVE: "bg-blush text-primary-deep",
  INACTIVE: "bg-[#f6f1f3] text-muted",
};
