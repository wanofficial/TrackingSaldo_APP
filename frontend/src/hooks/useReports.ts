"use client";

import { useQuery } from "@tanstack/react-query";
import { reportService } from "@/services/report.service";
import type { FundFlowFilters, ReportFilters } from "@/types/report";

const keys = {
  summary: (filters: ReportFilters) => ["reports", "summary", filters] as const,
  fundFlow: (filters: FundFlowFilters) => ["reports", "fund-flow", filters] as const,
  monthly: (filters: ReportFilters) => ["reports", "monthly", filters] as const,
  catalog: (filters: ReportFilters) => ["reports", "by-catalog", filters] as const,
  project: (filters: ReportFilters) => ["reports", "by-project", filters] as const,
};

export function useReportSummary(filters: ReportFilters, enabled = true) {
  return useQuery({
    queryKey: keys.summary(filters),
    queryFn: () => reportService.summary(filters),
    enabled,
  });
}

export function useFundFlowReport(filters: FundFlowFilters, enabled = true) {
  return useQuery({
    queryKey: keys.fundFlow(filters),
    queryFn: () => reportService.fundFlow(filters),
    enabled,
  });
}

export function useMonthlyReport(filters: ReportFilters, enabled = true) {
  return useQuery({
    queryKey: keys.monthly(filters),
    queryFn: () => reportService.monthly(filters),
    enabled,
  });
}

export function useCatalogReport(filters: ReportFilters, enabled = true) {
  return useQuery({
    queryKey: keys.catalog(filters),
    queryFn: () => reportService.byCatalog(filters),
    enabled,
  });
}

export function useProjectReport(filters: ReportFilters, enabled = true) {
  return useQuery({
    queryKey: keys.project(filters),
    queryFn: () => reportService.byProject(filters),
    enabled,
  });
}
