export const DEFAULT_MUSIC_API_BASE_URL = "https://bhindi1.ddns.net/music/api";

export interface MusicSong {
  id: string;
  title: string;
  artist: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  audioUrl: string | null;
  youtubeUrl: string | null;
  spotifyUrl: string | null;
}

type JsonRecord = Record<string, unknown>;

const NESTED_KEYS = [
  "data",
  "result",
  "song",
  "track",
  "response",
  "payload",
  "item",
  "urls",
  "links",
  "downloads",
  "sources",
  "streams",
  "media",
  "metadata",
  "info",
];

const TITLE_KEYS = [
  "title",
  "song_title",
  "songTitle",
  "video_title",
  "videoTitle",
  "track_name",
  "trackName",
  "name",
];

const ARTIST_KEYS = ["artist", "artists", "author", "channel", "uploader", "creator", "singer"];

const THUMBNAIL_KEYS = [
  "thumbnail_url",
  "thumbnailUrl",
  "thumbnail",
  "cover_url",
  "coverUrl",
  "cover",
  "image_url",
  "imageUrl",
  "image",
  "artwork_url",
  "artworkUrl",
  "artwork",
  "album_art",
  "albumArt",
  "album_cover",
  "albumCover",
];

const AUDIO_KEYS = [
  "audio_url",
  "audioUrl",
  "audio_link",
  "audioLink",
  "audio",
  "stream_url",
  "streamUrl",
  "stream_link",
  "streamLink",
  "stream",
  "download_url",
  "downloadUrl",
  "download",
  "play_url",
  "playUrl",
  "media_url",
  "mediaUrl",
  "mp3_url",
  "mp3Url",
  "mp3",
];

const GENERIC_AUDIO_KEYS = ["url"];

const YOUTUBE_KEYS = [
  "youtube_url",
  "youtubeUrl",
  "youtube_link",
  "youtubeLink",
  "youtube",
  "yt_url",
  "ytUrl",
  "video_url",
  "videoUrl",
];

const SPOTIFY_KEYS = ["spotify_url", "spotifyUrl", "spotify", "spotify_link", "spotifyLink"];

const DURATION_KEYS = [
  "duration_seconds",
  "durationSeconds",
  "duration",
  "length",
  "duration_ms",
  "durationMs",
  "length_seconds",
];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstArrayItem(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function hasSongFields(record: JsonRecord): boolean {
  return [
    ...TITLE_KEYS,
    ...ARTIST_KEYS,
    ...THUMBNAIL_KEYS,
    ...AUDIO_KEYS,
    ...YOUTUBE_KEYS,
    ...SPOTIFY_KEYS,
    ...DURATION_KEYS,
  ].some((key) => key in record);
}

/**
 * The API may wrap its payload in `data`, `result`, `song`, etc. Unwrap those
 * containers, but keep a record intact when it already looks like song data.
 */
export function unwrapMusicPayload(value: unknown, depth = 0): unknown {
  const candidate = firstArrayItem(value);
  if (depth > 5 || !isRecord(candidate)) return candidate;
  if (hasSongFields(candidate)) return candidate;

  for (const key of NESTED_KEYS) {
    const nested = candidate[key];
    if (nested === null || nested === undefined || nested === "") continue;
    if (isRecord(nested) || Array.isArray(nested) || typeof nested === "string" || typeof nested === "number") {
      const unwrapped = unwrapMusicPayload(nested, depth + 1);
      if (unwrapped !== null && unwrapped !== undefined && unwrapped !== "") return unwrapped;
    }
  }

  return candidate;
}

function collectRecords(value: unknown, depth = 0): JsonRecord[] {
  const candidate = firstArrayItem(value);
  if (depth > 5 || !isRecord(candidate)) return [];
  const records = [candidate];
  for (const key of NESTED_KEYS) {
    const nested = candidate[key];
    if (isRecord(nested) || Array.isArray(nested)) {
      records.push(...collectRecords(nested, depth + 1));
    }
  }
  return records;
}

function pickString(record: JsonRecord, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" || typeof value === "number") {
      const text = String(value).trim();
      if (text) return text;
    }
    if (Array.isArray(value)) {
      const parts = value
        .map((item) => {
          if (typeof item === "string" || typeof item === "number") return String(item).trim();
          if (isRecord(item)) {
            const name = item.name ?? item.title ?? item.text;
            if (typeof name === "string" && name.trim()) return name.trim();
          }
          return "";
        })
        .filter(Boolean);
      if (parts.length > 0) return parts.join(", ");
    }
    if (isRecord(value)) {
      const nested =
        typeof value.name === "string"
          ? value.name
          : typeof value.title === "string"
            ? value.title
            : typeof value.url === "string"
              ? value.url
              : null;
      if (nested?.trim()) return nested.trim();
    }
  }
  return null;
}

function normalizeUrl(value: string, baseUrl?: string): string | null {
  let candidate = value.trim();
  if (!candidate) return null;
  if (candidate.startsWith("//")) candidate = `https:${candidate}`;
  if (candidate.startsWith("/") && baseUrl) {
    try {
      candidate = new URL(candidate, baseUrl).toString();
    } catch {
      return null;
    }
  }
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function pickUrl(record: JsonRecord, keys: string[], baseUrl?: string): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") {
      const url = normalizeUrl(value, baseUrl);
      if (url) return url;
    }
    if (isRecord(value)) {
      const nested =
        typeof value.url === "string"
          ? value.url
          : typeof value.href === "string"
            ? value.href
            : typeof value.src === "string"
              ? value.src
              : null;
      if (nested) {
        const url = normalizeUrl(nested, baseUrl);
        if (url) return url;
      }
    }
  }
  return null;
}

function parseDuration(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value > 10_000 ? value / 1000 : value;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const numeric = Number(text);
    return numeric > 10_000 ? numeric / 1000 : numeric;
  }
  const parts = text.split(":").map((part) => Number(part));
  if (parts.length >= 2 && parts.length <= 3 && parts.every(Number.isFinite)) {
    return parts.reduce((total, part) => total * 60 + part, 0);
  }
  return null;
}

function pickDuration(record: JsonRecord): number | null {
  for (const key of DURATION_KEYS) {
    if (!(key in record)) continue;
    const parsed = parseDuration(record[key]);
    if (parsed !== null) return parsed;
  }
  return null;
}

function idFromRecord(record: JsonRecord): string | null {
  for (const key of ["id", "song_id", "songId", "songID", "video_id", "videoId", "track_id", "trackId", "key", "uuid"]) {
    const value = record[key];
    if (typeof value === "string" || typeof value === "number") {
      const id = String(value).trim();
      if (id) return id;
    }
  }
  return null;
}

function idFromValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") {
    const id = String(value).trim();
    return id || null;
  }
  if (!isRecord(value)) return null;
  const direct = idFromRecord(value);
  if (direct) return direct;
  for (const key of NESTED_KEYS) {
    const nested = value[key];
    if (isRecord(nested) || Array.isArray(nested) || typeof nested === "string" || typeof nested === "number") {
      const id = idFromValue(nested);
      if (id) return id;
    }
  }
  return null;
}

export function extractMusicSongId(payload: unknown): string | null {
  const unwrapped = unwrapMusicPayload(payload);
  const direct = idFromValue(unwrapped);
  if (direct) return direct;
  for (const record of collectRecords(payload)) {
    const id = idFromRecord(record);
    if (id) return id;
  }
  return null;
}

export function parseMusicPayloadText(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

export function normalizeMusicSong(
  payload: unknown,
  fallback: { id?: string | null; title?: string | null; baseUrl?: string } = {},
): MusicSong | null {
  const unwrapped = unwrapMusicPayload(payload);
  const records = collectRecords(payload);
  const record = isRecord(unwrapped) ? unwrapped : null;
  const candidates = record && !records.includes(record) ? [record, ...records] : records;

  const id = extractMusicSongId(payload) ?? fallback.id?.trim() ?? null;
  if (!id) return null;

  const pickFromCandidates = <T>(picker: (item: JsonRecord) => T | null): T | null => {
    if (record) {
      const value = picker(record);
      if (value !== null) return value;
    }
    for (const item of candidates) {
      if (item === record) continue;
      const value = picker(item);
      if (value !== null) return value;
    }
    return null;
  };

  const title =
    pickFromCandidates((item) => pickString(item, TITLE_KEYS)) ??
    fallback.title?.trim() ??
    id;

  const artist = pickFromCandidates((item) => pickString(item, ARTIST_KEYS));

  const thumbnailUrl = pickFromCandidates((item) =>
    pickUrl(item, THUMBNAIL_KEYS, fallback.baseUrl),
  );

  const audioUrl =
    pickFromCandidates((item) => pickUrl(item, AUDIO_KEYS, fallback.baseUrl)) ??
    pickFromCandidates((item) => pickUrl(item, GENERIC_AUDIO_KEYS, fallback.baseUrl));

  const youtubeUrl = pickFromCandidates((item) =>
    pickUrl(item, YOUTUBE_KEYS, fallback.baseUrl),
  );

  const spotifyUrl = pickFromCandidates((item) =>
    pickUrl(item, SPOTIFY_KEYS, fallback.baseUrl),
  );

  const durationSeconds = pickFromCandidates((item) => pickDuration(item));

  return {
    id,
    title,
    artist,
    thumbnailUrl,
    durationSeconds,
    audioUrl,
    youtubeUrl,
    spotifyUrl,
  };
}

export function formatMusicTime(value: number | null | undefined): string {
  if (!value || !Number.isFinite(value) || value < 0) return "0:00";
  const totalSeconds = Math.floor(value);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
