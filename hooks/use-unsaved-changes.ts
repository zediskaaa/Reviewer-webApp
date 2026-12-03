"use client";

import * as React from "react";

/**
 * Registers a native `beforeunload` warning when a form or active quiz has unsaved changes.
 */
export function useBeforeUnloadWarning(enabled: boolean) {
  React.useEffect(() => {
    if (!enabled) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [enabled]);
}
