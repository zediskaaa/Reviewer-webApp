"use client";

import * as React from "react";
import { WifiOff } from "lucide-react";
import { notifyInfo } from "@/lib/ui/toast";

function subscribeOnline(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

export function NetworkStatusBanner() {
  const isOnline = React.useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    () => true
  );
  const wasOfflineRef = React.useRef(false);

  React.useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      notifyInfo("Back online", {
        description: "Your connection has been restored.",
        id: "network-restored",
      });
    }
  }, [isOnline]);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="folio-page-gutter-x border-b border-highlight/30 bg-highlight-soft py-2 text-xs font-medium text-highlight-text"
    >
      <div className="mx-auto flex max-w-[1320px] items-center justify-center gap-2 text-center">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          You&apos;re offline. Cached reviewers and local study progress remain available, but saving changes requires a connection.
        </span>
      </div>
    </div>
  );
}
