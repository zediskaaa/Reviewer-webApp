import type { SrsRating } from "@/types/storage";

/**
 * Centralized folionz motion timing & easing constants (zero runtime dependencies).
 * Keep aligned with the CSS custom properties defined in `app/globals.css`.
 */
export const MOTION_DURATIONS = {
  tapMs: 130,
  dismissMs: 150,
  menuMs: 210,
  feedbackMs: 320,
  cardAdvanceDelayMs: 240,
  navigationMs: 300,
  flipMs: 440,
  themeMs: 400,
  scoreCountMs: 520,
} as const;

export const MOTION_EASINGS = {
  standard: "cubic-bezier(0.22, 1, 0.36, 1)",
  spring: "cubic-bezier(0.34, 1.32, 0.64, 1)",
  flip: "cubic-bezier(0.22, 0.9, 0.28, 1)",
  /**
   * Balanced sweep curve for full-screen circular theme reveals: avoids the
   * long asymptotic stall near 96-99% that makes steep ease-out curves appear
   * to freeze in the farthest viewport corner.
   */
  theme: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;

export interface ThemeTransitionOrigin {
  x: number;
  y: number;
}

export type CardNavigationDirection =
  | "forward"
  | "backward"
  | "shuffle"
  | "reverse"
  | "neutral";

export type FlashcardRatingFeedbackKind = "incorrect" | "hard" | "correct";

/**
 * Computes the circular clip-path radius required to sweep cleanly past the
 * farthest corner of the snapshot viewport from the theme-toggle origin.
 *
 * Includes a small deterministic overshoot (+6% + 24px) so the reveal boundary
 * clears the farthest corner while velocity is still smoothly active—eliminating
 * any visual hesitation, lingering corner patch, or abrupt final snap.
 */
export function computeThemeRevealRadius(
  originX: number,
  originY: number,
  viewportWidth: number,
  viewportHeight: number
): number {
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const clampedX = Math.min(safeW, Math.max(0, originX));
  const clampedY = Math.min(safeH, Math.max(0, originY));
  const maxDx = Math.max(clampedX, safeW - clampedX);
  const maxDy = Math.max(clampedY, safeH - clampedY);
  const exactCornerDistance = Math.hypot(maxDx, maxDy);
  return Math.ceil(exactCornerDistance * 1.06) + 24;
}

export interface ViewportSnapshotBounds {
  width: number;
  height: number;
}

/**
 * Resolves the full View Transition snapshot containing block dimensions across
 * desktop browsers, mobile dynamic toolbars (`lvh`), safe areas, and pinch-zoom.
 */
export function resolveThemeSnapshotViewport(env?: {
  innerWidth?: number;
  innerHeight?: number;
  clientWidth?: number;
  clientHeight?: number;
  visualViewportWidth?: number;
  visualViewportHeight?: number;
  visualViewportOffsetLeft?: number;
  visualViewportOffsetTop?: number;
  screenHeight?: number;
  isCoarsePointer?: boolean;
}): ViewportSnapshotBounds {
  const innerW =
    env?.innerWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1024);
  const innerH =
    env?.innerHeight ?? (typeof window !== "undefined" ? window.innerHeight : 768);
  const clientW =
    env?.clientWidth ??
    (typeof document !== "undefined" ? document.documentElement.clientWidth : 0);
  const clientH =
    env?.clientHeight ??
    (typeof document !== "undefined" ? document.documentElement.clientHeight : 0);
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  const vvRight =
    (env?.visualViewportWidth ?? vv?.width ?? 0) +
    (env?.visualViewportOffsetLeft ?? vv?.offsetLeft ?? 0);
  const vvBottom =
    (env?.visualViewportHeight ?? vv?.height ?? 0) +
    (env?.visualViewportOffsetTop ?? vv?.offsetTop ?? 0);

  const baseWidth = Math.max(innerW || 0, clientW || 0, Math.ceil(vvRight)) || 1024;
  let baseHeight = Math.max(innerH || 0, clientH || 0, Math.ceil(vvBottom)) || 768;

  // On mobile/tablet touch browsers, the View Transition snapshot containing block
  // uses the large viewport (100lvh, including collapsible browser bars & safe areas),
  // which can be taller than window.innerHeight.
  const isCoarse =
    env?.isCoarsePointer ??
    (typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches);

  if (isCoarse) {
    const screenH =
      env?.screenHeight ??
      (typeof window !== "undefined" ? window.screen?.height ?? 0 : 0);
    if (screenH > baseHeight) {
      baseHeight = Math.min(baseHeight + 180, screenH);
    }
  }

  return { width: baseWidth, height: baseHeight };
}

/**
 * Resolves viewport coordinates for a theme reveal origin.
 * Anchors to the control's optical center when available (creating a clean
 * concentric expansion out of the toggle button on click, touch, and keyboard),
 * falling back to pointer coordinates only when no element bounds exist.
 */
export function extractElementOrigin(
  el: HTMLElement | null | undefined,
  pointer?: { clientX?: number; clientY?: number }
): ThemeTransitionOrigin | undefined {
  if (el) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return {
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
      };
    }
  }
  if (
    pointer &&
    typeof pointer.clientX === "number" &&
    typeof pointer.clientY === "number" &&
    (pointer.clientX > 0 || pointer.clientY > 0)
  ) {
    return { x: Math.round(pointer.clientX), y: Math.round(pointer.clientY) };
  }
  return undefined;
}

/**
 * SSR-safe reduced-motion preference check.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Determines directional slide orientation when moving between indexed cards/questions.
 */
export function resolveDirectionalStep(
  prevIndex: number,
  nextIndex: number
): "forward" | "backward" | "neutral" {
  if (nextIndex > prevIndex) return "forward";
  if (nextIndex < prevIndex) return "backward";
  return "neutral";
}

/**
 * Maps an SM-2 flashcard rating to its visual motion feedback profile.
 */
export function classifyFlashcardRatingFeedback(
  rating: SrsRating
): FlashcardRatingFeedbackKind {
  if (rating === "again") return "incorrect";
  if (rating === "hard") return "hard";
  return "correct";
}
