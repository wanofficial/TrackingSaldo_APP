import type { NextRequest } from "next/server";
import { extractMusicSongId } from "@/lib/music";
import {
  musicError,
  musicUpstreamFailure,
  readMusicPayload,
  requestMusicJson,
} from "@/lib/music-server";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (!query) {
    return musicError(400, "VALIDATION_ERROR", "Judul lagu atau URL wajib diisi.");
  }
  if (query.length > 300) {
    return musicError(400, "VALIDATION_ERROR", "Pencarian terlalu panjang.");
  }

  try {
    const response = await requestMusicJson(`/prepare/${encodeURIComponent(query)}`, {
      headers: { accept: "application/json, text/plain;q=0.9" },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return musicError(404, "MUSIC_NOT_FOUND", "Lagu tidak ditemukan.");
      }
      return musicError(
        502,
        "MUSIC_UPSTREAM_ERROR",
        "Layanan musik sedang bermasalah. Coba lagi nanti.",
      );
    }

    const payload = await readMusicPayload(response);
    const id = extractMusicSongId(payload);
    if (!id) {
      return musicError(404, "MUSIC_NOT_FOUND", "ID lagu tidak ditemukan pada respons API.");
    }

    return Response.json(
      { success: true, data: { id } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return musicUpstreamFailure(error);
  }
}
