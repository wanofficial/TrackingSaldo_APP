import {
  DEFAULT_MUSIC_API_BASE_URL,
  parseMusicPayloadText,
} from "@/lib/music";

export function musicApiBaseUrl(): string {
  const configured = process.env.MUSIC_API_BASE_URL?.trim();
  return (configured || DEFAULT_MUSIC_API_BASE_URL).replace(/\/+$/, "");
}

export function musicApiUrl(path: string): string {
  return `${musicApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

const JSON_TIMEOUT_MS = 15_000;
const STREAM_TIMEOUT_MS = 20_000;

/** JSON calls can use a signal that covers both headers and body. */
export async function requestMusicJson(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(musicApiUrl(path), {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(JSON_TIMEOUT_MS),
  });
}

/**
 * Audio can be long. The timeout only guards connection/headers; once the
 * upstream responds we clear it so the stream is not cut off mid-song.
 */
export async function requestMusicStream(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STREAM_TIMEOUT_MS);
  try {
    return await fetch(musicApiUrl(path), {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function readMusicPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  return parseMusicPayloadText(text);
}

export function musicError(status: number, code: string, message: string): Response {
  return Response.json(
    { success: false, error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export function musicUpstreamFailure(error: unknown): Response {
  console.error(
    "Music API request failed:",
    error instanceof Error ? error.message : String(error),
  );
  return musicError(
    502,
    "MUSIC_UPSTREAM_ERROR",
    "Layanan musik tidak dapat dihubungi. Coba lagi nanti.",
  );
}
