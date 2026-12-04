import { prefersReducedMotion } from "@/lib/ui/motion";

const DEFAULT_HEADER_OFFSET_PX = 76;

const SCROLL_INTERRUPT_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

export interface SmoothScrollCallbacks {
  onComplete?: () => void;
  onInterrupt?: () => void;
}

let activeScrollRafId: number | null = null;
let cleanupActiveScroll: (() => void) | null = null;
let activeInterruptCallback: (() => void) | null = null;

/**
 * Refined cubic ease-in-out curve for calm, natural editorial scrolling.
 */
export function easeEditorialScroll(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Computes a visibly smooth scroll duration scaled to travel distance:
 * - Standard motion: 520ms–920ms for fluid acceleration and deceleration.
 * - Reduced motion (e.g. Windows animation toggle off): brisk, comfortable
 *   240ms–340ms glide on explicit click rather than an abrupt 0ms teleport.
 */
export function computeSmoothScrollDuration(
  distancePx: number,
  reducedMotion = false
): number {
  const abs = Math.abs(distancePx);
  if (abs < 4) return 0;
  if (reducedMotion) {
    return Math.round(Math.max(240, Math.min(340, 220 + abs * 0.05)));
  }
  return Math.round(Math.max(520, Math.min(920, 440 + abs * 0.24)));
}

/**
 * Computes the clamped vertical scroll target for an element rect relative to
 * the current scroll offset, accounting for the sticky navigation bar height.
 */
export function computeSectionScrollTarget(
  elementTopInViewport: number,
  currentScrollY: number,
  headerOffsetPx: number = DEFAULT_HEADER_OFFSET_PX
): number {
  return Math.max(
    0,
    Math.round(currentScrollY + elementTopInViewport - headerOffsetPx)
  );
}

function setImmediateWindowScrollY(y: number): void {
  const clamped = Math.max(0, y);
  try {
    // `"instant"` explicitly bypasses CSS `html { scroll-behavior: smooth }`
    // so our 60/120fps rAF curve never fights the browser's native smoother.
    window.scrollTo({
      top: clamped,
      left: 0,
      behavior: "instant" as ScrollBehavior,
    });
  } catch {
    window.scrollTo(0, clamped);
  }
}

export function cancelActiveSmoothScroll(notifyInterrupt = false): void {
  if (typeof window !== "undefined" && activeScrollRafId !== null) {
    window.cancelAnimationFrame(activeScrollRafId);
    activeScrollRafId = null;
  }
  if (cleanupActiveScroll) {
    cleanupActiveScroll();
    cleanupActiveScroll = null;
  }
  const cb = activeInterruptCallback;
  activeInterruptCallback = null;
  if (notifyInterrupt && cb) {
    cb();
  }
}

/**
 * Animates vertical window scroll smoothly to `targetY` (or a live target resolver)
 * using `requestAnimationFrame` while temporarily disabling CSS `scroll-behavior`
 * on `<html>` so frames glide cleanly without double-smoothing or snapping.
 * Automatically yields immediately if the user scrolls manually with wheel, touch,
 * or scroll keys.
 */
export function smoothScrollToY(
  targetY: number | (() => number),
  callbacks?: SmoothScrollCallbacks
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  cancelActiveSmoothScroll(false);

  const resolveDestination = (): number => {
    const raw = typeof targetY === "function" ? targetY() : targetY;
    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    return Math.max(0, Math.min(maxScroll, Math.round(raw)));
  };

  const startY = window.scrollY || window.pageYOffset || 0;
  const initialDestination = resolveDestination();
  const initialDelta = initialDestination - startY;

  if (Math.abs(initialDelta) < 2) {
    callbacks?.onComplete?.();
    return;
  }

  const reduced = prefersReducedMotion();
  const duration = computeSmoothScrollDuration(initialDelta, reduced);
  let startTime: number | null = null;
  activeInterruptCallback = callbacks?.onInterrupt ?? null;

  // Temporarily override `html { scroll-behavior: smooth }` while stepping frames
  const rootEl = document.documentElement;
  const previousInlineScrollBehavior = rootEl.style.scrollBehavior;
  rootEl.style.scrollBehavior = "auto";

  const onPointerOrWheelInterrupt = () => {
    cancelActiveSmoothScroll(true);
  };

  const onKeyInterrupt = (event: KeyboardEvent) => {
    if (SCROLL_INTERRUPT_KEYS.has(event.key)) {
      cancelActiveSmoothScroll(true);
    }
  };

  window.addEventListener("wheel", onPointerOrWheelInterrupt, { passive: true });
  window.addEventListener("touchmove", onPointerOrWheelInterrupt, {
    passive: true,
  });
  window.addEventListener("keydown", onKeyInterrupt, { passive: true });

  cleanupActiveScroll = () => {
    rootEl.style.scrollBehavior = previousInlineScrollBehavior;
    window.removeEventListener("wheel", onPointerOrWheelInterrupt);
    window.removeEventListener("touchmove", onPointerOrWheelInterrupt);
    window.removeEventListener("keydown", onKeyInterrupt);
  };

  const step = (now: number) => {
    if (startTime === null) {
      startTime = now;
    }
    const elapsed = Math.max(0, now - startTime);
    const progress = duration > 0 ? Math.min(1, elapsed / duration) : 1;
    const eased = easeEditorialScroll(progress);
    const liveDestination = resolveDestination();
    const nextY = startY + (liveDestination - startY) * eased;

    setImmediateWindowScrollY(nextY);

    if (progress < 1) {
      activeScrollRafId = window.requestAnimationFrame(step);
    } else {
      setImmediateWindowScrollY(liveDestination);
      activeScrollRafId = null;
      activeInterruptCallback = null;
      if (cleanupActiveScroll) {
        cleanupActiveScroll();
        cleanupActiveScroll = null;
      }
      callbacks?.onComplete?.();
    }
  };

  activeScrollRafId = window.requestAnimationFrame(step);
}

/**
 * Smoothly scrolls to a landing page section by DOM id, automatically measuring
 * any sticky `<header>` height if `headerOffsetPx` is omitted, dynamically
 * tracking layout shifts during scroll, and syncing the URL hash cleanly.
 */
export function smoothScrollToSection(
  sectionId: string,
  headerOffsetPx?: number,
  callbacks?: SmoothScrollCallbacks
): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const cleanId = sectionId.replace(/^#/, "");
  const initialElement = document.getElementById(cleanId);
  if (!initialElement) return false;

  const resolveSectionY = (): number => {
    const el = document.getElementById(cleanId) ?? initialElement;
    const resolvedOffset =
      headerOffsetPx ??
      (document.querySelector("header")?.getBoundingClientRect().height ||
        DEFAULT_HEADER_OFFSET_PX);
    const rect = el.getBoundingClientRect();
    const currentScrollY = window.scrollY || window.pageYOffset || 0;
    return computeSectionScrollTarget(rect.top, currentScrollY, resolvedOffset);
  };

  smoothScrollToY(resolveSectionY, callbacks);

  try {
    window.history.replaceState(null, "", `#${cleanId}`);
  } catch {
    // Ignore restricted history API environments
  }

  return true;
}

/**
 * Smoothly scrolls back to the top of the landing page and clears any section hash.
 */
export function smoothScrollToTop(callbacks?: SmoothScrollCallbacks): void {
  if (typeof window === "undefined") return;
  smoothScrollToY(0, callbacks);

  if (window.location.hash) {
    try {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}`
      );
    } catch {
      // Ignore restricted history API environments
    }
  }
}
