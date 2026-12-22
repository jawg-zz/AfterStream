import { ElementumMediaRef } from "@/backend/elementum/client";
import { SourceQuality } from "@/stores/player/utils/qualities";

export interface ElementumMetaLike {
  type: "movie" | "show";
  tmdbId: string;
  season?: { number: number };
  episode?: { number: number };
}

export function getElementumMediaRef(
  meta: ElementumMetaLike | null | undefined,
): ElementumMediaRef | null {
  if (!meta || !/^\d+$/.test(meta.tmdbId)) return null;
  if (meta.type === "movie") {
    return { type: "movie", tmdbId: meta.tmdbId };
  }
  if (meta.season?.number === undefined || meta.episode?.number === undefined) {
    return null;
  }
  return {
    type: "show",
    tmdbId: meta.tmdbId,
    seasonNumber: meta.season.number,
    episodeNumber: meta.episode.number,
  };
}

export function getElementumMediaKey(media: ElementumMediaRef): string {
  if (media.type === "movie") return `movie:${media.tmdbId}`;
  return `show:${media.tmdbId}:s${media.seasonNumber}:e${media.episodeNumber}`;
}

export function elementumQualityFromResolution(
  resolution: string | null | undefined,
): SourceQuality {
  switch ((resolution ?? "").toLowerCase()) {
    case "4k":
      return "4k";
    case "2k":
    case "1080p":
      return "1080";
    case "720p":
      return "720";
    case "480p":
      return "480";
    case "240p":
      return "360";
    default:
      return "unknown";
  }
}

export function formatElementumBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}
