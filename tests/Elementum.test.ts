import { describe, expect, it } from "vitest";

import {
  ElementumStream,
  getElementumStreamCompatibility,
  normalizeElementumUrl,
  prepareElementumStreams,
  resolveElementumStreamUrl,
} from "@/backend/elementum/client";
import {
  elementumQualityFromResolution,
  formatElementumBytes,
  getElementumMediaKey,
  getElementumMediaRef,
} from "@/backend/elementum/media";

describe("Elementum helpers", () => {
  it("normalizes server URLs", () => {
    expect(normalizeElementumUrl(" elementum.spidmax.win/ ")).toBe(
      "https://elementum.spidmax.win",
    );
    expect(normalizeElementumUrl("http://localhost:65220///")).toBe(
      "http://localhost:65220",
    );
    expect(() => normalizeElementumUrl("  ")).toThrow();
  });

  it("rewrites stream links to the configured HTTPS origin", () => {
    expect(
      resolveElementumStreamUrl(
        { url: "https://elementum.spidmax.win" },
        "http://127.0.0.1:65220/api/stream/abc/3?exp=1&sig=xyz",
      ),
    ).toBe(
      "https://elementum.spidmax.win/api/stream/abc/3?exp=1&sig=xyz",
    );
  });

  it("builds media refs only for numeric TMDB ids", () => {
    expect(
      getElementumMediaRef({ type: "movie", tmdbId: "603" }),
    ).toEqual({ type: "movie", tmdbId: "603" });
    expect(
      getElementumMediaRef({
        type: "show",
        tmdbId: "1396",
        season: { number: 1 },
        episode: { number: 2 },
      }),
    ).toEqual({
      type: "show",
      tmdbId: "1396",
      seasonNumber: 1,
      episodeNumber: 2,
    });
    expect(
      getElementumMediaRef({ type: "movie", tmdbId: "open-film-sintel" }),
    ).toBeNull();
    expect(
      getElementumMediaRef({ type: "show", tmdbId: "1396" }),
    ).toBeNull();
  });

  it("keys episodes distinctly", () => {
    expect(
      getElementumMediaKey({
        type: "show",
        tmdbId: "1396",
        seasonNumber: 2,
        episodeNumber: 5,
      }),
    ).toBe("show:1396:s2:e5");
    expect(getElementumMediaKey({ type: "movie", tmdbId: "603" })).toBe(
      "movie:603",
    );
  });

  it("maps resolutions and sizes for display", () => {
    expect(elementumQualityFromResolution("4K")).toBe("4k");
    expect(elementumQualityFromResolution("1080p")).toBe("1080");
    expect(elementumQualityFromResolution("240p")).toBe("360");
    expect(elementumQualityFromResolution(null)).toBe("unknown");
    expect(formatElementumBytes(1997159792)).toBe("1.9 GB");
    expect(formatElementumBytes(null)).toBe("");
  });
});


describe("Elementum stream normalization", () => {
  const base: ElementumStream = {
    uri: "magnet:?xt=urn:btih:abc",
    name: "Movie 1080p",
    provider: "YTS",
    size_bytes: 100,
    info_hash: "abc",
    seeds: 10,
    peers: 2,
    resolution: "1080p",
    rip: "Blu-Ray",
    codec: "H.264",
    audio: "AAC",
    language: "en",
  };

  it("dedupes and prefers real magnet links over local .torrent paths", () => {
    const result = prepareElementumStreams([
      { ...base, uri: "/data/tmp/abc.torrent" },
      { ...base, uri: "magnet:?xt=urn:btih:abc&dn=Movie" },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].uri).toContain("magnet:");
    expect(result[0].uri).toContain("dn=Movie");
  });

  it("turns a unique .torrent path into a magnet and drops unusable entries", () => {
    const result = prepareElementumStreams([
      { ...base, uri: "/data/tmp/abc.torrent", name: "Movie 1080p" },
      { ...base, uri: "/data/tmp/other.torrent", info_hash: null, name: "No hash" },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].uri).toBe(
      "magnet:?xt=urn:btih:abc&dn=Movie%201080p",
    );
  });
});


describe("Elementum browser compatibility ranking", () => {
  const base: ElementumStream = {
    uri: "magnet:?xt=urn:btih:abc",
    name: "Movie 1080p",
    provider: "YTS",
    size_bytes: 100,
    info_hash: "abc",
    seeds: 10,
    peers: 2,
    resolution: "1080p",
    rip: "Blu-Ray",
    codec: "H.264",
    audio: "AAC",
    language: "en",
  };

  it("marks H.264/AAC MP4-friendly streams as browser friendly", () => {
    expect(getElementumStreamCompatibility(base)).toMatchObject({
      browserFriendly: true,
      rank: 0,
    });
    expect(getElementumStreamCompatibility({ ...base, audio: "AC3" })).toMatchObject({
      browserFriendly: false,
      rank: 2,
    });
    expect(getElementumStreamCompatibility({ ...base, codec: "H.265" }).browserFriendly).toBe(false);
  });

  it("sorts browser-friendly streams ahead of H.265 releases", () => {
    const result = prepareElementumStreams([
      { ...base, info_hash: "hevc", uri: "magnet:?xt=urn:btih:hevc", codec: "H.265" },
      { ...base, info_hash: "h264", uri: "magnet:?xt=urn:btih:h264" },
    ]);
    expect(result[0].info_hash).toBe("h264");
    expect(result[1].info_hash).toBe("hevc");
  });
});

describe("direct Elementum stream host", () => {
  it("rewrites stream links to a separate DNS-only hostname", () => {
    expect(
      resolveElementumStreamUrl(
        { url: "https://elementum.spidmax.win" },
        "http://elementum.spidmax.win/api/stream/abc/0?exp=1&sig=x",
        "https://stream.spidmax.win",
      ),
    ).toBe("https://stream.spidmax.win/api/stream/abc/0?exp=1&sig=x");
  });
});
