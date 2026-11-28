"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { transactionService } from "@/services/transaction.service";
import type { TransactionInput, TransactionListParams } from "@/types/transaction";

const keys = {
  all: ["transactions"] as const,
  list: (params: TransactionListParams) => ["transactions", "list", params] as const,
  detail: (id?: string) => ["transactions", "detail", id] as const,
};

function invalidateRelated(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: keys.all });
  // Catalog and project summary keys all start with "projects".
  queryClient.invalidateQueries({ queryKey: ["projects"] });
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
    mutationFn: ({ input, file }: { input: TransactionInput; file?: File | null }) =>
      transactionService.create(input, file),
    onSuccess: () => {
      invalidateRelated(queryClient);
      toast.success("Transaksi berhasil ditambahkan.");
    },
  });
}

export function useUpdateTransaction(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, file }: { input: TransactionInput; file?: File | null }) =>
      transactionService.update(id, input, file),
    onSuccess: () => {
      invalidateRelated(queryClient);
      queryClient.invalidateQueries({ queryKey: keys.detail(id) });
      toast.success("Transaksi berhasil diperbarui.");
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
