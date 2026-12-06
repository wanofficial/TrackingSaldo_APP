"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidateFinancialData } from "@/lib/cache";
import { projectService } from "@/services/project.service";
import type { ProjectInput, ProjectListParams, ProjectStatus } from "@/types/project";

const keys = {
  all: ["projects"] as const,
  list: (params: ProjectListParams) => ["projects", "list", params] as const,
  detail: (id?: string) => ["projects", "detail", id] as const,
};

export function useProjects(params: ProjectListParams) {
  return useQuery({
    queryKey: keys.list(params),
    queryFn: () => projectService.list(params),
  });
}

export function useProject(id?: string) {
  return useQuery({
    queryKey: keys.detail(id),
    queryFn: () => projectService.get(id!),
    enabled: Boolean(id),
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProjectInput) => projectService.create(input),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      toast.success("Proyek berhasil dibuat.");
    },
  });
}

export function useUpdateProject(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<ProjectInput>) => projectService.update(id, input),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      queryClient.invalidateQueries({ queryKey: keys.detail(id) });
      toast.success("Proyek berhasil diperbarui.");
    },
  });
}

export function useProjectStatus(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: ProjectStatus) => projectService.setStatus(id, status),
    onSuccess: (_data, status) => {
      void invalidateFinancialData(queryClient);
      queryClient.invalidateQueries({ queryKey: keys.detail(id) });
      toast.success(`Status proyek diubah menjadi ${status}.`);
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => projectService.remove(id),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      toast.success("Proyek berhasil dihapus.");
    },
  });
}
