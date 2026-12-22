export interface ElementumGatewayJob {
  id: string;
  status: "queued" | "probing" | "running" | "ready" | "error";
  progress: number;
  mode: string | null;
  error: string | null;
  fileUrl: string | null;
}

export function normalizeGatewayUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) throw new Error("Gateway URL is not set");
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}

async function gatewayRequest<T>(
  gatewayUrl: string,
  path: string,
  init: RequestInit = {},
  timeoutMs = 20000,
): Promise<T> {
  const base = normalizeGatewayUrl(gatewayUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        body?.error ?? `Gateway request failed (${response.status})`,
      );
    }
    return body as T;
  } finally {
    clearTimeout(timeout);
  }
}

export function prepareGatewayJob(
  gatewayUrl: string,
  sourceUrl: string,
  cacheKey: string,
  hint: Record<string, unknown>,
) {
  return gatewayRequest<ElementumGatewayJob>(
    gatewayUrl,
    "/prepare",
    {
      method: "POST",
      body: JSON.stringify({ sourceUrl, cacheKey, hint }),
    },
    30000,
  );
}

export function getGatewayJob(gatewayUrl: string, id: string) {
  return gatewayRequest<ElementumGatewayJob>(
    gatewayUrl,
    `/status/${encodeURIComponent(id)}`,
  );
}

export function gatewayStreamUrl(gatewayUrl: string, id: string) {
  return `${normalizeGatewayUrl(gatewayUrl)}/file/${encodeURIComponent(id)}`;
}

export function getElementumStreamCacheKey(
  media: {
    type: string;
    tmdbId: string;
    seasonNumber?: number;
    episodeNumber?: number;
  },
  infoHash: string | null,
  uri: string,
  streamUrl: string,
  fileIndex?: number,
): string {
  const urlIndex = /\/api\/stream\/[^/]+\/(\d+)/.exec(streamUrl)?.[1];
  return [
    media.type,
    media.tmdbId,
    media.seasonNumber ?? "",
    media.episodeNumber ?? "",
    infoHash ?? uri,
    fileIndex ?? urlIndex ?? "0",
    "v1",
  ]
    .join(":")
    .slice(0, 300);
}
