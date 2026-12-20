"use client";

import * as React from "react";
import { useCatalog } from "@/components/providers/workspace-provider";
import { prepareOfflineAccess } from "@/lib/offline/prepare-offline";

/** Waits for the page to settle so the download never competes with it. */
const START_DELAY_MS = 4000;

/**
 * Keeps the signed-in workspace ready for offline use: once the catalog has
 * loaded from the network, it downloads the reviewers, questions and pages the
 * app needs in the background (see lib/offline/prepare-offline.ts), and does it
 * again when the connection returns.
 */
export function OfflineAccessManager() {
  const { userId, catalog, source } = useCatalog();

  // Ask the browser to keep downloaded reviewers and study data even when
  // the device runs low on storage (granted silently for installed apps).
  React.useEffect(() => {
    void navigator.storage?.persist?.().catch(() => false);
  }, []);

  React.useEffect(() => {
    if (!catalog || source === "offline-cache") return;

    let timer: number | null = null;

    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        if (!navigator.onLine) return;
        // Keeps going when the user moves to another page; only signing out stops it.
        void prepareOfflineAccess(userId, catalog).catch(() => {});
      }, START_DELAY_MS);
    };

    schedule();
    window.addEventListener("online", schedule);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("online", schedule);
    };
  }, [userId, catalog, source]);

  return null;
}
