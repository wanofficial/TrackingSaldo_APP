import { apiFetch, toQueryString } from "@/lib/api";
import type { PaginationMeta } from "@/types/api";
import type {
  Catalog,
  CatalogInput,
  CatalogListParams,
  CatalogListResult,
  CatalogStatus,
  CatalogWithSummary,
} from "@/types/catalog";

export const catalogService = {
  async list(projectId: string, params: CatalogListParams = {}): Promise<CatalogListResult> {
    const response = await apiFetch<CatalogListResult>(
      `/projects/${projectId}/catalogs${toQueryString(params as Record<string, string | number | undefined>)}`,
    );
    return {
      items: response.data.items,
      meta: response.meta as unknown as PaginationMeta,
    };
  },

  async get(projectId: string, id: string): Promise<CatalogWithSummary> {
    const response = await apiFetch<CatalogWithSummary>(`/projects/${projectId}/catalogs/${id}`);
    return response.data;
  },

  async create(projectId: string, input: CatalogInput): Promise<CatalogWithSummary> {
    const response = await apiFetch<CatalogWithSummary>(`/projects/${projectId}/catalogs`, {
      method: "POST",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async update(projectId: string, id: string, input: Partial<CatalogInput>): Promise<CatalogWithSummary> {
    const response = await apiFetch<CatalogWithSummary>(`/projects/${projectId}/catalogs/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async setStatus(projectId: string, id: string, status: CatalogStatus): Promise<Catalog> {
    const response = await apiFetch<Catalog>(`/projects/${projectId}/catalogs/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    return response.data;
  },

  async remove(projectId: string, id: string): Promise<void> {
    await apiFetch(`/projects/${projectId}/catalogs/${id}`, { method: "DELETE" });
  },
};
