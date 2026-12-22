import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  ElementumConfig,
  ElementumPlaybackFile,
  ElementumStream,
  getElementumPlayback,
  getElementumStreamCompatibility,
  getElementumStreams,
  normalizeElementumUrl,
  resolveElementumStreamUrl,
  startElementumPlayback,
  stopElementumPlayback,
} from "@/backend/elementum/client";
import {
  gatewayStreamUrl,
  getElementumStreamCacheKey,
  getGatewayJob,
  prepareGatewayJob,
} from "@/backend/elementum/gateway";
import {
  elementumQualityFromResolution,
  formatElementumBytes,
  getElementumMediaKey,
  getElementumMediaRef,
} from "@/backend/elementum/media";
import { Button } from "@/components/buttons/Button";
import { Icons } from "@/components/Icon";
import { Loading } from "@/components/layout/Loading";
import { usePlayer } from "@/components/player/hooks/usePlayer";
import { Menu } from "@/components/player/internals/ContextMenu";
import { SelectableLink } from "@/components/player/internals/ContextMenu/Links";
import { useElementumPlaybackStore } from "@/stores/elementum";
import { usePlayerStore } from "@/stores/player/store";
import { usePreferencesStore } from "@/stores/preferences";

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function probePlayableUrl(url: string, timeoutMs = 15000): Promise<boolean> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    let settled = false;
    let timer: number | undefined;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      resolve(ok);
    };

    timer = window.setTimeout(() => finish(false), timeoutMs);
    video.addEventListener(
      "loadedmetadata",
      () => finish(video.videoWidth > 0),
      { once: true },
    );
    video.addEventListener("error", () => finish(false), { once: true });
    video.src = url;
    video.load();
  });
}

function isSameStream(a: ElementumStream, b: ElementumStream) {
  return (
    (a.info_hash &&
      b.info_hash &&
      a.info_hash.toLowerCase() === b.info_hash.toLowerCase()) ||
    a.uri === b.uri
  );
}

type ElementumSortMode = "best" | "seeds" | "size";

interface ElementumProgressState {
  state: string;
  bufferProgress: number;
  downloadRate: number;
  seeds: number;
  gatewayProgress?: number;
  gatewayMode?: string;
}

export function ElementumSourceView(props: {
  onBack: () => void;
  onPlayed?: () => void;
}) {
  const { t } = useTranslation();
  const meta = usePlayerStore((s) => s.meta);
  const { playMedia } = usePlayer();
  const url = usePreferencesStore((s) => s.elementumUrl);
  const username = usePreferencesStore((s) => s.elementumUsername);
  const password = usePreferencesStore((s) => s.elementumPassword);
  const gatewayUrl = usePreferencesStore((s) => s.elementumGatewayUrl);
  const streamBaseUrl = usePreferencesStore((s) => s.elementumStreamUrl);
  const config: ElementumConfig = useMemo(
    () => ({ url, username, password }),
    [url, username, password],
  );
  const mediaRef = useMemo(() => getElementumMediaRef(meta), [meta]);

  const [streams, setStreams] = useState<ElementumStream[] | null>(null);
  const [onlyBrowserFriendly, setOnlyBrowserFriendly] = useState(false);
  const [sortMode, setSortMode] = useState<ElementumSortMode>("best");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeStream, setActiveStream] = useState<ElementumStream | null>(
    null,
  );
  const [files, setFiles] = useState<ElementumPlaybackFile[] | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ElementumProgressState | null>(null);

  const runIdRef = useRef(0);
  const sessionRef = useRef<string | null>(null);
  const handedOffRef = useRef(false);
  const fallbackQueueRef = useRef<ElementumStream[]>([]);
  const startStreamRef = useRef<
    ((stream: ElementumStream, fileIndex?: number) => Promise<void>) | null
  >(null);

  const visibleStreams = useMemo(
    () =>
      (streams ?? []).filter(
        (stream) =>
          !onlyBrowserFriendly ||
          getElementumStreamCompatibility(stream).browserFriendly,
      ),
    [onlyBrowserFriendly, streams],
  );

  const sortedStreams = useMemo(() => {
    const list = [...visibleStreams];
    if (sortMode === "seeds") {
      list.sort((a, b) => b.seeds - a.seeds);
    } else if (sortMode === "size") {
      list.sort(
        (a, b) =>
          (a.size_bytes ?? Number.MAX_SAFE_INTEGER) -
          (b.size_bytes ?? Number.MAX_SAFE_INTEGER),
      );
    }
    return list;
  }, [sortMode, visibleStreams]);

  const readyCount = useMemo(
    () =>
      (streams ?? []).filter(
        (stream) => getElementumStreamCompatibility(stream).browserFriendly,
      ).length,
    [streams],
  );

  const primaryStream = useMemo(
    () =>
      visibleStreams.find(
        (stream) => getElementumStreamCompatibility(stream).browserFriendly,
      ) ?? null,
    [visibleStreams],
  );

  const stopPendingSession = useCallback(() => {
    runIdRef.current += 1;
    fallbackQueueRef.current = [];
    if (sessionRef.current && !handedOffRef.current) {
      const id = sessionRef.current;
      sessionRef.current = null;
      stopElementumPlayback(config, id).catch(() => {
        // The session may already have expired or been replaced by a new one.
      });
    }
  }, [config]);

  useEffect(() => {
    return () => stopPendingSession();
  }, [stopPendingSession]);

  useEffect(() => {
    let cancelled = false;
    setStreams(null);
    setLoadError(null);
    setStartError(null);
    setFiles(null);
    setActiveStream(null);
    setProgress(null);
    setOnlyBrowserFriendly(false);
    setSortMode("best");
    fallbackQueueRef.current = [];
    if (!mediaRef) return undefined;
    if (!config.url) {
      setLoadError(t("player.menus.elementum.notConfigured"));
      return undefined;
    }
    setLoading(true);
    getElementumStreams(config, mediaRef)
      .then((result) => {
        if (!cancelled) setStreams(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Elementum request failed",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [config, mediaRef, t]);

  const startStream = useCallback(
    async (stream: ElementumStream, fileIndex?: number) => {
      if (!mediaRef) return;
      const runId = runIdRef.current + 1;
      runIdRef.current = runId;
      handedOffRef.current = false;
      setActiveStream(stream);
      setFiles(null);
      setStartError(null);
      setProgress({
        state: "resolving",
        bufferProgress: 0,
        downloadRate: 0,
        seeds: stream.seeds,
      });
      try {
        let session = await startElementumPlayback(
          config,
          mediaRef,
          stream.uri,
          fileIndex,
        );
        if (runIdRef.current !== runId) {
          stopElementumPlayback(config, session.id).catch(() => {});
          return;
        }
        let autoPickedFile = false;
        while (runIdRef.current === runId) {
          sessionRef.current = session.id;
          if (session.state === "ready") {
            if (!session.stream_url) {
              throw new Error("Elementum did not return a stream URL");
            }
            const directUrl = resolveElementumStreamUrl(
              config,
              session.stream_url,
              streamBaseUrl,
            );
            setProgress((prev) =>
              prev ? { ...prev, state: "probing" } : prev,
            );
            const directPlayable = await probePlayableUrl(directUrl);
            if (runIdRef.current !== runId) return;
            let streamUrl = directUrl;
            if (!directPlayable) {
              if (!gatewayUrl.trim()) {
                throw new Error(t("player.menus.elementum.probeFailed"));
              }
              const cacheKey = getElementumStreamCacheKey(
                mediaRef,
                stream.info_hash,
                stream.uri,
                session.stream_url,
              );
              let job = await prepareGatewayJob(
                gatewayUrl,
                directUrl,
                cacheKey,
                {
                  codec: stream.codec,
                  audio: stream.audio,
                  name: stream.name,
                  resolution: stream.resolution,
                },
              );
              while (job.status !== "ready") {
                if (job.status === "error") {
                  throw new Error(job.error || "Stream conversion failed");
                }
                const gatewayProgress = job.progress;
                const gatewayMode = job.mode ?? undefined;
                setProgress((prev) =>
                  prev
                    ? {
                        ...prev,
                        state: "transcoding",
                        gatewayProgress,
                        gatewayMode,
                      }
                    : prev,
                );
                await sleep(2000);
                if (runIdRef.current !== runId) return;
                const keep = await getElementumPlayback(
                  config,
                  session.id,
                ).catch(() => null);
                if (
                  keep &&
                  (keep.state === "error" || keep.state === "stopped")
                ) {
                  throw new Error(
                    keep.error?.message ?? t("player.menus.elementum.stopped"),
                  );
                }
                job = await getGatewayJob(gatewayUrl, job.id);
              }
              if (runIdRef.current !== runId) return;
              streamUrl = gatewayStreamUrl(gatewayUrl, job.id);
              setProgress((prev) =>
                prev ? { ...prev, state: "probing" } : prev,
              );
              const convertedPlayable = await probePlayableUrl(streamUrl);
              if (runIdRef.current !== runId) return;
              if (!convertedPlayable) {
                throw new Error(t("player.menus.elementum.probeFailed"));
              }
            }
            const quality = elementumQualityFromResolution(stream.resolution);
            handedOffRef.current = true;
            sessionRef.current = null;
            playMedia(
              {
                type: "file",
                qualities: { [quality]: { type: "mp4", url: streamUrl } },
              },
              [],
              "elementum",
              session.resume_s ?? 0,
            );
            useElementumPlaybackStore
              .getState()
              .setSession(session.id, getElementumMediaKey(mediaRef));
            props.onPlayed?.();
            return;
          }
          if (session.state === "choosing_file") {
            if (
              !autoPickedFile &&
              fileIndex === undefined &&
              mediaRef.type === "show" &&
              mediaRef.seasonNumber !== undefined &&
              mediaRef.episodeNumber !== undefined
            ) {
              const pattern = new RegExp(
                `(?:^|[^a-z0-9])s0?${mediaRef.seasonNumber}[^a-z0-9]{0,3}e0?${mediaRef.episodeNumber}(?:$|[^0-9])`,
                "i",
              );
              const match = (session.files ?? []).find((file) =>
                pattern.test(file.name),
              );
              if (match) {
                autoPickedFile = true;
                session = await startElementumPlayback(
                  config,
                  mediaRef,
                  stream.uri,
                  match.index,
                );
                if (runIdRef.current !== runId) return;
                continue;
              }
            }
            setProgress({
              state: session.state,
              bufferProgress: session.buffer_progress,
              downloadRate: session.download_rate,
              seeds: session.seeds,
            });
            setFiles(session.files ?? []);
            return;
          }
          if (session.state === "error" || session.state === "stopped") {
            throw new Error(
              session.error?.message ??
                (session.state === "stopped"
                  ? t("player.menus.elementum.stopped")
                  : t("player.menus.elementum.unknownError")),
            );
          }
          setProgress({
            state: session.state,
            bufferProgress: session.buffer_progress,
            downloadRate: session.download_rate,
            seeds: session.seeds,
          });
          await sleep(1000);
          if (runIdRef.current !== runId) return;
          session = await getElementumPlayback(config, session.id);
        }
      } catch (err) {
        if (runIdRef.current !== runId) return;
        if (sessionRef.current) {
          stopElementumPlayback(config, sessionRef.current).catch(() => {});
          sessionRef.current = null;
        }
        const next = fallbackQueueRef.current.shift();
        if (next) {
          setProgress(null);
          setFiles(null);
          setActiveStream(null);
          startStreamRef.current?.(next);
          return;
        }
        setActiveStream(null);
        setProgress(null);
        setFiles(null);
        setStartError(
          err instanceof Error ? err.message : "Elementum playback failed",
        );
      }
    },
    [config, gatewayUrl, mediaRef, playMedia, props, streamBaseUrl, t],
  );
  startStreamRef.current = startStream;

  const handleSelectStream = useCallback(
    (stream: ElementumStream) => {
      const index = sortedStreams.findIndex((candidate) =>
        isSameStream(candidate, stream),
      );
      fallbackQueueRef.current = (
        index >= 0 ? sortedStreams.slice(index + 1) : []
      ).slice(0, 3);
      startStream(stream);
    },
    [sortedStreams, startStream],
  );

  function cancelActive() {
    stopPendingSession();
    setActiveStream(null);
    setProgress(null);
    setFiles(null);
    setStartError(null);
  }

  function handleBack() {
    stopPendingSession();
    setActiveStream(null);
    setProgress(null);
    setFiles(null);
    props.onBack();
  }

  function formatStreamMeta(stream: ElementumStream): string {
    return [
      stream.resolution,
      stream.codec,
      stream.audio,
      formatElementumBytes(stream.size_bytes),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  let content;
  if (activeStream) {
    if (files && files.length > 0) {
      content = (
        <>
          <p className="text-xs opacity-60 px-1 pb-2">
            {t("player.menus.elementum.chooseFile")}
          </p>
          {files.map((file) => (
            <SelectableLink
              key={file.index}
              onClick={() => startStream(activeStream, file.index)}
            >
              <span className="flex flex-col py-1">
                <span className="text-sm line-clamp-2 break-all">
                  {file.name}
                </span>
                <span className="text-xs opacity-60">
                  {formatElementumBytes(file.size_bytes)}
                </span>
              </span>
            </SelectableLink>
          ))}
        </>
      );
    } else {
      const label =
        progress?.state === "resolving"
          ? t("player.menus.elementum.resolving")
          : progress?.state === "probing"
            ? t("player.menus.elementum.checkingPlayback")
            : progress?.state === "transcoding"
              ? t("player.menus.elementum.transcoding", {
                  progress: Math.round(progress.gatewayProgress ?? 0),
                })
              : progress?.state === "buffering"
                ? t("player.menus.elementum.buffering", {
                    progress: Math.round(progress.bufferProgress ?? 0),
                  })
                : t("player.menus.elementum.starting");
      const progressPercent =
        progress?.state === "transcoding"
          ? (progress.gatewayProgress ?? 0)
          : progress?.state === "buffering"
            ? (progress.bufferProgress ?? 0)
            : 0;
      const gatewayMode = progress?.gatewayMode ?? "";
      const gatewayLabels: string[] = [];
      if (gatewayMode) {
        if (gatewayMode.includes("remux")) {
          gatewayLabels.push(t("player.menus.elementum.gatewayModeRemux"));
        }
        if (gatewayMode.includes("transcode")) {
          gatewayLabels.push(t("player.menus.elementum.gatewayModeVideo"));
        }
        if (gatewayMode.includes("aac")) {
          gatewayLabels.push(t("player.menus.elementum.gatewayModeAudio"));
        }
      }
      content = (
        <Menu.TextDisplay noIcon>
          <div className="flex flex-col items-center gap-2">
            <Loading />
            <p className="text-sm text-white">{label}</p>
            <p className="text-xs opacity-70 max-w-[16rem] line-clamp-2">
              {activeStream.name}
            </p>
            <div className="w-52 h-1.5 rounded-full bg-video-context-light/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-buttons-purple transition-[width] duration-500"
                style={{
                  width: `${Math.min(100, Math.max(0, progressPercent))}%`,
                }}
              />
            </div>
            {progress ? (
              <p className="text-xs opacity-60">
                {t("player.menus.elementum.peerStatus", {
                  seeds: progress.seeds,
                  speed: formatElementumBytes(progress.downloadRate),
                })}
              </p>
            ) : null}
            {gatewayLabels.length > 0 ? (
              <p className="text-[11px] opacity-60">
                {gatewayLabels.join(" · ")}
              </p>
            ) : null}
            {progress?.state === "transcoding" ? (
              <p className="max-w-[17rem] text-center text-[11px] opacity-40">
                {t("player.menus.elementum.gatewayHint")}
              </p>
            ) : null}
            <button
              type="button"
              onClick={cancelActive}
              className="mt-2 text-xs underline opacity-60 hover:opacity-100"
            >
              {t("player.menus.elementum.cancel")}
            </button>
          </div>
        </Menu.TextDisplay>
      );
    }
  } else if (loading) {
    content = (
      <div className="px-1 py-2">
        <p className="pb-4 text-center text-sm opacity-70">
          {t("player.menus.elementum.searching")}
        </p>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="animate-pulse py-2">
            <div className="mb-2 h-3.5 w-4/5 rounded bg-video-context-light/15" />
            <div className="mb-1.5 h-2.5 w-1/2 rounded bg-video-context-light/10" />
            <div className="h-2 w-1/3 rounded bg-video-context-light/10" />
          </div>
        ))}
      </div>
    );
  } else if (loadError) {
    content = (
      <Menu.TextDisplay
        title={t("player.menus.elementum.failedTitle") ?? undefined}
      >
        {loadError}
      </Menu.TextDisplay>
    );
  } else if (!mediaRef) {
    content = (
      <Menu.TextDisplay
        title={t("player.menus.elementum.unavailableTitle") ?? undefined}
      >
        {t("player.menus.elementum.unavailableText")}
      </Menu.TextDisplay>
    );
  } else if (!streams || streams.length === 0) {
    content = (
      <Menu.TextDisplay
        title={t("player.menus.elementum.noneTitle") ?? undefined}
      >
        {t("player.menus.elementum.noneText")}
      </Menu.TextDisplay>
    );
  } else if (visibleStreams.length === 0) {
    content = (
      <Menu.TextDisplay
        title={t("player.menus.elementum.noBrowserFriendlyTitle") ?? undefined}
      >
        {t("player.menus.elementum.noBrowserFriendlyText")}
      </Menu.TextDisplay>
    );
  } else {
    content = (
      <>
        {startError ? (
          <p className="text-type-danger text-sm mb-3">
            {t("player.menus.elementum.startFailed", { message: startError })}
          </p>
        ) : null}
        {sortedStreams.map((stream) => {
          const compatibility = getElementumStreamCompatibility(stream);
          return (
            <SelectableLink
              key={`${stream.info_hash ?? stream.uri}-${stream.provider}`}
              onClick={() => handleSelectStream(stream)}
              rightSide={
                <span className="text-xs font-medium text-video-context-type-main whitespace-nowrap pl-2">
                  {t("player.menus.elementum.seeds", {
                    seeds: stream.seeds,
                  })}
                </span>
              }
            >
              <span className="flex flex-col py-1 pr-2">
                <span className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 text-sm line-clamp-2 break-all">
                    {stream.name}
                  </span>
                  {compatibility.browserFriendly ? (
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-green-400 whitespace-nowrap">
                      {t("player.menus.elementum.browserReady")}
                    </span>
                  ) : null}
                </span>
                <span className="text-xs opacity-60">
                  {formatStreamMeta(stream)}
                </span>
                {compatibility.warnings.length > 0 ? (
                  <span className="text-[11px] text-yellow-500/80 line-clamp-1">
                    {compatibility.warnings.join(" · ")}
                  </span>
                ) : null}
                <span className="text-[11px] opacity-40 line-clamp-1">
                  {stream.provider}
                </span>
              </span>
            </SelectableLink>
          );
        })}
      </>
    );
  }

  const webUiUrl = config.url
    ? `${normalizeElementumUrl(config.url)}/web/`
    : null;

  return (
    <>
      <Menu.BackLink onClick={() => handleBack()}>
        {t("player.menus.sources.elementum")}
      </Menu.BackLink>
      <Menu.Section className="pb-4">
        {!activeStream && streams && streams.length > 0 ? (
          <>
            <div className="flex flex-wrap items-center gap-2 pb-2 text-xs">
              <button
                type="button"
                onClick={() => setOnlyBrowserFriendly((value) => !value)}
                className="tabbable rounded bg-video-context-light/10 px-2 py-1 text-left text-video-context-type-main hover:bg-video-context-light/20"
              >
                {onlyBrowserFriendly
                  ? t("player.menus.elementum.filterOn")
                  : t("player.menus.elementum.filterOff")}
              </button>
              <button
                type="button"
                onClick={() =>
                  setSortMode((mode) =>
                    mode === "best"
                      ? "seeds"
                      : mode === "seeds"
                        ? "size"
                        : "best",
                  )
                }
                className="tabbable rounded bg-video-context-light/10 px-2 py-1 text-left text-video-context-type-main hover:bg-video-context-light/20"
              >
                {t(`player.menus.elementum.sort.${sortMode}`)}
              </button>
              {webUiUrl ? (
                <a
                  href={webUiUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto underline opacity-60 hover:opacity-100"
                >
                  {t("player.menus.elementum.openWebUi")}
                </a>
              ) : null}
            </div>
            <p className="px-1 pb-2 text-[11px] opacity-50">
              {t("player.menus.elementum.streamCount", {
                visible: sortedStreams.length,
                total: streams.length,
                ready: readyCount,
              })}
            </p>
            {primaryStream ? (
              <>
                <Button
                  theme="purple"
                  icon={Icons.PLAY}
                  onClick={() => handleSelectStream(primaryStream)}
                  className="mb-1 w-full"
                >
                  {t("player.menus.elementum.playBest")}
                </Button>
                <p className="mb-3 px-1 text-[11px] opacity-50 line-clamp-1">
                  {primaryStream.name}
                </p>
              </>
            ) : null}
            <p className="text-xs opacity-60 px-1 pb-2">
              {t("player.menus.elementum.pickHint")}
            </p>
          </>
        ) : null}
        {content}
      </Menu.Section>
    </>
  );
}
