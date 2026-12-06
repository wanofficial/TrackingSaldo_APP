"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidateFinancialData } from "@/lib/cache";
import { catalogService } from "@/services/catalog.service";
import type { CatalogInput, CatalogListParams, CatalogStatus } from "@/types/catalog";

const keys = {
  all: (projectId: string) => ["projects", projectId, "catalogs"] as const,
  list: (projectId: string, params: CatalogListParams) =>
    ["projects", projectId, "catalogs", "list", params] as const,
  detail: (projectId: string, id?: string) =>
    ["projects", projectId, "catalogs", "detail", id] as const,
};

export function useCatalogs(projectId: string, params: CatalogListParams) {
  return useQuery({
    queryKey: keys.list(projectId, params),
    queryFn: () => catalogService.list(projectId, params),
    enabled: Boolean(projectId),
  });
}

export function useCatalog(projectId: string, id?: string) {
  return useQuery({
    queryKey: keys.detail(projectId, id),
    queryFn: () => catalogService.get(projectId, id!),
    enabled: Boolean(projectId && id),
  });
}

export function useCreateCatalog(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CatalogInput) => catalogService.create(projectId, input),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      toast.success("Katalog berhasil dibuat.");
    },
  });
}

export function useUpdateCatalog(projectId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<CatalogInput>) => catalogService.update(projectId, id, input),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      toast.success("Katalog berhasil diperbarui.");
    },
  });
}

export function useCatalogStatus(projectId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: CatalogStatus) => catalogService.setStatus(projectId, id, status),
    onSuccess: (_data, status) => {
      void invalidateFinancialData(queryClient);
      toast.success(`Katalog ${status === "ACTIVE" ? "diaktifkan" : "dinonaktifkan"}.`);
    },
  });
}

export function useDeleteCatalog(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => catalogService.remove(projectId, id),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      toast.success("Katalog berhasil dihapus.");
    },
  });
}
