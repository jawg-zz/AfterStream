export interface ElementumConfig {
  url: string;
  username?: string | null;
  password?: string | null;
}

export interface ElementumSystemInfo {
  version: string;
  auth_required: boolean;
  language: string;
  kodi_connected: boolean;
  settings_source: string;
  tracker?: {
    id: string;
    name: string;
    authorized: boolean;
    logins: number;
  };
}

export interface ElementumStream {
  uri: string;
  name: string;
  provider: string;
  size_bytes: number | null;
  info_hash: string | null;
  seeds: number;
  peers: number;
  resolution: string | null;
  rip: string | null;
  codec: string | null;
  audio: string | null;
  language: string | null;
  multi_provider?: boolean;
}

export interface ElementumStreamCompatibility {
  browserFriendly: boolean;
  warnings: string[];
  rank: number;
}

const HEVC_NAME_PATTERN =
  /(?:^|[^a-z0-9])(?:h\.?265|hevc|x265)(?:[^a-z0-9]|$)/i;
const H264_NAME_PATTERN = /(?:^|[^a-z0-9])(?:h\.?264|x264)(?:[^a-z0-9]|$)/i;

export function getElementumStreamCompatibility(
  stream: ElementumStream,
): ElementumStreamCompatibility {
  const name = stream.name ?? "";
  const codec = (stream.codec ?? "").toUpperCase();
  const audio = (stream.audio ?? "").toUpperCase();
  const hevc = codec === "H.265" || HEVC_NAME_PATTERN.test(name);
  const h264 =
    codec === "H.264" ||
    (!hevc && (H264_NAME_PATTERN.test(name) || /yts|yify/i.test(name)));
  const badAudio =
    audio === "DTS" || audio.startsWith("DTS ") || audio === "AC3";
  const large = (stream.size_bytes ?? 0) > 8 * 1024 * 1024 * 1024;
  const browserFriendly = h264 && !hevc && !badAudio && !large;

  const warnings: string[] = [];
  if (hevc) warnings.push("H.265 video usually won't play in browsers");
  else if (!h264) warnings.push("Browser support unknown");
  if (audio === "DTS" || audio.startsWith("DTS ")) {
    warnings.push("DTS audio is not supported");
  } else if (audio === "AC3") {
    warnings.push("AC3 audio may not play");
  }
  if (large) warnings.push("Large file; slow to start");

  let rank = 0;
  if (!browserFriendly) {
    if (hevc) rank = 4;
    else if (badAudio || large) rank = 2;
    else if (h264) rank = 1;
    else rank = 3;
  }
  return { browserFriendly, warnings, rank };
}

export type ElementumPlaybackState =
  | "resolving"
  | "choosing_file"
  | "buffering"
  | "ready"
  | "error"
  | "stopped";

export interface ElementumPlaybackFile {
  index: number;
  name: string;
  size_bytes: number;
}

export interface ElementumPlaybackSession {
  id: string;
  state: ElementumPlaybackState;
  buffer_progress: number;
  download_rate: number;
  seeds: number;
  peers: number;
  resume_s: number | null;
  files?: ElementumPlaybackFile[];
  stream_url?: string;
  error?: { code: string; message: string } | null;
}

export interface ElementumMediaRef {
  type: "movie" | "show";
  tmdbId: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

export class ElementumApiError extends Error {
  status: number;

  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ElementumApiError";
    this.status = status;
    this.code = code;
  }
}

export function normalizeElementumUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) throw new Error("Elementum server URL is not set");
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}

function getAuthHeader(config: ElementumConfig): string | undefined {
  if (!config.username && !config.password) return undefined;
  const value = `${config.username ?? ""}:${config.password ?? ""}`;
  return `Basic ${btoa(value)}`;
}

async function elementumRequest<T>(
  config: ElementumConfig,
  path: string,
  init: RequestInit = {},
  timeoutMs = 15000,
): Promise<T> {
  const base = normalizeElementumUrl(config.url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  const auth = getAuthHeader(config);
  if (auth) headers.set("Authorization", auth);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${base}/api${path}`, {
      ...init,
      headers,
      signal: controller.signal,
      credentials: "omit",
    });
  } catch (err) {
    throw new ElementumApiError(
      err instanceof Error ? err.message : "Could not reach Elementum",
      0,
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 204) return undefined as T;

  let body: any = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response, handled below.
  }

  if (!response.ok) {
    throw new ElementumApiError(
      body?.error?.message ?? `Elementum request failed (${response.status})`,
      response.status,
      body?.error?.code,
    );
  }

  return body as T;
}

export function testElementumConnection(config: ElementumConfig) {
  return elementumRequest<ElementumSystemInfo>(config, "/system/info");
}

function isPlayableElementumUri(uri: string) {
  return /^(magnet:|https?:\/\/)/i.test(uri);
}

export function prepareElementumStreams(
  streams: ElementumStream[],
): ElementumStream[] {
  const order: string[] = [];
  const selected = new Map<string, ElementumStream>();

  streams.forEach((stream) => {
    const hashKey = stream.info_hash?.toLowerCase();
    const key =
      hashKey ?? (isPlayableElementumUri(stream.uri) ? stream.uri : null);
    if (!key) return;

    if (!selected.has(key)) {
      order.push(key);
      selected.set(key, null as unknown as ElementumStream);
    }

    if (isPlayableElementumUri(stream.uri)) {
      selected.set(key, stream);
      return;
    }

    if (!selected.get(key) && stream.info_hash) {
      selected.set(key, {
        ...stream,
        uri: `magnet:?xt=urn:btih:${stream.info_hash}&dn=${encodeURIComponent(stream.name)}`,
      });
    }
  });

  return order
    .map((key) => selected.get(key))
    .filter((stream): stream is ElementumStream => Boolean(stream))
    .map((stream, index) => ({ stream, index }))
    .sort((a, b) => {
      const rankDiff =
        getElementumStreamCompatibility(a.stream).rank -
        getElementumStreamCompatibility(b.stream).rank;
      return rankDiff || a.index - b.index;
    })
    .map(({ stream }) => stream);
}

export function getElementumStreams(
  config: ElementumConfig,
  media: ElementumMediaRef,
) {
  if (!/^\d+$/.test(media.tmdbId)) {
    throw new Error("Elementum requires a numeric TMDB id");
  }
  let path: string;
  if (media.type === "movie") {
    path = `/movies/${media.tmdbId}/streams`;
  } else {
    if (media.seasonNumber === undefined || media.episodeNumber === undefined) {
      throw new Error("Season and episode are required for shows");
    }
    path = `/shows/${media.tmdbId}/seasons/${media.seasonNumber}/episodes/${media.episodeNumber}/streams`;
  }
  return elementumRequest<ElementumStream[]>(config, path, {}, 65000).then(
    prepareElementumStreams,
  );
}

export function startElementumPlayback(
  config: ElementumConfig,
  media: ElementumMediaRef,
  uri: string,
  fileIndex?: number,
) {
  const body: Record<string, unknown> = {
    uri,
    type: media.type === "movie" ? "movie" : "episode",
    tmdb_id: Number(media.tmdbId),
  };
  if (media.type === "show") {
    body.season = media.seasonNumber;
    body.episode = media.episodeNumber;
  }
  if (fileIndex !== undefined) body.file_index = fileIndex;
  return elementumRequest<ElementumPlaybackSession>(
    config,
    "/playback",
    { method: "POST", body: JSON.stringify(body) },
    45000,
  );
}

export function getElementumPlayback(
  config: ElementumConfig,
  sessionId: string,
) {
  return elementumRequest<ElementumPlaybackSession>(
    config,
    `/playback/${encodeURIComponent(sessionId)}`,
  );
}

export function reportElementumProgress(
  config: ElementumConfig,
  sessionId: string,
  progress: { position_s: number; duration_s: number; paused: boolean },
) {
  return elementumRequest<void>(
    config,
    `/playback/${encodeURIComponent(sessionId)}/progress`,
    { method: "POST", body: JSON.stringify(progress), keepalive: true },
  );
}

export function stopElementumPlayback(
  config: ElementumConfig,
  sessionId: string,
) {
  return elementumRequest<void>(
    config,
    `/playback/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" },
  );
}

/**
 * Elementum builds stream links with the address it sees locally. Rewrite the
 * origin to the HTTPS address the browser is already using so playback is not
 * blocked as mixed content.
 */
export function resolveElementumStreamUrl(
  config: ElementumConfig,
  streamUrl: string,
  streamBaseUrl?: string,
): string {
  const base = new URL(
    normalizeElementumUrl(streamBaseUrl?.trim() || config.url),
  );
  const url = new URL(streamUrl);
  url.protocol = base.protocol;
  url.hostname = base.hostname;
  url.port = base.port;
  return url.toString();
}

export interface ElementumListItem {
  tmdb_id: number;
  title: string;
  year?: number;
  poster?: string | null;
  type?: "movie" | "show";
}

export interface ElementumListResponse {
  items: ElementumListItem[];
  page: number;
  limit: number;
  total_pages: number;
  total_results?: number;
}

export interface ElementumMovieDetails {
  tmdb_id: number;
  title: string;
  year?: number;
  release_date?: string | null;
  poster?: string | null;
  overview?: string | null;
}

export interface ElementumSeasonSummary {
  season_number: number;
  name?: string | null;
  episode_count?: number;
}

export interface ElementumShowDetails {
  tmdb_id: number;
  title: string;
  year?: number;
  first_air_date?: string | null;
  poster?: string | null;
  overview?: string | null;
  seasons?: ElementumSeasonSummary[];
}

export interface ElementumEpisode {
  tmdb_id: number;
  episode_number: number;
  season_number: number;
  name: string;
  air_date?: string | null;
  still?: string | null;
  overview?: string | null;
}

export interface ElementumSeasonDetails {
  season_number: number;
  name?: string | null;
  episodes?: ElementumEpisode[];
}

export function getElementumMovieDetails(
  config: ElementumConfig,
  tmdbId: string,
) {
  return elementumRequest<ElementumMovieDetails>(
    config,
    `/movies/${encodeURIComponent(tmdbId)}`,
  );
}

export function getElementumShowDetails(
  config: ElementumConfig,
  tmdbId: string,
) {
  return elementumRequest<ElementumShowDetails>(
    config,
    `/shows/${encodeURIComponent(tmdbId)}`,
  );
}

export function getElementumSeasonDetails(
  config: ElementumConfig,
  tmdbId: string,
  seasonNumber: number,
) {
  return elementumRequest<ElementumSeasonDetails>(
    config,
    `/shows/${encodeURIComponent(tmdbId)}/seasons/${seasonNumber}`,
  );
}

export function searchElementum(
  config: ElementumConfig,
  query: string,
  type: "movie" | "show",
) {
  const params = new URLSearchParams({ query, type });
  return elementumRequest<ElementumListResponse>(
    config,
    `/search?${params.toString()}`,
  );
}

export function getElementumList(
  config: ElementumConfig,
  media: "movies" | "shows",
  list: string,
  limit = 12,
) {
  const params = new URLSearchParams({ limit: String(limit) });
  return elementumRequest<ElementumListResponse>(
    config,
    `/${media}/lists/${encodeURIComponent(list)}?${params.toString()}`,
  );
}
