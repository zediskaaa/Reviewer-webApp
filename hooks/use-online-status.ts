"use client";

import * as React from "react";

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

/** True while the device has a connection; updates on online/offline events. */
export function useOnlineStatus(): boolean {
  return React.useSyncExternalStore(subscribeOnline, getOnlineSnapshot, () => true);
}
