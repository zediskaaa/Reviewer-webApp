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
 * above mobile virtual keyboards (Android WebView adjustResize, Chrome, iOS/iPadOS Safari)
 * without fighting the OS keyboard rise animation or causing double-scroll flicker.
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
    const getVisibleHeight = () =>
      Math.min(window.innerHeight, vv ? vv.height : window.innerHeight);

    const isTouchLikeViewport = () =>
      window.innerWidth < 1024 &&
      (typeof window.matchMedia !== "function" ||
        window.matchMedia("(pointer: coarse)").matches ||
        navigator.maxTouchPoints > 0);

    let lastVisibleHeight = getVisibleHeight();
    let resizeSettleTimer: number | null = null;
    let focusFallbackTimer: number | null = null;

    const clearTimers = () => {
      if (resizeSettleTimer !== null) {
        window.clearTimeout(resizeSettleTimer);
        resizeSettleTimer = null;
      }
      if (focusFallbackTimer !== null) {
        window.clearTimeout(focusFallbackTimer);
        focusFallbackTimer = null;
      }
    };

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

      clearTimers();
      // Stop any competing scroll immediately so the OS keyboard animation starts cleanly
      cancelSmartScroll();

      if (!isTouchLikeViewport()) {
        // Desktop / fine-pointer: adjust immediately only if obscured
        ensureFocusedInputVisibleSmart(target);
        return;
      }

      // On touch/mobile, wait for the virtual keyboard resize burst to settle rather than
      // racing the opening keyboard at t=0ms. Fallback runs once if keyboard was already open.
      focusFallbackTimer = window.setTimeout(() => {
        focusFallbackTimer = null;
        adjustFocusedInput();
      }, 240);
    };

    const handleFocusOut = () => {
      // Only drop pending keyboard adjustments. Do not cancel an in-flight smart
      // scroll: checking an answer disables (and so blurs) the focused input, and
      // cancelling here would stop the glide to the feedback and Next button.
      clearTimers();
    };

    const handleViewportResize = () => {
      const nextH = getVisibleHeight();
      const shrankSignificantly = lastVisibleHeight - nextH > 60;
      lastVisibleHeight = nextH;

      const active = document.activeElement;
      if (!active || !root.contains(active) || !isTextEditableControl(active)) {
        return;
      }

      if (shrankSignificantly || resizeSettleTimer !== null) {
        // Cancel focus fallback & coalesce intermediate keyboard animation frames into one smooth glide
        if (focusFallbackTimer !== null) {
          window.clearTimeout(focusFallbackTimer);
          focusFallbackTimer = null;
        }
        cancelSmartScroll();
        if (resizeSettleTimer !== null) {
          window.clearTimeout(resizeSettleTimer);
        }
        resizeSettleTimer = window.setTimeout(() => {
          resizeSettleTimer = null;
          adjustFocusedInput();
        }, 110);
      }
    };

    root.addEventListener("focusin", handleFocusIn);
    root.addEventListener("focusout", handleFocusOut);
    vv?.addEventListener("resize", handleViewportResize);
    window.addEventListener("resize", handleViewportResize);

    return () => {
      clearTimers();
      root.removeEventListener("focusin", handleFocusIn);
      root.removeEventListener("focusout", handleFocusOut);
      vv?.removeEventListener("resize", handleViewportResize);
      window.removeEventListener("resize", handleViewportResize);
    };
  }, [containerRef, enabled]);
}
