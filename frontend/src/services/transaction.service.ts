import { API_BASE_URL, apiFetch, toQueryString } from "@/lib/api";
import type { PaginationMeta } from "@/types/api";
import type {
  TransactionInput,
  TransactionListParams,
  TransactionListResult,
  TransactionWithNames,
  TransferTransactionInput,
  TransferTransactionsResult,
} from "@/types/transaction";

function toFormData(input: TransactionInput, files: File[] = []): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    // null (e.g. clearing the optional catalog) must be sent as an empty field
    // so the validator can tell it apart from an omitted field on update.
    formData.append(key, value === null ? "" : String(value));
  }
  for (const file of files) formData.append("attachments", file);
  return formData;
}

export const transactionService = {
  async list(params: TransactionListParams = {}): Promise<TransactionListResult> {
    const response = await apiFetch<TransactionWithNames[]>(
      `/transactions${toQueryString(params as Record<string, string | number | undefined>)}`,
    );
    return {
      items: response.data,
      meta: response.meta as unknown as PaginationMeta & {
        summary: TransactionListResult["meta"]["summary"];
      },
    };
  },

  async get(id: string): Promise<TransactionWithNames> {
    const response = await apiFetch<TransactionWithNames>(`/transactions/${id}`);
    return response.data;
  },

  async create(input: TransactionInput, files: File[] = []): Promise<TransactionWithNames> {
    const useForm = files.length > 0;
    const response = await apiFetch<TransactionWithNames>("/transactions", {
      method: "POST",
      body: useForm ? toFormData(input, files) : JSON.stringify(input),
    });
    return response.data;
  },

  async update(id: string, input: TransactionInput, files: File[] = []): Promise<TransactionWithNames> {
    const useForm = files.length > 0;
    const response = await apiFetch<TransactionWithNames>(`/transactions/${id}`, {
      method: "PUT",
      body: useForm ? toFormData(input, files) : JSON.stringify(input),
    });
    return response.data;
  },

  async transfer(input: TransferTransactionInput): Promise<TransferTransactionsResult> {
    const response = await apiFetch<TransferTransactionsResult>("/transactions/transfer", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return response.data;
  },

  async remove(id: string): Promise<void> {
    await apiFetch(`/transactions/${id}`, { method: "DELETE" });
  },

  attachmentUrl(
    id: string,
    attachmentId?: string,
    options: { preview?: boolean } = {},
  ): string {
    const url = attachmentId
      ? `${API_BASE_URL}/transactions/${id}/attachments/${attachmentId}`
      : `${API_BASE_URL}/transactions/${id}/attachment`;
    return options.preview ? `${url}?preview=1` : url;
  },
};
