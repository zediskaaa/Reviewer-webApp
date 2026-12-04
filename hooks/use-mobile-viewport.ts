"use client";

import { useEffect, useState } from "react";

export interface MobileViewportState {
  /** Narrow mobile phone breakpoint (<= 767px) */
  isMobile: boolean;
  /** Mobile, tablet, and iPad adaptive editor breakpoint (<= 1023px, or touch device with soft keyboard open) */
  isCompactViewport: boolean;
  viewportWidth: number;
  /** Actual visible viewport height (Visual Viewport API when available, else innerHeight) */
  viewportHeight: number;
  /** Visual Viewport vertical scroll offset (critical on iOS / iPadOS Safari when keyboard opens) */
  viewportOffsetTop: number;
  /** Height occluded at the bottom by the mobile virtual keyboard (0 when closed or unsupported) */
  keyboardInset: number;
  isKeyboardOpen: boolean;
}

export interface VisualViewportLike {
  width: number;
  height: number;
  offsetTop: number;
  scale?: number;
}

export const MOBILE_MAX_WIDTH = 767;
export const COMPACT_EDITOR_MAX_WIDTH = 1023;
export const KEYBOARD_DETECTION_MAX_WIDTH = 1366;
export const KEYBOARD_OPEN_THRESHOLD = 90;
export const MIN_PRIMARY_UNDO_WIDTH = 360;

/**
 * Pure viewport calculation helper used by `useMobileViewport` and unit tests.
 * Safely handles missing VisualViewport (fallback to innerWidth/innerHeight/0 inset),
 * filters small browser address-bar resizes (< 40px) and pinch-zoom scaling, and supports
 * phones, tablets, and iPads across portrait & landscape orientations.
 */
export function computeMobileViewportState(
  innerWidth: number,
  innerHeight: number,
  visualViewport?: VisualViewportLike | null
): MobileViewportState {
  const width = visualViewport?.width ?? innerWidth;
  const height = visualViewport?.height ?? innerHeight;
  const offsetTop = Math.max(0, Math.round(visualViewport?.offsetTop ?? 0));
  const scale = visualViewport?.scale ?? 1;
  const isMobile = width <= MOBILE_MAX_WIDTH;
  const isCompactWidth = width <= COMPACT_EDITOR_MAX_WIDTH;

  let keyboardInset = 0;
  if (
    width <= KEYBOARD_DETECTION_MAX_WIDTH &&
    visualViewport &&
    scale <= 1.05
  ) {
    const rawInset = Math.round(
      innerHeight - visualViewport.height - visualViewport.offsetTop
    );
    keyboardInset = rawInset > 40 ? rawInset : 0;
  }

  const isKeyboardOpen = keyboardInset >= KEYBOARD_OPEN_THRESHOLD;

  return {
    isMobile,
    isCompactViewport: isCompactWidth || isKeyboardOpen,
    viewportWidth: Math.round(width),
    viewportHeight: Math.max(240, Math.round(height)),
    viewportOffsetTop: offsetTop,
    keyboardInset,
    isKeyboardOpen,
  };
}

/**
 * Dynamically computes the maximum height for the docked More Formatting panel so
 * the writing area above it always retains comfortable vertical room across short
 * phones, landscape orientations, tablets, iPads, and in-app browsers.
 */
export function computeAdaptivePanelMaxHeight(viewportHeight: number): number {
  const safeHeight = Math.max(280, Math.round(viewportHeight));
  // Reserve room for compact modal header (~52px), primary toolbar (~52px),
  // and an unobstructed writing surface above the panel (>= 120px in phone landscape, more in portrait).
  const minReservedAbove = safeHeight < 500 ? 220 : 260;
  const maxAllowed = Math.max(120, safeHeight - minReservedAbove);
  const target = Math.round(safeHeight * 0.44);
  return Math.min(320, maxAllowed, Math.max(140, target));
}

/**
 * Moves Undo into the More Formatting overflow drawer on ultra-narrow viewports
 * (< 360px, e.g. 320px) so primary toolbar touch targets stay ~44px without horizontal overflow.
 */
export function shouldShowUndoInPrimaryToolbar(viewportWidth: number): boolean {
  return viewportWidth >= MIN_PRIMARY_UNDO_WIDTH;
}

/**
 * When the compact "More formatting" drawer is open, formatting commands must run
 * without calling `.focus()` on contenteditable so Android/iOS/iPadOS does not pop
 * the virtual keyboard back up over the editor.
 */
export function shouldFocusEditorOnToolbarAction(
  isCompactOrMobile: boolean,
  moreSheetOpen: boolean
): boolean {
  return !(isCompactOrMobile && moreSheetOpen);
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

/**
 * Computes Visual-Viewport-locked inline positioning for full-height compact editor
 * dialogs so Android Chrome, iOS Safari, iPadOS Safari, and in-app browsers keep
 * the writing surface and docked toolbar cleanly inside the live visible viewport.
 */
export function computeAdaptiveEditorDialogStyle(
  viewport: Pick<
    MobileViewportState,
    "isCompactViewport" | "viewportHeight" | "viewportOffsetTop"
  >,
  adaptiveActive: boolean
): React.CSSProperties | undefined {
  if (!adaptiveActive || !viewport.isCompactViewport) return undefined;
  return {
    top: `${viewport.viewportOffsetTop}px`,
    height: `${viewport.viewportHeight}px`,
    maxHeight: `${viewport.viewportHeight}px`,
  };
}

function readViewportState(): MobileViewportState {
  if (typeof window === "undefined") {
    return {
      isMobile: false,
      isCompactViewport: false,
      viewportWidth: 1024,
      viewportHeight: 800,
      viewportOffsetTop: 0,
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
 * Tracks responsive breakpoints, Visual Viewport API virtual-keyboard offsets & live
 * heights (iOS Safari, iPadOS Safari, Android Chrome, in-app browsers), and orientation
 * changes with a smooth rAF throttle and safe fallback when VisualViewport is absent.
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
            prev.isCompactViewport === next.isCompactViewport &&
            prev.viewportWidth === next.viewportWidth &&
            prev.viewportHeight === next.viewportHeight &&
            prev.viewportOffsetTop === next.viewportOffsetTop &&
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
