import { RunOutput } from "@afterstream/providers";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useAsync } from "react-use";

import { getElementumMediaRef } from "@/backend/elementum/media";
import { getElementumConfig } from "@/backend/elementum/metadata";
import { DetailedMeta } from "@/backend/metadata/getmeta";
import { ElementumPlaybackAgent } from "@/components/player/elementum/ElementumPlaybackAgent";
import { usePlayer } from "@/components/player/hooks/usePlayer";
import { usePlayerMeta } from "@/components/player/hooks/usePlayerMeta";
import { convertProviderCaption } from "@/components/player/utils/captions";
import { convertRunoutputToSource } from "@/components/player/utils/convertRunoutputToSource";
import { useOverlayRouter } from "@/hooks/useOverlayRouter";
import { ScrapingItems, ScrapingSegment } from "@/hooks/useProviderScrape";
import { useQueryParam } from "@/hooks/useQueryParams";
import { NotFoundPage } from "@/pages/errors/NotFoundPage";
import { Film, filmMediaId, findFilmByMediaId } from "@/pages/openCinema/films";
import { MetaPart } from "@/pages/parts/player/MetaPart";
import { PlaybackErrorPart } from "@/pages/parts/player/PlaybackErrorPart";
import { PlayerPart } from "@/pages/parts/player/PlayerPart";
import { ResumePart } from "@/pages/parts/player/ResumePart";
import { ScrapeErrorPart } from "@/pages/parts/player/ScrapeErrorPart";
import { ScrapingPart } from "@/pages/parts/player/ScrapingPart";
import { SourceSelectPart } from "@/pages/parts/player/SourceSelectPart";
import { conf } from "@/setup/config";
import { useLastNonPlayerLink } from "@/stores/history";
import { PlayerMeta, playerStatus } from "@/stores/player/slices/source";
import { usePlayerStore } from "@/stores/player/store";
import { usePreferencesStore } from "@/stores/preferences";
import { getProgressPercentage, useProgressStore } from "@/stores/progress";
import { needsOnboarding } from "@/utils/onboarding";
import { parseTimestamp } from "@/utils/timestamp";

import { BlurEllipsis } from "./layouts/SubPageLayout";

export function RealPlayerView({ film }: { film?: Film } = {}) {
  const navigate = useNavigate();
  const params = useParams<{
    media: string;
    episode?: string;
    season?: string;
  }>();
  const [errorData, setErrorData] = useState<{
    sources: Record<string, ScrapingSegment>;
    sourceOrder: ScrapingItems[];
  } | null>(null);
  const [resumeFromSourceId, setResumeFromSourceId] = useState<string | null>(
    null,
  );
  const storeResumeFromSourceId = usePlayerStore((s) => s.resumeFromSourceId);
  const setResumeFromSourceIdInStore = usePlayerStore(
    (s) => s.setResumeFromSourceId,
  );
  const [startAtParam] = useQueryParam("t");
  const {
    status,
    playMedia,
    reset,
    setScrapeNotFound,
    shouldStartFromBeginning,
    setShouldStartFromBeginning,
    setStatus,
  } = usePlayer();
  const sourceId = usePlayerStore((s) => s.sourceId);
  const { playerMeta, setDirectMeta, setPlayerMeta, scrapeMedia } =
    usePlayerMeta();
  const backUrl = useLastNonPlayerLink();
  const manualSourceSelection = usePreferencesStore(
    (s) => s.manualSourceSelection,
  );
  const elementumEnabled = usePreferencesStore((s) => s.elementumEnabled);
  const elementumUrl = usePreferencesStore((s) => s.elementumUrl);
  const elementumReady = elementumEnabled && elementumUrl.trim().length > 0;
  const setLastSuccessfulSource = usePreferencesStore(
    (s) => s.setLastSuccessfulSource,
  );
  const router = useOverlayRouter("settings");
  const openedWatchPartyRef = useRef<boolean>(false);
  const autoOpenedElementumRef = useRef<string | null>(null);
  const progressItems = useProgressStore((s) => s.items);

  // Reset last successful source when leaving the player
  useEffect(() => {
    return () => {
      setLastSuccessfulSource(null);
    };
  }, [setLastSuccessfulSource]);

  // Reset resume from source ID when leaving the player
  useEffect(() => {
    return () => {
      setResumeFromSourceId(null);
      setResumeFromSourceIdInStore(null);
    };
  }, [setResumeFromSourceIdInStore]);

  const paramsData = JSON.stringify({
    media: params.media,
    season: params.season,
    episode: params.episode,
  });
  useEffect(() => {
    reset();
    openedWatchPartyRef.current = false;
    return () => {
      reset();
    };
  }, [paramsData, reset]);

  // Auto-open watch party menu if URL contains watchparty parameter
  useEffect(() => {
    if (openedWatchPartyRef.current) return;

    if (status === playerStatus.PLAYING) {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.has("watchparty")) {
        setTimeout(() => {
          router.navigate("/watchparty");
          openedWatchPartyRef.current = true;
        }, 1000);
      }
    }
  }, [status, router]);

  const metaChange = useCallback(
    (meta: PlayerMeta) => {
      if (meta?.type === "show")
        navigate(
          `/media/${params.media}/${meta.season?.tmdbId}/${meta.episode?.tmdbId}`,
        );
      else navigate(`/media/${params.media}`);
    },
    [navigate, params],
  );

  // Check if episode is more than 80% watched
  const shouldShowResumeScreen = useCallback(
    (meta: PlayerMeta) => {
      if (!meta?.tmdbId) return false;

      const item = progressItems[meta.tmdbId];
      if (!item) return false;

      if (meta.type === "movie") {
        if (!item.progress) return false;
        const percentage = getProgressPercentage(
          item.progress.watched,
          item.progress.duration,
        );
        return percentage > 80;
      }

      if (meta.type === "show" && meta.episode?.tmdbId) {
        const episode = item.episodes?.[meta.episode.tmdbId];
        if (!episode) return false;
        const percentage = getProgressPercentage(
          episode.progress.watched,
          episode.progress.duration,
        );
        return percentage > 80;
      }

      return false;
    },
    [progressItems],
  );

  const handleMetaReceived = useCallback(
    (detailedMeta: DetailedMeta, episodeId?: string) => {
      const resolvedMeta = setPlayerMeta(detailedMeta, episodeId);
      if (resolvedMeta && shouldShowResumeScreen(resolvedMeta)) {
        setStatus(playerStatus.RESUME);
      }
    },
    [shouldShowResumeScreen, setStatus, setPlayerMeta],
  );

  const handleResume = useCallback(() => {
    setStatus(playerStatus.SCRAPING);
  }, [setStatus]);

  const handleRestart = useCallback(() => {
    setShouldStartFromBeginning(true);
    setStatus(playerStatus.SCRAPING);
  }, [setShouldStartFromBeginning, setStatus]);

  const handleResumeScraping = useCallback(
    (startFromSourceId: string) => {
      // Set resume source first
      setResumeFromSourceId(startFromSourceId);
      setResumeFromSourceIdInStore(startFromSourceId);
      // Then change status in next tick to ensure re-render
      setTimeout(() => {
        setStatus(playerStatus.SCRAPING);
      }, 0);
    },
    [setStatus, setResumeFromSourceIdInStore],
  );

  // Sync store value to local state when it changes (e.g., from settings)
  // or when status changes to SCRAPING
  useEffect(() => {
    if (storeResumeFromSourceId && status === playerStatus.SCRAPING) {
      if (
        !resumeFromSourceId ||
        resumeFromSourceId !== storeResumeFromSourceId
      ) {
        setResumeFromSourceId(storeResumeFromSourceId);
      }
    }
  }, [storeResumeFromSourceId, resumeFromSourceId, status]);

  // When Elementum is enabled, open its stream picker as soon as the player
  // has metadata, instead of making the user pass through a provider error.
  useEffect(() => {
    if (!elementumReady || manualSourceSelection) return;
    if (status !== playerStatus.SCRAPING || !playerMeta) return;
    if (!getElementumMediaRef(playerMeta)) return;
    const key = [
      playerMeta.type,
      playerMeta.tmdbId,
      playerMeta.season?.number ?? "",
      playerMeta.episode?.number ?? "",
    ].join(":");
    if (autoOpenedElementumRef.current === key) return;
    autoOpenedElementumRef.current = key;
    router.open("/source/elementum");
  }, [elementumReady, manualSourceSelection, playerMeta, router, status]);

  useEffect(() => {
    if (status !== playerStatus.PLAYING || !autoOpenedElementumRef.current) {
      return;
    }
    autoOpenedElementumRef.current = null;
    router.close();
  }, [router, status]);

  const playAfterScrape = useCallback(
    (out: RunOutput | null) => {
      if (!out) return;

      let startAt: number | undefined;
      if (startAtParam) startAt = parseTimestamp(startAtParam) ?? undefined;

      // Clear failed sources and embeds when we successfully find a working source
      const playerStore = usePlayerStore.getState();
      playerStore.clearFailedSources();
      playerStore.clearFailedEmbeds();

      playMedia(
        convertRunoutputToSource(out),
        convertProviderCaption(out.stream.captions),
        out.sourceId,
        shouldStartFromBeginning ? 0 : startAt,
      );
      setShouldStartFromBeginning(false);
    },
    [
      playMedia,
      startAtParam,
      shouldStartFromBeginning,
      setShouldStartFromBeginning,
    ],
  );

  useEffect(() => {
    if (!film || status !== playerStatus.IDLE) return;
    const meta: PlayerMeta = {
      type: "movie",
      tmdbId: filmMediaId(film),
      title: film.title,
      releaseYear: film.year,
      poster: film.poster,
      overview: film.description,
    };
    setDirectMeta(meta);
    if (shouldShowResumeScreen(meta)) setStatus(playerStatus.RESUME);
  }, [film, status, setDirectMeta, setStatus, shouldShowResumeScreen]);

  useEffect(() => {
    if (
      !film ||
      status !== playerStatus.SCRAPING ||
      playerMeta?.tmdbId !== filmMediaId(film)
    )
      return;
    const startAt = startAtParam
      ? (parseTimestamp(startAtParam) ?? undefined)
      : undefined;
    playMedia(
      {
        type: "file",
        qualities: { unknown: { type: "mp4", url: film.videoUrl } },
      },
      [],
      "internet-archive",
      shouldStartFromBeginning ? 0 : startAt,
    );
    setShouldStartFromBeginning(false);
  }, [
    film,
    playerMeta,
    playMedia,
    setShouldStartFromBeginning,
    shouldStartFromBeginning,
    startAtParam,
    status,
  ]);

  return (
    <>
      <ElementumPlaybackAgent />
      <PlayerPart backUrl={backUrl} onMetaChange={metaChange} film={film}>
        {status !== playerStatus.PLAYING ? <BlurEllipsis /> : null}
        {status === playerStatus.IDLE && !film ? (
          <MetaPart onGetMeta={handleMetaReceived} />
        ) : null}
        {status === playerStatus.RESUME ? (
          <ResumePart
            onResume={handleResume}
            onRestart={handleRestart}
            onMetaChange={metaChange}
          />
        ) : null}
        {status === playerStatus.SCRAPING && scrapeMedia && !film ? (
          manualSourceSelection ? (
            <SourceSelectPart media={scrapeMedia} />
          ) : (
            <ScrapingPart
              key={`scraping-${resumeFromSourceId || storeResumeFromSourceId || "default"}`}
              media={scrapeMedia}
              startFromSourceId={
                resumeFromSourceId || storeResumeFromSourceId || undefined
              }
              onResult={(sources, sourceOrder) => {
                setErrorData({
                  sourceOrder,
                  sources,
                });
                setScrapeNotFound();
                // Clear resume state after scraping
                setResumeFromSourceId(null);
                setResumeFromSourceIdInStore(null);
              }}
              onGetStream={playAfterScrape}
            />
          )
        ) : null}
        {status === playerStatus.SCRAPE_NOT_FOUND && errorData ? (
          <ScrapeErrorPart data={errorData} />
        ) : null}
        {status === playerStatus.PLAYBACK_ERROR ? (
          <PlaybackErrorPart
            directSource={!!film}
            onResume={film ? undefined : handleResumeScraping}
            currentSourceId={sourceId}
          />
        ) : null}
      </PlayerPart>
    </>
  );
}

function ProviderPlayerView() {
  const loc = useLocation();
  const { loading, error, value } = useAsync(() => {
    return needsOnboarding();
  });

  if (error) throw new Error("Failed to detect onboarding");
  if (loading) return null;
  if (value)
    return (
      <Navigate
        replace
        to={{
          pathname: "/onboarding",
          search: `redirect=${encodeURIComponent(loc.pathname)}`,
        }}
      />
    );
  return <RealPlayerView />;
}

export function PlayerView() {
  const { media, season, episode } = useParams();
  const film = !season && !episode ? findFilmByMediaId(media) : undefined;
  if (film) return <RealPlayerView key={film.id} film={film} />;
  const hasElementumMetadata = Boolean(getElementumConfig());
  if (
    (!conf().TMDB_READ_API_KEY && !hasElementumMetadata) ||
    media?.startsWith("open-film-")
  ) {
    return <NotFoundPage />;
  }
  return <ProviderPlayerView />;
}

export default PlayerView;
