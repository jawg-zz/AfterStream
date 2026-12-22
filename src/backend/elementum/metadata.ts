import {
  ElementumConfig,
  ElementumListItem,
  getElementumList,
  getElementumMovieDetails,
  getElementumSeasonDetails,
  getElementumShowDetails,
  searchElementum,
} from "@/backend/elementum/client";
import type { DetailedMeta } from "@/backend/metadata/getmeta";
import { MWMediaType } from "@/backend/metadata/types/mw";
import { usePreferencesStore } from "@/stores/preferences";
import { MediaItem } from "@/utils/mediaTypes";

export function getElementumConfig(): ElementumConfig | null {
  const preferences = usePreferencesStore.getState();
  if (!preferences.elementumEnabled || !preferences.elementumUrl.trim()) {
    return null;
  }
  return {
    url: preferences.elementumUrl,
    username: preferences.elementumUsername,
    password: preferences.elementumPassword,
  };
}

function listItemToMediaItem(
  item: ElementumListItem,
  type: "movie" | "show",
): MediaItem {
  return {
    id: String(item.tmdb_id),
    title: item.title,
    year: item.year,
    poster: item.poster ?? undefined,
    type,
  };
}

export async function getElementumDetailedMeta(
  config: ElementumConfig,
  type: MWMediaType,
  id: string,
  seasonId?: string,
): Promise<DetailedMeta | null> {
  if (type === MWMediaType.MOVIE) {
    const movie = await getElementumMovieDetails(config, id);
    return {
      meta: {
        title: movie.title,
        id: String(movie.tmdb_id),
        year: movie.year?.toString() ?? movie.release_date?.slice(0, 4),
        poster: movie.poster ?? undefined,
        overview: movie.overview ?? undefined,
        type: MWMediaType.MOVIE,
        seasons: undefined,
      },
      tmdbId: id,
    };
  }

  if (type !== MWMediaType.SERIES) return null;

  const show = await getElementumShowDetails(config, id);
  const seasons = (show.seasons ?? [])
    .slice()
    .sort((a, b) => a.season_number - b.season_number);
  const selectedSeason =
    seasons.find((season) => String(season.season_number) === seasonId) ??
    seasons.find((season) => season.season_number === 1) ??
    seasons[0];

  let seasonData: any;
  if (selectedSeason) {
    const season = await getElementumSeasonDetails(
      config,
      id,
      selectedSeason.season_number,
    );
    seasonData = {
      id: String(selectedSeason.season_number),
      number: selectedSeason.season_number,
      title:
        selectedSeason.name ??
        season.name ??
        `Season ${selectedSeason.season_number}`,
      episodes: (season.episodes ?? [])
        .slice()
        .sort((a, b) => a.episode_number - b.episode_number)
        .map((episode) => ({
          id: String(episode.tmdb_id),
          number: episode.episode_number,
          title: episode.name,
          air_date: episode.air_date ?? "",
          still_path: episode.still ?? null,
          overview: episode.overview ?? "",
        })),
    };
  }

  return {
    meta: {
      title: show.title,
      id: String(show.tmdb_id),
      year: show.year?.toString() ?? show.first_air_date?.slice(0, 4),
      poster: show.poster ?? undefined,
      overview: show.overview ?? undefined,
      type: MWMediaType.SERIES,
      seasons: seasons.map((season) => ({
        id: String(season.season_number),
        number: season.season_number,
        title: season.name ?? `Season ${season.season_number}`,
      })),
      seasonData,
    },
    tmdbId: id,
  };
}

export async function searchElementumMedia(
  config: ElementumConfig,
  query: string,
): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const [movies, shows] = await Promise.all([
    searchElementum(config, trimmed, "movie").catch(() => null),
    searchElementum(config, trimmed, "show").catch(() => null),
  ]);
  return [
    ...(movies?.items ?? []).map((item) => listItemToMediaItem(item, "movie")),
    ...(shows?.items ?? []).map((item) => listItemToMediaItem(item, "show")),
  ];
}

export async function getElementumListMedia(
  config: ElementumConfig,
  media: "movies" | "shows",
  list: string,
  limit = 12,
): Promise<MediaItem[]> {
  const response = await getElementumList(config, media, list, limit);
  const type = media === "movies" ? "movie" : "show";
  return response.items.map((item) => listItemToMediaItem(item, type));
}
