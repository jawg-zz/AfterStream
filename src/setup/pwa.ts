import { registerSW } from "virtual:pwa-register";

const intervalMS = 5 * 60 * 1000;

registerSW({
  immediate: true,
  onRegisteredSW(swUrl, r) {
    if (!r) return;

    const checkForUpdate = async () => {
      if (!(!r.installing && navigator)) return;
      if ("connection" in navigator && !navigator.onLine) return;

      const resp = await fetch(swUrl, {
        cache: "no-store",
        headers: {
          "cache-control": "no-cache",
        },
      });

      if (resp?.status === 200) {
        await r.update();
      }
    };

    setInterval(checkForUpdate, intervalMS);
    window.addEventListener("focus", checkForUpdate);
    window.addEventListener("online", checkForUpdate);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkForUpdate();
    });
  },
});
