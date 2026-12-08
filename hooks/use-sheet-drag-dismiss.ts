"use client";

import * as React from "react";

const MOBILE_SHEET_MEDIA_QUERY = "(max-width: 767px)";
const INTERACTIVE_TARGET_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [data-no-sheet-drag="true"]';

/**
 * Maps raw vertical pointer displacement into sheet translateY:
 * - Downward pull (>= 0) tracks 1:1 with the finger/cursor.
 * - Upward over-pull (< 0) applies subtle iOS-style rubber-band resistance.
 */
export function computeSheetDragOffset(deltaY: number): number {
  if (!Number.isFinite(deltaY)) return 0;
  if (deltaY >= 0) return deltaY;
  return -Math.min(18, Math.sqrt(-deltaY) * 2.2);
}

/**
 * Smoothly attenuates the backdrop overlay opacity as the sheet slides downward.
 */
export function computeSheetOverlayOpacity(
  offsetY: number,
  sheetHeight: number
): number {
  if (!Number.isFinite(offsetY) || offsetY <= 0) return 1;
  const effectiveHeight = Math.max(240, Number.isFinite(sheetHeight) ? sheetHeight : 400);
  return Math.max(0.12, 1 - offsetY / (effectiveHeight * 1.15));
}

/**
 * Determines whether releasing a dragged bottom sheet should dismiss it or spring back.
 * Dismisses on either a sufficient pull distance (>= 24% of height, clamped 72–120px)
 * or a deliberate quick downward flick (>= 36px and >= 0.55 px/ms).
 */
export function shouldDismissSheetOnRelease(params: {
  offsetY: number;
  velocityY: number;
  sheetHeight: number;
}): boolean {
  const { offsetY, velocityY, sheetHeight } = params;
  if (!Number.isFinite(offsetY) || offsetY <= 0) return false;
  const effectiveHeight = Math.max(240, Number.isFinite(sheetHeight) ? sheetHeight : 400);
  const distanceThreshold = Math.min(120, Math.max(72, effectiveHeight * 0.24));
  if (offsetY >= distanceThreshold) return true;
  if (offsetY >= 36 && Number.isFinite(velocityY) && velocityY >= 0.55) {
    return true;
  }
  return false;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isMobileBottomSheetViewport(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(MOBILE_SHEET_MEDIA_QUERY).matches;
}

export interface UseSheetDragDismissOptions {
  open: boolean;
  onDismiss: () => void;
}

interface ActiveDragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastY: number;
  lastTime: number;
  velocityY: number;
  offsetY: number;
  sheetHeight: number;
  lockedVertical: boolean;
  capturedElement: HTMLElement | null;
}

export function useSheetDragDismiss({
  open,
  onDismiss,
}: UseSheetDragDismissOptions) {
  const sheetRef = React.useRef<HTMLDivElement | null>(null);
  const overlayRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<ActiveDragState | null>(null);
  const timerRef = React.useRef<number | null>(null);
  const onDismissRef = React.useRef(onDismiss);
  const [isDragging, setIsDragging] = React.useState(false);

  React.useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const clearTimer = React.useCallback(() => {
    if (timerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearInlineGestureStyles = React.useCallback(() => {
    const sheet = sheetRef.current;
    const overlay = overlayRef.current;
    if (sheet) {
      sheet.removeAttribute("data-sheet-gesture");
      sheet.style.transform = "";
      sheet.style.transition = "";
    }
    if (overlay) {
      overlay.removeAttribute("data-sheet-gesture");
      overlay.style.opacity = "";
      overlay.style.transition = "";
    }
  }, []);

  // Reset any lingering gesture styles on fresh open or unmount
  React.useEffect(() => {
    if (open) {
      clearTimer();
      dragRef.current = null;
      clearInlineGestureStyles();
    }
    return () => {
      clearTimer();
      dragRef.current = null;
    };
  }, [open, clearTimer, clearInlineGestureStyles]);

  const releaseCapture = (state: ActiveDragState) => {
    if (
      state.capturedElement &&
      typeof state.capturedElement.releasePointerCapture === "function"
    ) {
      try {
        if (state.capturedElement.hasPointerCapture(state.pointerId)) {
          state.capturedElement.releasePointerCapture(state.pointerId);
        }
      } catch {
        // Ignore if pointer already released
      }
    }
  };

  const onPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!open || !isMobileBottomSheetViewport()) return;
      if (!event.isPrimary) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      const target = event.target as HTMLElement | null;
      const isDirectHandle = Boolean(target?.closest('[data-sheet-handle="true"]'));
      if (!isDirectHandle && target?.closest(INTERACTIVE_TARGET_SELECTOR)) {
        return;
      }

      const sheet = sheetRef.current;
      if (!sheet) return;

      clearTimer();
      const rect = sheet.getBoundingClientRect();
      const now = performance.now();

      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastY: event.clientY,
        lastTime: now,
        velocityY: 0,
        offsetY: 0,
        sheetHeight: rect.height || 400,
        lockedVertical: isDirectHandle,
        capturedElement: event.currentTarget,
      };

      if (typeof event.currentTarget.setPointerCapture === "function") {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic or non-capturable pointers
        }
      }

      if (isDirectHandle) {
        sheet.setAttribute("data-sheet-gesture", "dragging");
        sheet.style.transition = "none";
        overlayRef.current?.setAttribute("data-sheet-gesture", "dragging");
        if (overlayRef.current) {
          overlayRef.current.style.transition = "none";
        }
        setIsDragging(true);
      }
    },
    [open, clearTimer]
  );

  const onPointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== event.pointerId) return;

      const sheet = sheetRef.current;
      if (!sheet) return;

      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;

      if (!state.lockedVertical) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          releaseCapture(state);
          dragRef.current = null;
          setIsDragging(false);
          return;
        }
        if (Math.abs(dy) < 5) {
          return;
        }
        state.lockedVertical = true;
        sheet.setAttribute("data-sheet-gesture", "dragging");
        sheet.style.transition = "none";
        if (overlayRef.current) {
          overlayRef.current.setAttribute("data-sheet-gesture", "dragging");
          overlayRef.current.style.transition = "none";
        }
        setIsDragging(true);
      }

      const now = performance.now();
      const dt = now - state.lastTime;
      if (dt > 0) {
        const instantVelocity = (event.clientY - state.lastY) / dt;
        // Exponential smoothing prevents single-frame jitter from skewing release flick velocity
        state.velocityY = state.velocityY * 0.35 + instantVelocity * 0.65;
      }
      state.lastY = event.clientY;
      state.lastTime = now;

      const offsetY = computeSheetDragOffset(dy);
      state.offsetY = offsetY;

      sheet.style.transform = `translate3d(0, ${offsetY}px, 0)`;
      if (overlayRef.current) {
        overlayRef.current.style.opacity = String(
          computeSheetOverlayOpacity(offsetY, state.sheetHeight)
        );
      }
    },
    []
  );

  const finishDrag = React.useCallback(
    (event: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== event.pointerId) return;

      releaseCapture(state);
      dragRef.current = null;
      setIsDragging(false);

      const sheet = sheetRef.current;
      const overlay = overlayRef.current;
      if (!sheet || !state.lockedVertical) {
        clearInlineGestureStyles();
        return;
      }

      const shouldDismiss =
        !cancelled &&
        shouldDismissSheetOnRelease({
          offsetY: state.offsetY,
          velocityY: state.velocityY,
          sheetHeight: state.sheetHeight,
        });

      const reduced = prefersReducedMotion();

      if (shouldDismiss) {
        sheet.setAttribute("data-sheet-gesture", "dismissing");
        if (overlay) {
          overlay.setAttribute("data-sheet-gesture", "dismissing");
        }

        if (reduced) {
          onDismissRef.current();
          return;
        }

        // Scale exit duration slightly faster for quick flicks (140ms–210ms)
        const durationMs = Math.round(
          Math.max(140, Math.min(210, 210 - Math.max(0, state.velocityY) * 45))
        );
        sheet.style.transition = `transform ${durationMs}ms cubic-bezier(0.32, 0.72, 0, 1)`;
        sheet.style.transform = "translate3d(0, 100%, 0)";
        if (overlay) {
          overlay.style.transition = `opacity ${durationMs}ms ease-out`;
          overlay.style.opacity = "0";
        }

        clearTimer();
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          onDismissRef.current();
        }, durationMs);
        return;
      }

      // Snap smoothly back to resting position
      if (reduced || state.offsetY === 0) {
        clearInlineGestureStyles();
        return;
      }

      sheet.setAttribute("data-sheet-gesture", "settling");
      sheet.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
      sheet.style.transform = "translate3d(0, 0, 0)";
      if (overlay) {
        overlay.setAttribute("data-sheet-gesture", "settling");
        overlay.style.transition = "opacity 220ms ease-out";
        overlay.style.opacity = "1";
      }

      clearTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        clearInlineGestureStyles();
      }, 250);
    },
    [clearTimer, clearInlineGestureStyles]
  );

  const onPointerUp = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => finishDrag(event, false),
    [finishDrag]
  );

  const onPointerCancel = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => finishDrag(event, true),
    [finishDrag]
  );

  const handleProps = React.useMemo(
    () => ({
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    }),
    [onPointerDown, onPointerMove, onPointerUp, onPointerCancel]
  );

  return {
    sheetRef,
    overlayRef,
    isDragging,
    handleProps,
  };
}
