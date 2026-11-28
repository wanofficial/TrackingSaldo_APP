import type { FlowType } from "@/types/catalog";

export const flowTypeLabels: Record<FlowType, string> = {
  INCOME: "Pemasukan",
  EXPENSE: "Pengeluaran",
};

export const flowTypeStyles: Record<FlowType, string> = {
  INCOME: "bg-[#e7f6f0] text-income",
  EXPENSE: "bg-[#fdecef] text-expense",
};
