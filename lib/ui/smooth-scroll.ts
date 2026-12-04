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
let cleanupInterruptListeners: (() => void) | null = null;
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
 * Computes a natural scroll duration scaled gently to distance (420ms–780ms)
 * so short hops feel crisp and long returns to top feel fluid without dragging.
 */
export function computeSmoothScrollDuration(distancePx: number): number {
  const abs = Math.abs(distancePx);
  if (abs < 4) return 0;
  return Math.round(Math.max(420, Math.min(780, 360 + abs * 0.22)));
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

export function cancelActiveSmoothScroll(notifyInterrupt = false): void {
  if (typeof window !== "undefined" && activeScrollRafId !== null) {
    window.cancelAnimationFrame(activeScrollRafId);
    activeScrollRafId = null;
  }
  if (cleanupInterruptListeners) {
    cleanupInterruptListeners();
    cleanupInterruptListeners = null;
  }
  const cb = activeInterruptCallback;
  activeInterruptCallback = null;
  if (notifyInterrupt && cb) {
    cb();
  }
}

/**
 * Animates vertical window scroll smoothly to `targetY` using `requestAnimationFrame`.
 * Automatically yields immediately if the user scrolls manually with wheel, touch,
 * or scroll keys, and falls back to instant scrolling under `prefers-reduced-motion: reduce`.
 */
export function smoothScrollToY(
  targetY: number,
  callbacks?: SmoothScrollCallbacks
): void {
  if (typeof window === "undefined") return;

  cancelActiveSmoothScroll(false);

  const maxScroll = Math.max(
    0,
    document.documentElement.scrollHeight - window.innerHeight
  );
  const destination = Math.max(0, Math.min(maxScroll, Math.round(targetY)));
  const startY = window.scrollY || window.pageYOffset || 0;
  const delta = destination - startY;

  if (Math.abs(delta) < 2) {
    callbacks?.onComplete?.();
    return;
  }

  if (prefersReducedMotion()) {
    window.scrollTo({ top: destination, behavior: "auto" });
    callbacks?.onComplete?.();
    return;
  }

  const duration = computeSmoothScrollDuration(delta);
  const startTime = performance.now();
  activeInterruptCallback = callbacks?.onInterrupt ?? null;

  const onPointerOrWheelInterrupt = () => {
    cancelActiveSmoothScroll(true);
  };

  const onKeyInterrupt = (event: KeyboardEvent) => {
    if (SCROLL_INTERRUPT_KEYS.has(event.key)) {
      cancelActiveSmoothScroll(true);
    }
  };

  window.addEventListener("wheel", onPointerOrWheelInterrupt, { passive: true });
  window.addEventListener("touchmove", onPointerOrWheelInterrupt, { passive: true });
  window.addEventListener("keydown", onKeyInterrupt, { passive: true });

  cleanupInterruptListeners = () => {
    window.removeEventListener("wheel", onPointerOrWheelInterrupt);
    window.removeEventListener("touchmove", onPointerOrWheelInterrupt);
    window.removeEventListener("keydown", onKeyInterrupt);
  };

  const step = (now: number) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = easeEditorialScroll(progress);
    const nextY = startY + delta * eased;

    // Bypass CSS scroll-behavior during rAF stepping so browsers never double-smooth.
    window.scrollTo({ top: nextY, behavior: "auto" });

    if (progress < 1) {
      activeScrollRafId = window.requestAnimationFrame(step);
    } else {
      activeScrollRafId = null;
      activeInterruptCallback = null;
      if (cleanupInterruptListeners) {
        cleanupInterruptListeners();
        cleanupInterruptListeners = null;
      }
      callbacks?.onComplete?.();
    }
  };

  activeScrollRafId = window.requestAnimationFrame(step);
}

/**
 * Smoothly scrolls to a landing page section by DOM id, automatically measuring
 * any sticky `<header>` height if `headerOffsetPx` is omitted, and syncs the URL hash.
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
  const element = document.getElementById(cleanId);
  if (!element) return false;

  const resolvedOffset =
    headerOffsetPx ??
    (document.querySelector("header")?.getBoundingClientRect().height ||
      DEFAULT_HEADER_OFFSET_PX);

  const rect = element.getBoundingClientRect();
  const currentScrollY = window.scrollY || window.pageYOffset || 0;
  const targetY = computeSectionScrollTarget(
    rect.top,
    currentScrollY,
    resolvedOffset
  );

  smoothScrollToY(targetY, callbacks);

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
