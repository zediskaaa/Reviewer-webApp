"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import type { ThemePreference } from "@/types/storage";
import {
  getThemePreference,
  setThemePreference,
  STUDY_STORE_EVENT,
} from "@/lib/storage/local-store";
import {
  MOTION_DURATIONS,
  computeThemeRevealRadius,
  prefersReducedMotion,
  type ThemeTransitionOrigin,
} from "@/lib/ui/motion";

interface ViewTransitionHandle {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition?: () => void;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionHandle;
};

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: "light" | "dark";
  setTheme: (next: ThemePreference, origin?: ThemeTransitionOrigin) => void;
  toggleTheme: (origin?: ThemeTransitionOrigin) => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

function applyThemeClass(resolved: "light" | "dark") {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (resolved === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  root.style.colorScheme = resolved;
}

function subscribeThemePref(onStoreChange: () => void): () => void {
  window.addEventListener(STUDY_STORE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(STUDY_STORE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function subscribeSystemTheme(onStoreChange: () => void): () => void {
  if (!window.matchMedia) return () => {};
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = React.useSyncExternalStore<ThemePreference>(
    subscribeThemePref,
    getThemePreference,
    () => "system"
  );

  const systemTheme = React.useSyncExternalStore<"light" | "dark">(
    subscribeSystemTheme,
    getSystemTheme,
    () => "light"
  );

  const resolvedTheme: "light" | "dark" =
    theme === "system" ? systemTheme : theme;

  const fallbackTimerRef = React.useRef<number | null>(null);
  const activeTransitionRef = React.useRef<ViewTransitionHandle | null>(null);

  React.useEffect(() => {
    applyThemeClass(resolvedTheme);
  }, [resolvedTheme]);

  React.useEffect(() => {
    return () => {
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
      }
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove(
          "folio-theme-transitioning",
          "folio-theme-vt-active"
        );
      }
    };
  }, []);

  const transitionToTheme = React.useCallback(
    (nextPref: ThemePreference, origin?: ThemeTransitionOrigin) => {
      const nextResolved: "light" | "dark" =
        nextPref === "system" ? getSystemTheme() : nextPref;

      // No visual color change needed (e.g. selecting System while already matching)
      if (nextResolved === resolvedTheme || typeof document === "undefined") {
        setThemePreference(nextPref);
        return;
      }

      const root = document.documentElement;
      const reduced = prefersReducedMotion();

      // Interrupt any in-flight View Transition cleanly on rapid repeated toggles
      if (activeTransitionRef.current) {
        try {
          activeTransitionRef.current.skipTransition?.();
        } catch {
          // Ignore already-settled transition handles
        }
        activeTransitionRef.current = null;
        root.classList.remove("folio-theme-vt-active");
      }

      const docWithVt = document as DocumentWithViewTransition;
      const supportsViewTransition =
        typeof docWithVt.startViewTransition === "function";

      if (supportsViewTransition && !reduced) {
        const vw = window.innerWidth || 1024;
        const vh = window.innerHeight || 768;
        const originX = origin?.x ?? Math.round(vw / 2);
        const originY = origin?.y ?? Math.round(vh * 0.08);
        const endRadius = computeThemeRevealRadius(originX, originY, vw, vh);

        root.style.setProperty("--theme-reveal-x", `${originX}px`);
        root.style.setProperty("--theme-reveal-y", `${originY}px`);
        root.style.setProperty("--theme-reveal-r", `${endRadius}px`);
        root.classList.remove("folio-theme-transitioning");
        root.classList.add("folio-theme-vt-active");

        try {
          const transition = docWithVt.startViewTransition!(() => {
            flushSync(() => {
              applyThemeClass(nextResolved);
              setThemePreference(nextPref);
            });
          });
          activeTransitionRef.current = transition;

          void transition.ready
            .then(() => {
              if (activeTransitionRef.current !== transition) return;
              root.animate(
                {
                  clipPath: [
                    `circle(0px at ${originX}px ${originY}px)`,
                    `circle(${endRadius}px at ${originX}px ${originY}px)`,
                  ],
                },
                {
                  duration: MOTION_DURATIONS.themeMs,
                  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                  pseudoElement: "::view-transition-new(root)",
                }
              );
            })
            .catch(() => {
              // Ignore aborted transitions when rapidly toggled
            });

          void transition.finished
            .finally(() => {
              if (activeTransitionRef.current === transition) {
                activeTransitionRef.current = null;
                root.classList.remove("folio-theme-vt-active");
              }
            })
            .catch(() => undefined);
          return;
        } catch {
          root.classList.remove("folio-theme-vt-active");
          activeTransitionRef.current = null;
        }
      }

      // Synchronized CSS transition fallback (older Safari / Firefox / Messenger WebView / reduced motion)
      if (!reduced) {
        if (fallbackTimerRef.current !== null) {
          window.clearTimeout(fallbackTimerRef.current);
        }
        root.classList.add("folio-theme-transitioning");
        fallbackTimerRef.current = window.setTimeout(() => {
          root.classList.remove("folio-theme-transitioning");
          fallbackTimerRef.current = null;
        }, MOTION_DURATIONS.themeMs + 40);
      }

      applyThemeClass(nextResolved);
      setThemePreference(nextPref);
    },
    [resolvedTheme]
  );

  const setTheme = React.useCallback(
    (next: ThemePreference, origin?: ThemeTransitionOrigin) => {
      transitionToTheme(next, origin);
    },
    [transitionToTheme]
  );

  const toggleTheme = React.useCallback(
    (origin?: ThemeTransitionOrigin) => {
      transitionToTheme(resolvedTheme === "dark" ? "light" : "dark", origin);
    },
    [resolvedTheme, transitionToTheme]
  );

  const value = React.useMemo(
    () => ({ theme, resolvedTheme, setTheme, toggleTheme }),
    [theme, resolvedTheme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
