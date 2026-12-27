import { apiFetch, apiFetchBlob, toQueryString } from "@/lib/api";
import type {
  CatalogReportRow,
  FundFlowFilters,
  FundFlowReport,
  MonthlyReportPoint,
  ProjectReportRow,
  ReportFilters,
  ReportTotals,
} from "@/types/report";

export const reportService = {
  async summary(filters: ReportFilters): Promise<ReportTotals> {
    const response = await apiFetch<ReportTotals>(`/reports/summary${toQueryString(filters)}`);
    return response.data;
  },

  async fundFlow(filters: FundFlowFilters): Promise<FundFlowReport> {
    const response = await apiFetch<FundFlowReport>(
      `/reports/fund-flow${toQueryString(filters)}`,
    );
    return response.data;
  },

  async monthly(filters: ReportFilters): Promise<MonthlyReportPoint[]> {
    const response = await apiFetch<MonthlyReportPoint[]>(`/reports/monthly${toQueryString(filters)}`);
    return response.data;
  },

  async byCatalog(filters: ReportFilters): Promise<CatalogReportRow[]> {
    const response = await apiFetch<CatalogReportRow[]>(`/reports/by-catalog${toQueryString(filters)}`);
    return response.data;
  },

  async byProject(filters: ReportFilters): Promise<ProjectReportRow[]> {
    const response = await apiFetch<ProjectReportRow[]>(`/reports/by-project${toQueryString(filters)}`);
    return response.data;
  },

  async excel(filters: ReportFilters): Promise<{ blob: Blob; filename?: string }> {
    return apiFetchBlob(`/reports/export${toQueryString(filters)}`);
  },

  async pdf(filters: ReportFilters): Promise<{ blob: Blob; filename?: string }> {
    return apiFetchBlob(`/reports/export/pdf${toQueryString(filters)}`);
  },
};
