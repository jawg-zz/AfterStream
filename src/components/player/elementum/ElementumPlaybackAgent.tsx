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

    sendProgress();
    const interval = setInterval(sendProgress, 10000);
    const unsubscribe = usePlayerStore.subscribe((player) => {
      if (
        player.sourceId !== "elementum" ||
        player.status !== playerStatus.PLAYING
      ) {
        stopSession();
      }
    });

    return () => {
      clearInterval(interval);
      unsubscribe();
    };
  }, [config, sessionId, stopSession]);

  useEffect(() => {
    return () => stopSession();
  }, [stopSession]);

  return null;
}
