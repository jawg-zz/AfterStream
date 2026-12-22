import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { ElementumConfig } from "@/backend/elementum/client";
import { getElementumListMedia } from "@/backend/elementum/metadata";
import { mediaItemToId } from "@/backend/metadata/tmdb";
import { Icons } from "@/components/Icon";
import { SectionHeading } from "@/components/layout/SectionHeading";
import { MediaCard } from "@/components/media/MediaCard";
import { usePreferencesStore } from "@/stores/preferences";
import { MediaItem } from "@/utils/mediaTypes";

type CatalogKind = "movies" | "shows";

const movieLists = ["popular", "trending", "top_rated"] as const;
const showLists = ["popular", "on_the_air", "top_rated"] as const;

type CatalogList = (typeof movieLists)[number] | (typeof showLists)[number];

export function ElementumRows(props: { mediaType: CatalogKind }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const enabled = usePreferencesStore((s) => s.elementumEnabled);
  const url = usePreferencesStore((s) => s.elementumUrl);
  const username = usePreferencesStore((s) => s.elementumUsername);
  const password = usePreferencesStore((s) => s.elementumPassword);
  const [rows, setRows] = useState<Partial<Record<CatalogList, MediaItem[]>>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !url.trim()) {
      setRows({});
      setError(null);
      return undefined;
    }
    let cancelled = false;
    const config: ElementumConfig = { url, username, password };
    const lists = (
      props.mediaType === "movies" ? movieLists : showLists
    ) as readonly CatalogList[];
    setError(null);
    Promise.all(
      lists.map((list) =>
        getElementumListMedia(config, props.mediaType, list, 12)
          .then((items) => [list, items] as const)
          .catch(() => [list, [] as MediaItem[]] as const),
      ),
    )
      .then((result) => {
        if (cancelled) return;
        const next: Partial<Record<CatalogList, MediaItem[]>> = {};
        let any = false;
        result.forEach(([list, items]) => {
          if (items.length > 0) any = true;
          next[list] = items;
        });
        setRows(next);
        if (!any) {
          setError(t("discover.elementum.unavailable"));
        }
      })
      .catch(() => {
        if (!cancelled) setError(t("discover.elementum.unavailable"));
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, password, props.mediaType, t, url, username]);

  const handleShowDetails = useCallback(
    (media: MediaItem) => {
      navigate(`/media/${encodeURIComponent(mediaItemToId(media))}`);
    },
    [navigate],
  );

  if (!enabled || !url.trim()) return null;

  const lists = (
    props.mediaType === "movies" ? movieLists : showLists
  ) as readonly CatalogList[];
  const hasRows = lists.some((list) => (rows[list]?.length ?? 0) > 0);

  if (!hasRows) {
    if (!error) return null;
    return (
      <section aria-label="Elementum" className="my-8">
        <SectionHeading
          title={t("discover.elementum.title")}
          icon={Icons.PLAY}
        />
        <p className="text-sm opacity-70">{error}</p>
      </section>
    );
  }

  return (
    <>
      {lists.map((list) => {
        const items = rows[list];
        if (!items || items.length === 0) return null;
        return (
          <section key={list} aria-label={`Elementum ${list}`} className="my-8">
            <SectionHeading
              title={t(`discover.elementum.${props.mediaType}.${list}`)}
              icon={Icons.PLAY}
            />
            <div className="flex gap-5 overflow-x-auto pb-4">
              {items.map((media) => (
                <div
                  key={`${media.type}:${media.id}`}
                  className="w-[10rem] md:w-[11.5rem] shrink-0"
                >
                  <MediaCard
                    media={media}
                    linkable
                    onShowDetails={handleShowDetails}
                  />
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
