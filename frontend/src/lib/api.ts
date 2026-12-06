import type { ApiEnvelope } from "@/types/api";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "/api";

let unauthorizedHandler: (() => void) | null = null;

/** Registered by AuthProvider; auth endpoints themselves are excluded. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function checkUnauthorized(path: string, status: number, code?: string): void {
  if (path.startsWith("/auth/")) return;
  if (status === 401 || code === "UNAUTHORIZED") unauthorizedHandler?.();
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiEnvelope<T>> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store",
      headers: {
        ...(init?.body && !(init.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError("Tidak dapat terhubung ke server. Coba lagi nanti.", 0);
  }

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !payload?.success) {
    checkUnauthorized(path, response.status, payload?.error?.code);
    throw new ApiError(
      payload?.error?.message ?? "Terjadi kesalahan. Silakan coba lagi.",
      response.status,
      payload?.error?.details,
    );
  }
  return payload;
}

export async function apiFetchBlob(
  path: string,
): Promise<{ blob: Blob; filename?: string }> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Tidak dapat terhubung ke server. Coba lagi nanti.", 0);
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as ApiEnvelope<unknown> | null;
    checkUnauthorized(path, response.status, payload?.error?.code);
    throw new ApiError(
      payload?.error?.message ?? "Gagal mengunduh berkas.",
      response.status,
      payload?.error?.details,
    );
  }

  const disposition = response.headers.get("content-disposition");
  const rawFilename =
    disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ??
    disposition?.match(/filename="?([^";]+)"?/i)?.[1];
  let filename: string | undefined;
  if (rawFilename) {
    try {
      filename = decodeURIComponent(rawFilename);
    } catch {
      filename = rawFilename;
    }
  }
  return { blob: await response.blob(), filename };
}

export function toQueryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
