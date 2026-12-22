import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  ElementumConfig,
  ElementumPlaybackFile,
  ElementumStream,
  getElementumPlayback,
  getElementumStreams,
  resolveElementumStreamUrl,
  startElementumPlayback,
  stopElementumPlayback,
} from "@/backend/elementum/client";
import {
  elementumQualityFromResolution,
  formatElementumBytes,
  getElementumMediaKey,
  getElementumMediaRef,
} from "@/backend/elementum/media";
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

interface ElementumProgressState {
  state: string;
  bufferProgress: number;
  downloadRate: number;
  seeds: number;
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
  const config: ElementumConfig = useMemo(
    () => ({ url, username, password }),
    [url, username, password],
  );
  const mediaRef = useMemo(() => getElementumMediaRef(meta), [meta]);

  const [streams, setStreams] = useState<ElementumStream[] | null>(null);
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

  const stopPendingSession = useCallback(() => {
    runIdRef.current += 1;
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
        while (runIdRef.current === runId) {
          sessionRef.current = session.id;
          if (session.state === "ready") {
            if (!session.stream_url) {
              throw new Error("Elementum did not return a stream URL");
            }
            const streamUrl = resolveElementumStreamUrl(
              config,
              session.stream_url,
            );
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
        sessionRef.current = null;
        setActiveStream(null);
        setProgress(null);
        setFiles(null);
        setStartError(
          err instanceof Error ? err.message : "Elementum playback failed",
        );
      }
    },
    [config, mediaRef, playMedia, props, t],
  );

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
          : progress?.state === "buffering"
            ? t("player.menus.elementum.buffering", {
                progress: Math.round(progress.bufferProgress ?? 0),
              })
            : t("player.menus.elementum.starting");
      content = (
        <Menu.TextDisplay noIcon>
          <div className="flex flex-col items-center gap-2">
            <Loading />
            <p className="text-sm text-white">{label}</p>
            <p className="text-xs opacity-70 max-w-[16rem] line-clamp-2">
              {activeStream.name}
            </p>
            {progress ? (
              <p className="text-xs opacity-60">
                {t("player.menus.elementum.peerStatus", {
                  seeds: progress.seeds,
                  speed: formatElementumBytes(progress.downloadRate),
                })}
              </p>
            ) : null}
          </div>
        </Menu.TextDisplay>
      );
    }
  } else if (loading) {
    content = (
      <Menu.TextDisplay noIcon>
        <div className="flex flex-col items-center gap-3">
          <Loading />
          <p className="text-sm opacity-70">
            {t("player.menus.elementum.searching")}
          </p>
        </div>
      </Menu.TextDisplay>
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
  } else {
    content = (
      <>
        {startError ? (
          <p className="text-type-danger text-sm mb-3">
            {t("player.menus.elementum.startFailed", { message: startError })}
          </p>
        ) : null}
        {streams.map((stream) => (
          <SelectableLink
            key={`${stream.info_hash ?? stream.uri}-${stream.provider}`}
            onClick={() => startStream(stream)}
            rightSide={
              <span className="text-xs font-medium text-video-context-type-main whitespace-nowrap pl-2">
                {t("player.menus.elementum.seeds", { seeds: stream.seeds })}
              </span>
            }
          >
            <span className="flex flex-col py-1 pr-2">
              <span className="text-sm line-clamp-2 break-all">
                {stream.name}
              </span>
              <span className="text-xs opacity-60">
                {formatStreamMeta(stream)}
              </span>
              <span className="text-[11px] opacity-40 line-clamp-1">
                {stream.provider}
              </span>
            </span>
          </SelectableLink>
        ))}
      </>
    );
  }

  return (
    <>
      <Menu.BackLink onClick={() => handleBack()}>
        {t("player.menus.sources.elementum")}
      </Menu.BackLink>
      <Menu.Section className="pb-4">
        {!activeStream && streams && streams.length > 0 ? (
          <p className="text-xs opacity-60 px-1 pb-2">
            {t("player.menus.elementum.pickHint")}
          </p>
        ) : null}
        {content}
      </Menu.Section>
    </>
  );
}
