import { API_BASE_URL, apiFetch, toQueryString } from "@/lib/api";
import type { PaginationMeta } from "@/types/api";
import type {
  TransactionInput,
  TransactionListParams,
  TransactionListResult,
  TransactionWithNames,
} from "@/types/transaction";

function toFormData(input: TransactionInput, file?: File | null): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined && value !== null) formData.append(key, String(value));
  }
  if (file) formData.append("attachment", file);
  return formData;
}

export const transactionService = {
  async list(params: TransactionListParams = {}): Promise<TransactionListResult> {
    const response = await apiFetch<TransactionListResult>(
      `/transactions${toQueryString(params as Record<string, string | number | undefined>)}`,
    );
    return {
      items: response.data.items,
      meta: response.meta as unknown as PaginationMeta & {
        summary: TransactionListResult["meta"]["summary"];
      },
    };
  },

  async get(id: string): Promise<TransactionWithNames> {
    const response = await apiFetch<TransactionWithNames>(`/transactions/${id}`);
    return response.data;
  },

  async create(input: TransactionInput, file?: File | null): Promise<TransactionWithNames> {
    const useForm = Boolean(file);
    const response = await apiFetch<TransactionWithNames>("/transactions", {
      method: "POST",
      body: useForm ? toFormData(input, file) : JSON.stringify(input),
    });
    return response.data;
  },

  async update(id: string, input: TransactionInput, file?: File | null): Promise<TransactionWithNames> {
    const useForm = Boolean(file);
    const response = await apiFetch<TransactionWithNames>(`/transactions/${id}`, {
      method: "PUT",
      body: useForm ? toFormData(input, file) : JSON.stringify(input),
    });
    return response.data;
  },

  async remove(id: string): Promise<void> {
    await apiFetch(`/transactions/${id}`, { method: "DELETE" });
  },

  attachmentUrl(id: string): string {
    return `${API_BASE_URL}/transactions/${id}/attachment`;
  },
};
