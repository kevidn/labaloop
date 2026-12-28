"use client";

import { useEffect } from "react";

const DEV_CLEANUP_FLAG = "labaloop-dev-sw-cleaned";

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    // The offline PWA shell is only for production builds. In development a
    // cached shell causes stale HTML/chunks and random hydration errors whenever
    // files change, so unregister any previously installed worker and clear the
    // LabaLoop caches instead.
    if (process.env.NODE_ENV !== "production") {
      const cleanup = async () => {
        try {
          const registrations = await navigator.serviceWorker.getRegistrations();
          await Promise.all(registrations.map((registration) => registration.unregister()));
          if ("caches" in window) {
            const keys = await caches.keys();
            await Promise.all(
              keys
                .filter((key) => key.startsWith("labaloop"))
                .map((key) => caches.delete(key)),
            );
          }
          const wasControlled = Boolean(navigator.serviceWorker.controller);
          if (wasControlled && !sessionStorage.getItem(DEV_CLEANUP_FLAG)) {
            sessionStorage.setItem(DEV_CLEANUP_FLAG, "1");
            window.location.reload();
          }
        } catch {
          // Ignore cleanup failures (e.g. private browsing restrictions).
        }
      };
      cleanup();
      return;
    }

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Offline shell is optional; registration failure must not break the app.
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
