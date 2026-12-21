import type { MediaItem } from "@/utils/mediaTypes";

export const films = [
  {
    id: "big-buck-bunny",
    title: "Big Buck Bunny",
    year: 2008,
    minutes: 10,
    genre: "Comedy",
    description:
      "A gentle giant of a rabbit turns the tables on three woodland bullies.",
    credit: "Blender Foundation",
    projectUrl: "https://peach.blender.org/",
    poster: "https://archive.org/services/img/BigBuckBunny_124",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    videoUrl:
      "https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4",
  },
  {
    id: "elephants-dream",
    title: "Elephants Dream",
    year: 2006,
    minutes: 11,
    genre: "Science fiction",
    description:
      "Two travelers explore a vast machine, but they can't agree on what it means or what it wants.",
    credit: "Blender Foundation and Netherlands Media Art Institute",
    projectUrl: "https://orange.blender.org/",
    poster: "https://archive.org/services/img/ElephantsDream",
    license: "CC BY 2.5",
    licenseUrl: "https://creativecommons.org/licenses/by/2.5/",
    videoUrl: "https://archive.org/download/ElephantsDream/ed_1024.mp4",
  },
  {
    id: "sintel",
    title: "Sintel",
    year: 2010,
    minutes: 15,
    genre: "Fantasy",
    description:
      "A young traveler searches for the dragon she rescued and befriended.",
    credit: "Blender Foundation",
    projectUrl: "https://durian.blender.org/",
    poster: "https://archive.org/services/img/Sintel",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    videoUrl:
      "https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4",
  },
] as const;

export type Film = (typeof films)[number];

export function filmMediaId(film: Film): string {
  return `open-film-${film.id}`;
}

export function findFilmByMediaId(mediaId?: string): Film | undefined {
  return films.find((film) => filmMediaId(film) === mediaId);
}

export function filmToMediaItem(film: Film): MediaItem {
  return {
    id: filmMediaId(film),
    title: film.title,
    year: film.year,
    poster: film.poster,
    type: "movie",
  };
}

export function searchFilms(query: string): MediaItem[] {
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const terms = normalize(query).split(" ").filter(Boolean);
  if (terms.length === 0) return [];
  return films
    .filter((film) => {
      const text = normalize(
        [film.title, film.year, film.genre, film.description].join(" "),
      );
      return terms.every((term) => text.includes(term));
    })
    .map(filmToMediaItem);
}
