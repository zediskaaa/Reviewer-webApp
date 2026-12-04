"use client";

import { useEffect, useState } from "react";

export interface MobileViewportState {
  isMobile: boolean;
  viewportWidth: number;
  /** Height occluded at the bottom by the mobile virtual keyboard (0 when closed or unsupported) */
  keyboardInset: number;
  isKeyboardOpen: boolean;
}

export interface VisualViewportLike {
  width: number;
  height: number;
  offsetTop: number;
}

export const MOBILE_MAX_WIDTH = 767;
export const KEYBOARD_OPEN_THRESHOLD = 90;
export const MIN_PRIMARY_UNDO_WIDTH = 360;

/**
 * Pure viewport calculation helper used by `useMobileViewport` and unit tests.
 * Safely handles missing VisualViewport (fallback to innerWidth/0 inset) and
 * filters small browser address-bar resizes (< 40px).
 */
export function computeMobileViewportState(
  innerWidth: number,
  innerHeight: number,
  visualViewport?: VisualViewportLike | null
): MobileViewportState {
  const width = visualViewport?.width ?? innerWidth;
  const isMobile = width <= MOBILE_MAX_WIDTH;

  let keyboardInset = 0;
  if (isMobile && visualViewport) {
    const rawInset = Math.round(
      innerHeight - visualViewport.height - visualViewport.offsetTop
    );
    keyboardInset = rawInset > 40 ? rawInset : 0;
  }

  return {
    isMobile,
    viewportWidth: Math.round(width),
    keyboardInset,
    isKeyboardOpen: keyboardInset >= KEYBOARD_OPEN_THRESHOLD,
  };
}

/**
 * Moves Undo into the More Formatting overflow drawer on ultra-narrow viewports
 * (< 360px, e.g. 320px) so primary toolbar touch targets stay ~44px without horizontal overflow.
 */
export function shouldShowUndoInPrimaryToolbar(viewportWidth: number): boolean {
  return viewportWidth >= MIN_PRIMARY_UNDO_WIDTH;
}

/**
 * When the mobile "More formatting" drawer is open, formatting commands must run
 * without calling `.focus()` on contenteditable so Android/iOS does not pop the
 * virtual keyboard back up over the editor.
 */
export function shouldFocusEditorOnToolbarAction(
  isMobile: boolean,
  moreSheetOpen: boolean
): boolean {
  return !(isMobile && moreSheetOpen);
}

/**
 * Docks the mobile "More formatting" drawer cleanly at the bottom edge (0px)
 * while the virtual keyboard is dismissed, instead of stacking it above the keyboard.
 */
export function computeMobileToolbarBottomOffset(
  keyboardInset: number,
  moreSheetOpen: boolean
): number {
  return moreSheetOpen ? 0 : Math.max(0, keyboardInset);
}

function readViewportState(): MobileViewportState {
  if (typeof window === "undefined") {
    return {
      isMobile: false,
      viewportWidth: 1024,
      keyboardInset: 0,
      isKeyboardOpen: false,
    };
  }
  return computeMobileViewportState(
    window.innerWidth,
    window.innerHeight,
    window.visualViewport
  );
}

/**
 * Tracks responsive breakpoints, Visual Viewport API virtual-keyboard offsets
 * (iOS Safari & Android Chrome), and screen orientation changes with a smooth
 * rAF throttle and safe fallback for browsers without VisualViewport.
 */
export function useMobileViewport(): MobileViewportState {
  const [state, setState] = useState<MobileViewportState>(() =>
    readViewportState()
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    let rafId: number | null = null;

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const next = readViewportState();
        setState((prev) => {
          if (
            prev.isMobile === next.isMobile &&
            prev.viewportWidth === next.viewportWidth &&
            prev.keyboardInset === next.keyboardInset &&
            prev.isKeyboardOpen === next.isKeyboardOpen
          ) {
            return prev;
          }
          return next;
        });
      });
    };

    scheduleUpdate();

    window.addEventListener("resize", scheduleUpdate, { passive: true });
    window.addEventListener("orientationchange", scheduleUpdate, {
      passive: true,
    });

    const vv = window.visualViewport;
    vv?.addEventListener("resize", scheduleUpdate, { passive: true });
    vv?.addEventListener("scroll", scheduleUpdate, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("orientationchange", scheduleUpdate);
      vv?.removeEventListener("resize", scheduleUpdate);
      vv?.removeEventListener("scroll", scheduleUpdate);
    };
  }, []);

  return state;
}
