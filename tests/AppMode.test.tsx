import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { searchForMedia } from "@/backend/metadata/search";
import {
  generateQuickSearchMediaUrl,
  mediaItemToId,
} from "@/backend/metadata/tmdb";
import { TMDBContentTypes } from "@/backend/metadata/types/tmdb";
import {
  findFilmByMediaId,
  filmToMediaItem,
  films,
} from "@/pages/openCinema/films";
import { AppMode } from "@/setup/AppMode";
import { conf } from "@/setup/config";

const { multiSearch } = vi.hoisted(() => ({ multiSearch: vi.fn() }));
vi.mock("@/backend/metadata/tmdb", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backend/metadata/tmdb")>()),
  multiSearch,
}));
vi.mock("@/setup/FullApp", () => ({
  default: () => <h1>Regular AfterStream</h1>,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  multiSearch.mockReset();
});

describe("AfterStream startup with optional TMDB", () => {
  it.each(["\t", " fake-test-token "])(
    "uses the regular app shell with token %j",
    async (token) => {
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      vi.stubGlobal("__CONFIG__", { VITE_TMDB_READ_API_KEY: token });
      expect(conf().TMDB_READ_API_KEY).toBe(token.trim() || null);
      const container = document.createElement("div");
      const root = createRoot(container);
      try {
        await act(async () => root.render(<AppMode />));
        await vi.waitFor(() =>
          expect(container.querySelector("h1")?.textContent).toBe(
            "Regular AfterStream",
          ),
        );
      } finally {
        await act(async () => root.unmount());
      }
    },
  );
});

describe("built-in film catalog", () => {
  it("uses distinct native media IDs and the existing complete Archive MP4s", () => {
    const urls = [
      "https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4",
      "https://archive.org/download/ElephantsDream/ed_1024.mp4",
      "https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4",
    ];
    expect(films.map((film) => film.videoUrl)).toEqual(urls);
    expect(films.map((film) => film.license)).toEqual([
      "CC BY 3.0",
      "CC BY 2.5",
      "CC BY 3.0",
    ]);
    expect(films.map((film) => mediaItemToId(filmToMediaItem(film)))).toEqual([
      "open-film-big-buck-bunny",
      "open-film-elephants-dream",
      "open-film-sintel",
    ]);
    for (const film of films)
      expect(findFilmByMediaId(mediaItemToId(filmToMediaItem(film)))).toBe(
        film,
      );
    expect(findFilmByMediaId("open-film-unknown")).toBeUndefined();
    expect(
      mediaItemToId({ id: "123", type: "movie", title: "An unrelated movie" }),
    ).toBe("tmdb-movie-123-an-unrelated-movie");
  });

  it("searches by title, year and genre without calling TMDB for blank configuration", async () => {
    vi.stubGlobal("__CONFIG__", { VITE_TMDB_READ_API_KEY: "  " });
    await expect(searchForMedia({ searchQuery: "  BuCk  " })).resolves.toEqual([
      filmToMediaItem(films[0]),
    ]);
    await expect(
      searchForMedia({ searchQuery: "2010 FANTASY" }),
    ).resolves.toEqual([filmToMediaItem(films[2])]);
    await expect(
      searchForMedia({ searchQuery: "not in the catalog" }),
    ).resolves.toEqual([]);
    await expect(
      searchForMedia({ searchQuery: "tmdb:123:movie" }),
    ).resolves.toEqual([]);
    await expect(generateQuickSearchMediaUrl("Elephants Dream")).resolves.toBe(
      "/media/open-film-elephants-dream",
    );
    await expect(
      generateQuickSearchMediaUrl("unknown title"),
    ).resolves.toBeUndefined();
    expect(multiSearch).not.toHaveBeenCalled();
  });

  it("preserves configured TMDB search results alongside matching built-in films", async () => {
    vi.stubGlobal("__CONFIG__", { VITE_TMDB_READ_API_KEY: "token" });
    multiSearch.mockResolvedValue([
      {
        id: 123,
        media_type: TMDBContentTypes.MOVIE,
        title: "A TMDB film about Sintel",
        overview: "Remote result",
        release_date: "2022-01-01",
        poster_path: "/example.jpg",
      },
    ]);
    const results = await searchForMedia({ searchQuery: "sintel" });
    expect(multiSearch).toHaveBeenCalledWith("sintel");
    expect(results.map(mediaItemToId)).toEqual([
      "open-film-sintel",
      "tmdb-movie-123-a-tmdb-film-about-sintel",
    ]);
  });
});
