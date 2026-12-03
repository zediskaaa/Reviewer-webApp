"use client";

import * as React from "react";

const COOLDOWN_SECONDS = 60;

function readInitialRemaining(storageKey: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return 0;
    const diff = Math.ceil((Number(raw) - Date.now()) / 1000);
    return diff > 0 ? diff : 0;
  } catch {
    return 0;
  }
}

export function useResendCooldown(storageKey: string) {
  const [remaining, setRemaining] = React.useState(0);
  const active = remaining > 0;

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => {
      const saved = readInitialRemaining(storageKey);
      if (saved > 0) setRemaining(saved);
    }, 0);
    return () => window.clearTimeout(initTimer);
  }, [storageKey]);

  React.useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          try {
            window.sessionStorage.removeItem(storageKey);
          } catch {
            // Ignore
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active, storageKey]);

  const startCooldown = React.useCallback(
    (seconds = COOLDOWN_SECONDS) => {
      const expiresAt = Date.now() + seconds * 1000;
      try {
        window.sessionStorage.setItem(storageKey, String(expiresAt));
      } catch {
        // Ignore
      }
      setRemaining(seconds);
    },
    [storageKey]
  );

  return { remaining, isCoolingDown: active, startCooldown };
}
