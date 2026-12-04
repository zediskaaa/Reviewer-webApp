import type { SrsRating } from "@/types/storage";

/**
 * Centralized folionz motion timing & easing constants (zero runtime dependencies).
 * Keep aligned with the CSS custom properties defined in `app/globals.css`.
 */
export const MOTION_DURATIONS = {
  tapMs: 130,
  menuMs: 210,
  feedbackMs: 320,
  cardAdvanceDelayMs: 240,
  navigationMs: 300,
  flipMs: 440,
  themeMs: 440,
  scoreCountMs: 520,
} as const;

export const MOTION_EASINGS = {
  standard: "cubic-bezier(0.22, 1, 0.36, 1)",
  spring: "cubic-bezier(0.34, 1.32, 0.64, 1)",
  flip: "cubic-bezier(0.22, 0.9, 0.28, 1)",
  theme: "cubic-bezier(0.22, 1, 0.36, 1)",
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
 * Computes the exact circular clip-path radius required to cover the farthest
 * corner of the viewport from the clicked theme-toggle origin.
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
  return Math.ceil(Math.hypot(maxDx, maxDy));
}

/**
 * Resolves viewport coordinates from a pointer/click event or falls back to the
 * element's center (supporting keyboard Enter/Space activation cleanly).
 */
export function extractElementOrigin(
  el: HTMLElement | null | undefined,
  pointer?: { clientX?: number; clientY?: number }
): ThemeTransitionOrigin | undefined {
  if (
    pointer &&
    typeof pointer.clientX === "number" &&
    typeof pointer.clientY === "number" &&
    (pointer.clientX > 0 || pointer.clientY > 0)
  ) {
    return { x: pointer.clientX, y: pointer.clientY };
  }
  if (!el) return undefined;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) return undefined;
  return {
    x: Math.round(rect.left + rect.width / 2),
    y: Math.round(rect.top + rect.height / 2),
  };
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
