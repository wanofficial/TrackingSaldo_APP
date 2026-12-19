import type { NextRequest } from "next/server";
import { extractMusicSongId, normalizeMusicSong } from "@/lib/music";
import {
  musicApiBaseUrl,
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
    const prepareResponse = await requestMusicJson(
      `/prepare/${encodeURIComponent(query)}`,
      { headers: { accept: "application/json, text/plain;q=0.9" } },
    );

    if (!prepareResponse.ok) {
      if (prepareResponse.status === 404) {
        return musicError(404, "MUSIC_NOT_FOUND", "Lagu tidak ditemukan.");
      }
      return musicError(
        502,
        "MUSIC_UPSTREAM_ERROR",
        "Layanan musik sedang bermasalah. Coba lagi nanti.",
      );
    }

    const preparePayload = await readMusicPayload(prepareResponse);
    const songId = extractMusicSongId(preparePayload);
    if (!songId) {
      return musicError(404, "MUSIC_NOT_FOUND", "Lagu tidak ditemukan.");
    }

    let detailPayload: unknown = null;
    try {
      const detailResponse = await requestMusicJson(`/fetch/${encodeURIComponent(songId)}`, {
        headers: { accept: "application/json" },
      });
      if (detailResponse.ok) detailPayload = await readMusicPayload(detailResponse);
    } catch (error) {
      // The prepare step already gave us an ID, so keep the player usable even
      // when the detail endpoint is temporarily unavailable.
      console.warn(
        "Music detail request failed:",
        error instanceof Error ? error.message : String(error),
      );
    }

    const song = normalizeMusicSong(detailPayload, {
      id: songId,
      title: query,
      baseUrl: musicApiBaseUrl(),
    });
    if (!song) {
      return musicError(502, "MUSIC_INVALID_RESPONSE", "Respons layanan musik tidak dikenali.");
    }

    return Response.json(
      { success: true, data: song },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return musicUpstreamFailure(error);
  }
}
