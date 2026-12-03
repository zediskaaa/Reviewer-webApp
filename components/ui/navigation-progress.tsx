"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [state, setState] = React.useState<{
    visible: boolean;
    progress: number;
  }>({ visible: false, progress: 0 });

  const timersRef = React.useRef<number[]>([]);
  const clearAllTimers = React.useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  // Complete cleanly whenever navigation finishes
  React.useEffect(() => {
    clearAllTimers();
    const finishTimer = window.setTimeout(() => {
      setState((prev) =>
        prev.visible ? { visible: true, progress: 100 } : prev
      );
      const hideTimer = window.setTimeout(() => {
        setState({ visible: false, progress: 0 });
      }, 180);
      timersRef.current.push(hideTimer);
    }, 0);
    timersRef.current.push(finishTimer);

    return clearAllTimers;
  }, [routeKey, clearAllTimers]);

  // Listen for internal anchor clicks to start subtle top progress indicator
  React.useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:")) {
        return;
      }

      let destUrl: URL;
      try {
        destUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (destUrl.origin !== window.location.origin) return;
      const currentFull = `${window.location.pathname}${window.location.search}`;
      const nextFull = `${destUrl.pathname}${destUrl.search}`;
      if (currentFull === nextFull) return;

      clearAllTimers();
      // Slight 90ms debounce avoids unnecessary flash on instant cached transitions
      const startTimer = window.setTimeout(() => {
        setState({ visible: true, progress: 35 });
        const trickle1 = window.setTimeout(() => {
          setState((prev) =>
            prev.visible ? { visible: true, progress: 72 } : prev
          );
        }, 220);
        const trickle2 = window.setTimeout(() => {
          setState((prev) =>
            prev.visible ? { visible: true, progress: 88 } : prev
          );
        }, 650);
        // Safety fallback so indicator never stays stuck indefinitely
        const safetyHide = window.setTimeout(() => {
          setState({ visible: false, progress: 0 });
        }, 8000);
        timersRef.current.push(trickle1, trickle2, safetyHide);
      }, 90);

      timersRef.current.push(startTimer);
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearAllTimers();
    };
  }, [clearAllTimers]);

  if (!state.visible) return null;

  return (
    <div
      role="progressbar"
      aria-label="Page navigation loading"
      aria-valuenow={state.progress}
      aria-valuemin={0}
      aria-valuemax={100}
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px] bg-transparent"
    >
      <div
        className="h-full bg-brand transition-[width,opacity] duration-200 ease-out"
        style={{
          width: `${state.progress}%`,
          opacity: state.progress >= 100 ? 0 : 1,
        }}
      />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <React.Suspense fallback={null}>
      <NavigationProgressInner />
    </React.Suspense>
  );
}
