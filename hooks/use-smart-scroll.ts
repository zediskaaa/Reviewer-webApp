"use client";

import * as React from "react";
import {
  cancelSmartScroll,
  ensureFocusedInputVisibleSmart,
  scrollElementIntoViewSmart,
  scrollPairIntoViewSmart,
  scrollToReadingStartSmart,
  type SmartScrollOptions,
} from "@/lib/ui/smart-scroll";

function isTextEditableControl(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type;
    return !(
      type === "checkbox" ||
      type === "radio" ||
      type === "button" ||
      type === "submit" ||
      type === "range" ||
      type === "file"
    );
  }
  return el.isContentEditable;
}

/**
 * React lifecycle wrapper for Folionz's Smart Auto-scroll engine.
 * - Respects the user's `enabled` preference (`study.quizPreferences.smartAutoScroll`).
 * - Cancels any in-flight smart scroll cleanly on unmount or rapid transitions.
 */
export function useSmartAutoScroll(enabled: boolean) {
  const enabledRef = React.useRef(enabled);
  React.useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      cancelSmartScroll();
    }
  }, [enabled]);

  React.useEffect(() => {
    return () => {
      cancelSmartScroll();
    };
  }, []);

  const bringIntoView = React.useCallback(
    (
      el: HTMLElement | null | undefined,
      options?: SmartScrollOptions
    ) => {
      if (!enabledRef.current || !el) return;
      scrollElementIntoViewSmart(el, options);
    },
    []
  );

  const bringPairIntoView = React.useCallback(
    (
      primaryEl: HTMLElement | null | undefined,
      secondaryEl: HTMLElement | null | undefined,
      options?: SmartScrollOptions
    ) => {
      if (!enabledRef.current) return;
      scrollPairIntoViewSmart(primaryEl, secondaryEl, options);
    },
    []
  );

  const scrollToReadingStart = React.useCallback(
    (
      cardEl: HTMLElement | null | undefined,
      contextEl?: HTMLElement | null | undefined,
      options?: SmartScrollOptions
    ) => {
      if (!enabledRef.current || !cardEl) return;
      scrollToReadingStartSmart(cardEl, contextEl, options);
    },
    []
  );

  return React.useMemo(
    () => ({
      bringIntoView,
      bringPairIntoView,
      scrollToReadingStart,
      cancel: cancelSmartScroll,
    }),
    [bringIntoView, bringPairIntoView, scrollToReadingStart]
  );
}

/**
 * Keeps focused text inputs & textareas inside a study surface cleanly visible
 * above mobile virtual keyboards (Android WebView, Chrome, iOS/iPadOS Safari PWA)
 * without triggering unnecessary jumps on desktop.
 */
export function useVirtualKeyboardScroll(
  containerRef: React.RefObject<HTMLElement | null>,
  enabled: boolean
): void {
  React.useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const root = containerRef.current;
    if (!root) return;

    const vv = window.visualViewport;
    let lastVvHeight = vv?.height ?? window.innerHeight;

    const adjustFocusedInput = () => {
      const active = document.activeElement;
      if (!active || !root.contains(active) || !isTextEditableControl(active)) {
        return;
      }
      ensureFocusedInputVisibleSmart(active);
    };

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as Element | null;
      if (!target || !isTextEditableControl(target)) return;
      // Only adjust if already obscured or on touch/compact screens
      ensureFocusedInputVisibleSmart(target);
    };

    const handleViewportResize = () => {
      const nextH = vv?.height ?? window.innerHeight;
      const shrankSignificantly = lastVvHeight - nextH > 80;
      lastVvHeight = nextH;
      if (shrankSignificantly) {
        adjustFocusedInput();
      }
    };

    root.addEventListener("focusin", handleFocusIn);
    vv?.addEventListener("resize", handleViewportResize);

    return () => {
      root.removeEventListener("focusin", handleFocusIn);
      vv?.removeEventListener("resize", handleViewportResize);
    };
  }, [containerRef, enabled]);
}
