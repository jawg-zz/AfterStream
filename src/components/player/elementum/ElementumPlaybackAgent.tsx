import { useCallback, useEffect, useMemo } from "react";

import {
  ElementumConfig,
  reportElementumProgress,
  stopElementumPlayback,
} from "@/backend/elementum/client";
import { useElementumPlaybackStore } from "@/stores/elementum";
import { playerStatus } from "@/stores/player/slices/source";
import { usePlayerStore } from "@/stores/player/store";
import { usePreferencesStore } from "@/stores/preferences";

/**
 * Keeps the active Elementum playback session alive, reports progress for
 * resume/tracker scrobbling, and stops the session once playback ends.
 */
export function ElementumPlaybackAgent() {
  const sessionId = useElementumPlaybackStore((s) => s.sessionId);
  const url = usePreferencesStore((s) => s.elementumUrl);
  const username = usePreferencesStore((s) => s.elementumUsername);
  const password = usePreferencesStore((s) => s.elementumPassword);
  const config: ElementumConfig = useMemo(
    () => ({ url, username, password }),
    [url, username, password],
  );

  const stopSession = useCallback(() => {
    const state = useElementumPlaybackStore.getState();
    if (!state.sessionId) return;
    const id = state.sessionId;
    state.clearSession();
    stopElementumPlayback(config, id).catch(() => {});
  }, [config]);

  useEffect(() => {
    if (!sessionId) return undefined;

    const sendProgress = () => {
      const player = usePlayerStore.getState();
      if (
        player.sourceId !== "elementum" ||
        player.status !== playerStatus.PLAYING
      ) {
        stopSession();
        return;
      }
      reportElementumProgress(config, sessionId, {
        position_s: player.progress.time,
        duration_s: player.progress.duration,
        paused: player.mediaPlaying.isPaused,
      }).catch(() => {});
    };

    let lastPaused: boolean | null = null;
    const send = () => {
      const player = usePlayerStore.getState();
      lastPaused = player.mediaPlaying.isPaused;
      sendProgress();
    };

    send();
    const interval = setInterval(send, 5000);
    const unsubscribe = usePlayerStore.subscribe((player) => {
      if (
        player.sourceId !== "elementum" ||
        player.status !== playerStatus.PLAYING
      ) {
        stopSession();
        return;
      }
      if (player.mediaPlaying.isPaused !== lastPaused) {
        sendProgress();
        lastPaused = player.mediaPlaying.isPaused;
      }
    });

    const reportNow = () => sendProgress();
    document.addEventListener("visibilitychange", reportNow);
    window.addEventListener("pagehide", reportNow);

    return () => {
      clearInterval(interval);
      unsubscribe();
      document.removeEventListener("visibilitychange", reportNow);
      window.removeEventListener("pagehide", reportNow);
    };
  }, [config, sessionId, stopSession]);

  useEffect(() => {
    return () => stopSession();
  }, [stopSession]);

  return null;
}
