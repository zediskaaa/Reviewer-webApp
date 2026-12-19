"use client";

import * as React from "react";
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { findNewerBuild } from "@/lib/pwa/app-version";

const SW_UPDATE_CHECK_COOLDOWN_MS = 10 * 60 * 1000;
const BUILD_CHECK_COOLDOWN_MS = 60 * 1000;

/**
 * Checks whether the user is currently in an interactive editing modal, unsaved
 * writing flow, or active quiz session so service worker updates never force-reload
 * and interrupt active work.
 */
function hasActiveProtectedWork(): boolean {
  if (typeof document === "undefined") return false;
  const openDialog = document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
  );
  if (openDialog) return true;
  const activeEditor = document.querySelector(".ProseMirror:focus");
  if (activeEditor) return true;
  return false;
}

/**
 * Clears Folionz service-worker runtime caches (invoked on logout/account switch).
 */
export async function clearServiceWorkerCaches(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: "CLEAR_RUNTIME_CACHES",
      });
    }
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("folionz-sw-"))
          .map((key) => window.caches.delete(key))
      );
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

/**
 * Deletes the edit queue of the earlier offline-editing mode (offline is now
 * read-only). Safe to run on every load.
 */
function removeOfflineEditQueue(): void {
  try {
    window.indexedDB?.deleteDatabase("folionz-outbox");
  } catch {
    // Ignore restricted storage contexts
  }
}

/**
 * Registers the production service worker (in browsers and the Android app, so
 * saved pages open offline; skipped in local dev) and surfaces a non-intrusive
 * update prompt whenever a new deployment is ready, without ever
 * force-reloading over unsaved work.
 */
export function PwaRuntime() {
  const [waitingWorker, setWaitingWorker] =
    React.useState<ServiceWorker | null>(null);
  const [newBuildId, setNewBuildId] = React.useState<string | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = React.useState<string | null>(
    null
  );
  const [dismissed, setDismissed] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const lastUpdateCheckRef = React.useRef<number>(0);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    // Registered in browsers, the installed PWA and the Android app alike, so
    // saved pages open offline everywhere. Skipped in local dev.
    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    removeOfflineEditQueue();
    if (process.env.NODE_ENV !== "production" && isLocalhost) {
      return;
    }

    let cancelled = false;
    let registrationRef: ServiceWorkerRegistration | null = null;
    let reloadTriggered = false;

    const handleControllerChange = () => {
      if (reloadTriggered || hasActiveProtectedWork()) return;
      reloadTriggered = true;
      window.location.reload();
    };

    const monitorInstalling = (worker: ServiceWorker | null) => {
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (
          worker.state === "installed" &&
          navigator.serviceWorker.controller &&
          !cancelled
        ) {
          setWaitingWorker(worker);
          setDismissed(false);
        }
      });
    };

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      handleControllerChange
    );

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (cancelled) return;
        registrationRef = registration;
        lastUpdateCheckRef.current = Date.now();

        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          monitorInstalling(registration.installing);
        });
      })
      .catch(() => {
        // Non-blocking: browsers in private mode or strict settings may disallow SW
      });

    // Politely check for SW updates when returning to the app (throttled to 10m; zero polling)
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible" || !registrationRef) return;
      const now = Date.now();
      if (now - lastUpdateCheckRef.current < SW_UPDATE_CHECK_COOLDOWN_MS) {
        return;
      }
      lastUpdateCheckRef.current = now;
      void registrationRef.update().catch(() => {});
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        handleControllerChange
      );
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // Most deployments leave sw.js untouched, so the worker alone cannot announce
  // them: also compare build ids on open, on return to the app and on reconnect.
  React.useEffect(() => {
    let cancelled = false;
    let lastCheck = 0;

    const checkBuild = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastCheck < BUILD_CHECK_COOLDOWN_MS) return;
      lastCheck = now;
      void findNewerBuild().then((buildId) => {
        if (buildId && !cancelled) setNewBuildId(buildId);
      });
    };

    checkBuild();
    document.addEventListener("visibilitychange", checkBuild);
    window.addEventListener("online", checkBuild);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", checkBuild);
      window.removeEventListener("online", checkBuild);
    };
  }, []);

  const workerReady = waitingWorker !== null && !dismissed;
  const buildReady = newBuildId !== null && newBuildId !== dismissedBuildId;

  const handleApplyUpdate = () => {
    if (applying) return;
    if (waitingWorker) {
      setApplying(true);
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
      return;
    }
    // Forms and quizzes with unsaved work still show their own leave warning
    window.location.reload();
  };

  const handleDismiss = () => {
    setDismissed(true);
    setDismissedBuildId(newBuildId);
  };

  if (!workerReady && !buildReady) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 z-50 w-[min(calc(100vw-24px),380px)] -translate-x-1/2 rounded-[24px] border border-border bg-card p-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground">
            Update ready for folionz
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Refresh when convenient to load the latest version.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            onClick={handleApplyUpdate}
            disabled={applying}
            className="h-8 rounded-full px-3 text-xs"
          >
            <RefreshCw
              className={applying ? "h-3 w-3 animate-spin" : "h-3 w-3"}
              aria-hidden="true"
            />
            {applying ? "Updating..." : "Refresh"}
          </Button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss update notice"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
