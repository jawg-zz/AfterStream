import { Icons } from "@/components/Icon";
import { SectionHeading } from "@/components/layout/SectionHeading";
import { MediaGrid } from "@/components/media/MediaGrid";
import { WatchedMediaCard } from "@/components/media/WatchedMediaCard";
import { filmToMediaItem, films } from "@/pages/openCinema/films";

export function OpenFilmsRow() {
  return (
    <section aria-label="Openly licensed films" className="my-8">
      <SectionHeading title="Openly licensed films" icon={Icons.PLAY} />
      <MediaGrid>
        {films.map((film) => (
          <WatchedMediaCard key={film.id} media={filmToMediaItem(film)} />
        ))}
      </MediaGrid>
    </section>
  );
}
