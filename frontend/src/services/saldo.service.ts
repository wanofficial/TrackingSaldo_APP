import { apiFetch, toQueryString } from "@/lib/api";
import type { PaginationMeta } from "@/types/api";
import type {
  FundMutationInput,
  SaldoDetail,
  SaldoInput,
  SaldoListParams,
  SaldoListResult,
  SaldoWithSummary,
} from "@/types/saldo";

export const saldoService = {
  async list(params: SaldoListParams = {}): Promise<SaldoListResult> {
    const response = await apiFetch<SaldoWithSummary[]>(
      `/saldos${toQueryString(params as Record<string, string | number | undefined>)}`,
    );
    return {
      items: response.data,
      meta: response.meta as unknown as PaginationMeta,
    };
  },

  async get(id: string): Promise<SaldoDetail> {
    const response = await apiFetch<SaldoDetail>(`/saldos/${id}`);
    return response.data;
  },

  async create(input: SaldoInput): Promise<SaldoWithSummary> {
    const response = await apiFetch<SaldoWithSummary>("/saldos", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async update(id: string, input: Partial<SaldoInput>): Promise<SaldoWithSummary> {
    const response = await apiFetch<SaldoWithSummary>(`/saldos/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async adjustFunds(id: string, input: FundMutationInput): Promise<SaldoWithSummary> {
    const response = await apiFetch<SaldoWithSummary>(`/saldos/${id}/funds`, {
      method: "POST",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async remove(id: string): Promise<void> {
    await apiFetch(`/saldos/${id}`, { method: "DELETE" });
  },
};
