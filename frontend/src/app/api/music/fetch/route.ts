import type { NextRequest } from "next/server";
import { normalizeMusicSong } from "@/lib/music";
import {
  musicApiBaseUrl,
  musicError,
  musicUpstreamFailure,
  readMusicPayload,
  requestMusicJson,
} from "@/lib/music-server";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return musicError(400, "VALIDATION_ERROR", "ID lagu wajib diisi.");
  }
  if (id.length > 300) {
    return musicError(400, "VALIDATION_ERROR", "ID lagu tidak valid.");
  }

  try {
    const response = await requestMusicJson(`/fetch/${encodeURIComponent(id)}`, {
      headers: { accept: "application/json" },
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
    const song = normalizeMusicSong(payload, {
      id,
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
