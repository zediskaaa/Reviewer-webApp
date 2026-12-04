"use client";

import * as React from "react";
import type { ThemePreference } from "@/types/storage";
import {
  getThemePreference,
  setThemePreference,
  STUDY_STORE_EVENT,
} from "@/lib/storage/local-store";
import {
  MOTION_DURATIONS,
  prefersReducedMotion,
  type ThemeTransitionOrigin,
} from "@/lib/ui/motion";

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

  // Keep mobile browser chrome / standalone PWA status bar synced with manual theme changes
  const themeColor = resolved === "dark" ? "#0E0E11" : "#F2F2F2";
  const metas = document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  metas.forEach((meta) => {
    meta.setAttribute("content", themeColor);
  });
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

  const transitionTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    applyThemeClass(resolvedTheme);
  }, [resolvedTheme]);

  React.useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("folio-theme-transitioning");
      }
    };
  }, []);

  const transitionToTheme = React.useCallback(
    (nextPref: ThemePreference, _origin?: ThemeTransitionOrigin) => {
      const nextResolved: "light" | "dark" =
        nextPref === "system" ? getSystemTheme() : nextPref;

      // No visual color change needed (e.g. selecting System while already matching)
      if (nextResolved === resolvedTheme || typeof document === "undefined") {
        setThemePreference(nextPref);
        return;
      }

      const root = document.documentElement;
      const reduced = prefersReducedMotion();

      // Lightweight gradual color crossfade — zero full-screen View Transition
      // snapshot stalls or circular clip-path GPU overhead on mobile & desktop.
      if (!reduced) {
        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
        }
        root.classList.add("folio-theme-transitioning");
        transitionTimerRef.current = window.setTimeout(() => {
          root.classList.remove("folio-theme-transitioning");
          transitionTimerRef.current = null;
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
