"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidateFinancialData } from "@/lib/cache";
import { saldoService } from "@/services/saldo.service";
import type { FundMutationInput, SaldoInput, SaldoListParams } from "@/types/saldo";

const keys = {
  all: ["saldos"] as const,
  list: (params: SaldoListParams) => ["saldos", "list", params] as const,
  detail: (id?: string) => ["saldos", "detail", id] as const,
};

export function useSaldos(params: SaldoListParams = {}) {
  return useQuery({
    queryKey: keys.list(params),
    queryFn: () => saldoService.list(params),
  });
}

export function useSaldo(id?: string) {
  return useQuery({
    queryKey: keys.detail(id),
    queryFn: () => saldoService.get(id!),
    enabled: Boolean(id),
  });
}

export function useCreateSaldo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaldoInput) => saldoService.create(input),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      toast.success("Saldo berhasil dibuat.");
    },
  });
}

export function useUpdateSaldo(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<SaldoInput>) => saldoService.update(id, input),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      queryClient.invalidateQueries({ queryKey: keys.detail(id) });
      toast.success("Saldo berhasil diperbarui.");
    },
  });
}

export function useAdjustSaldoFunds(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FundMutationInput) => saldoService.adjustFunds(id, input),
    onSuccess: (_data, input) => {
      void invalidateFinancialData(queryClient);
      queryClient.invalidateQueries({ queryKey: keys.detail(id) });
      toast.success(
        input.direction === "OUT" ? "Dana saldo berhasil ditarik." : "Dana saldo berhasil ditambahkan.",
      );
    },
  });
}

export function useDeleteSaldo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => saldoService.remove(id),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      toast.success("Saldo berhasil dihapus.");
    },
  });
}
