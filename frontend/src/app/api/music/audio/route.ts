import type { NextRequest } from "next/server";
import {
  musicError,
  musicUpstreamFailure,
  requestMusicStream,
} from "@/lib/music-server";

const FORWARDED_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
];

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return musicError(400, "VALIDATION_ERROR", "ID lagu wajib diisi.");
  }
  if (id.length > 300) {
    return musicError(400, "VALIDATION_ERROR", "ID lagu tidak valid.");
  }

  const range = request.headers.get("range");
  try {
    const upstream = await requestMusicStream(`/audio/${encodeURIComponent(id)}`, {
      headers: {
        accept: "audio/*,application/octet-stream;q=0.9,*/*;q=0.8",
        ...(range ? { range } : {}),
      },
      redirect: "follow",
    });

    if (!upstream.ok && upstream.status !== 206) {
      if (upstream.status === 404) {
        return musicError(404, "MUSIC_NOT_FOUND", "Audio lagu tidak ditemukan.");
      }
      return musicError(
        502,
        "MUSIC_UPSTREAM_ERROR",
        "Audio lagu sedang tidak tersedia. Coba lagi nanti.",
      );
    }

    const headers = new Headers();
    for (const name of FORWARDED_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (!headers.has("content-type")) headers.set("content-type", "audio/mpeg");
    headers.set("cache-control", "no-store");

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    return musicUpstreamFailure(error);
  }
}
