import { apiFetch, toQueryString } from "@/lib/api";
import type { PaginationMeta } from "@/types/api";
import type {
  Project,
  ProjectDetail,
  ProjectInput,
  ProjectListParams,
  ProjectListResult,
  ProjectStatus,
  ProjectWithSummary,
} from "@/types/project";

export const projectService = {
  async list(params: ProjectListParams = {}): Promise<ProjectListResult> {
    const response = await apiFetch<ProjectListResult>(
      `/projects${toQueryString(params as Record<string, string | number | undefined>)}`,
    );
    return {
      items: response.data.items,
      meta: response.meta as unknown as PaginationMeta,
    };
  },

  async get(id: string): Promise<ProjectDetail> {
    const response = await apiFetch<ProjectDetail>(`/projects/${id}`);
    return response.data;
  },

  async create(input: ProjectInput): Promise<ProjectWithSummary> {
    const response = await apiFetch<ProjectWithSummary>("/projects", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async update(id: string, input: Partial<ProjectInput>): Promise<ProjectWithSummary> {
    const response = await apiFetch<ProjectWithSummary>(`/projects/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async setStatus(id: string, status: ProjectStatus): Promise<Project> {
    const response = await apiFetch<Project>(`/projects/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    return response.data;
  },

  async remove(id: string): Promise<void> {
    await apiFetch(`/projects/${id}`, { method: "DELETE" });
  },
};
