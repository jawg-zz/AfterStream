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
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    videoUrl:
      "https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4",
  },
] as const;

export type Film = (typeof films)[number];
