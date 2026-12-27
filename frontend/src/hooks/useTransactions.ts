"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidateFinancialData } from "@/lib/cache";
import { transactionService } from "@/services/transaction.service";
import type {
  TransactionInput,
  TransactionListParams,
  TransferTransactionInput,
} from "@/types/transaction";

const keys = {
  all: ["transactions"] as const,
  list: (params: TransactionListParams) => ["transactions", "list", params] as const,
  detail: (id?: string) => ["transactions", "detail", id] as const,
};

function invalidateRelated(queryClient: ReturnType<typeof useQueryClient>) {
  void invalidateFinancialData(queryClient);
}

export function useTransactions(params: TransactionListParams, enabled = true) {
  return useQuery({
    queryKey: keys.list(params),
    queryFn: () => transactionService.list(params),
    enabled,
  });
}

export function useTransaction(id?: string) {
  return useQuery({
    queryKey: keys.detail(id),
    queryFn: () => transactionService.get(id!),
    enabled: Boolean(id),
  });
}

export function useCreateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, files }: { input: TransactionInput; files?: File[] }) =>
      transactionService.create(input, files),
    onSuccess: () => {
      invalidateRelated(queryClient);
      toast.success("Transaksi berhasil ditambahkan.");
    },
  });
}

export function useUpdateTransaction(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, files }: { input: TransactionInput; files?: File[] }) =>
      transactionService.update(id, input, files),
    onSuccess: () => {
      invalidateRelated(queryClient);
      queryClient.invalidateQueries({ queryKey: keys.detail(id) });
      toast.success("Transaksi berhasil diperbarui.");
    },
  });
}

export function useTransferTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TransferTransactionInput) => transactionService.transfer(input),
    onSuccess: (result) => {
      invalidateRelated(queryClient);
      toast.success(
        `Transfer berhasil: pengeluaran di ${result.expense.projectName} dan pemasukan di ${result.income.projectName}.`,
      );
    },
  });
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => transactionService.remove(id),
    onSuccess: () => {
      invalidateRelated(queryClient);
      toast.success("Transaksi berhasil dihapus.");
    },
  });
}
