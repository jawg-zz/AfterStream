import { create } from "zustand";

interface ElementumPlaybackStore {
  sessionId: string | null;
  mediaKey: string | null;
  setSession(sessionId: string, mediaKey: string): void;
  clearSession(): void;
}

export const useElementumPlaybackStore = create<ElementumPlaybackStore>(
  (set) => ({
    sessionId: null,
    mediaKey: null,
    setSession(sessionId, mediaKey) {
      set({ sessionId, mediaKey });
    },
    clearSession() {
      set({ sessionId: null, mediaKey: null });
    },
  }),
);
