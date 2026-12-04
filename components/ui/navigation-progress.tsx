"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";

const NAV_START_EVENT = "folio:nav-start";
const COMPACT_HEADER_MEDIA_QUERY = "(max-width: 1023px)";
const NAV_HEADER_SELECTOR = '[data-folion-nav-header="true"]';

/**
 * Triggers the global navigation progress bar for programmatic route
 * transitions (e.g., signing in, searching, paginating, or signing out).
 */
export function startNavigationProgress(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NAV_START_EVENT));
}

function subscribeCompactViewport(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia(COMPACT_HEADER_MEDIA_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getCompactViewportSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(COMPACT_HEADER_MEDIA_QUERY).matches;
}

function resolveConnectedNavHeader(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const candidates = document.querySelectorAll<HTMLElement>(NAV_HEADER_SELECTOR);
  for (const el of candidates) {
    if (el.isConnected && el.getClientRects().length > 0) {
      return el;
    }
  }
  return null;
}

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const isCompactViewport = React.useSyncExternalStore(
    subscribeCompactViewport,
    getCompactViewportSnapshot,
    () => false
  );

  const [state, setState] = React.useState<{
    visible: boolean;
    progress: number;
  }>({ visible: false, progress: 0 });
  const [headerTarget, setHeaderTarget] = React.useState<HTMLElement | null>(
    null
  );

  const timersRef = React.useRef<number[]>([]);
  const clearAllTimers = React.useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  // Track the active panel's sticky header while visible on mobile/tablet so the
  // loading bar stays anchored right along the header's bottom border across every panel.
  React.useEffect(() => {
    if (!state.visible || !isCompactViewport) {
      return;
    }

    const syncTarget = () => {
      const next = resolveConnectedNavHeader();
      setHeaderTarget((prev) => (prev === next ? prev : next));
    };

    const rafId = window.requestAnimationFrame(syncTarget);

    if (typeof MutationObserver === "undefined" || !document.body) {
      return () => window.cancelAnimationFrame(rafId);
    }

    const observer = new MutationObserver(syncTarget);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [state.visible, isCompactViewport, routeKey]);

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

  const beginProgress = React.useCallback(
    (delayMs: number) => {
      clearAllTimers();
      const startTimer = window.setTimeout(() => {
        if (getCompactViewportSnapshot()) {
          setHeaderTarget(resolveConnectedNavHeader());
        }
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
        }, 12000);
        timersRef.current.push(trickle1, trickle2, safetyHide);
      }, delayMs);

      timersRef.current.push(startTimer);
    },
    [clearAllTimers]
  );

  // Listen for internal anchor clicks and explicit programmatic navigation starts
  React.useEffect(() => {
    const handleProgrammaticStart = () => {
      beginProgress(0);
    };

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

      // Slight 90ms debounce avoids unnecessary flash on instant cached transitions
      beginProgress(90);
    };

    window.addEventListener(NAV_START_EVENT, handleProgrammaticStart);
    document.addEventListener("click", handleClick, true);
    return () => {
      window.removeEventListener(NAV_START_EVENT, handleProgrammaticStart);
      document.removeEventListener("click", handleClick, true);
      clearAllTimers();
    };
  }, [beginProgress, clearAllTimers]);

  if (!state.visible) return null;

  // On phones & compact viewports, anchor directly along the bottom edge of whichever
  // panel header is active (Workspace, Admin Console, Landing, Delete Account, Legal)
  // so it never hides above the OS status bar.
  if (isCompactViewport && headerTarget && headerTarget.isConnected) {
    return createPortal(
      <div
        role="progressbar"
        aria-label="Page navigation loading"
        aria-valuenow={state.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        data-placement="header-bottom"
        className="pointer-events-none absolute inset-x-0 -bottom-[1.5px] z-40 h-[3px] overflow-hidden bg-brand/12"
      >
        <div
          className="h-full rounded-r-full bg-brand shadow-[0_0_8px_rgba(112,84,232,0.45)] transition-[width,opacity] duration-200 ease-out"
          style={{
            width: `${state.progress}%`,
            opacity: state.progress >= 100 ? 0 : 1,
          }}
        />
      </div>,
      headerTarget
    );
  }

  return (
    <div
      role="progressbar"
      aria-label="Page navigation loading"
      aria-valuenow={state.progress}
      aria-valuemin={0}
      aria-valuemax={100}
      data-placement={isCompactViewport ? "safe-top" : "viewport-top"}
      className={
        isCompactViewport
          ? "pointer-events-none fixed inset-x-0 top-[var(--folion-safe-top,0px)] z-[100] h-[3px] overflow-hidden bg-brand/12"
          : "pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px] bg-transparent"
      }
    >
      <div
        className="h-full rounded-r-full bg-brand transition-[width,opacity] duration-200 ease-out"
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
