import { prefersReducedMotion } from "@/lib/ui/motion";

const DEFAULT_HEADER_OFFSET_PX = 76;
const WHEEL_LINE_HEIGHT_PX = 36;
const WHEEL_DAMPING = 8.5;
const WHEEL_SETTLE_EPSILON_PX = 0.35;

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
let cancelManualWheelMomentum: (() => void) | null = null;

/**
 * Refined quartic ease-in-out curve for calm, velvety editorial scrolling
 * with gentle acceleration and feather-soft landing deceleration.
 */
export function easeEditorialScroll(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 8 * clamped * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 4) / 2;
}

/**
 * Computes a calm, visibly smooth editorial scroll duration scaled to travel distance:
 * - Standard motion: 820ms–1360ms for unhurried, Apple-like section gliding.
 * - Reduced motion (e.g. Windows OS animation toggle off): 580ms–880ms smooth glide
 *   on explicit nav-link clicks so scrolling still feels calm rather than rushed.
 */
export function computeSmoothScrollDuration(
  distancePx: number,
  reducedMotion = false
): number {
  const abs = Math.abs(distancePx);
  if (abs < 4) return 0;
  if (reducedMotion) {
    return Math.round(Math.max(580, Math.min(880, 520 + abs * 0.16)));
  }
  return Math.round(Math.max(820, Math.min(1360, 740 + abs * 0.28)));
}

/**
 * Normalizes `WheelEvent.deltaY` across pixel, line (Firefox/Windows mouse),
 * and page modes into consistent CSS pixels.
 */
export function normalizeWheelDeltaY(
  deltaY: number,
  deltaMode: number,
  viewportHeight: number
): number {
  if (deltaMode === 1) {
    return deltaY * WHEEL_LINE_HEIGHT_PX;
  }
  if (deltaMode === 2) {
    return deltaY * Math.max(320, viewportHeight * 0.85);
  }
  return deltaY;
}

/**
 * Framerate-independent exponential damping step for silky manual wheel scrolling.
 */
export function stepSmoothWheelScroll(
  currentY: number,
  targetY: number,
  dtSec: number,
  damping: number = WHEEL_DAMPING
): { nextY: number; settled: boolean } {
  const diff = targetY - currentY;
  if (Math.abs(diff) <= WHEEL_SETTLE_EPSILON_PX) {
    return { nextY: targetY, settled: true };
  }
  const safeDt = Math.max(0.001, Math.min(0.05, dtSec));
  const alpha = 1 - Math.exp(-damping * safeDt);
  const nextY = currentY + diff * alpha;
  if (Math.abs(targetY - nextY) <= WHEEL_SETTLE_EPSILON_PX) {
    return { nextY: targetY, settled: true };
  }
  return { nextY, settled: false };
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

function hasScrollableVerticalAncestor(
  target: EventTarget | null,
  deltaY: number
): boolean {
  if (typeof Element === "undefined" || !(target instanceof Element)) {
    return false;
  }
  let el: Element | null = target;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      el.scrollHeight > el.clientHeight + 2
    ) {
      const canScrollDown =
        deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      const canScrollUp = deltaY < 0 && el.scrollTop > 1;
      if (canScrollDown || canScrollUp) {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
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
 * Attaches a lightweight, zero-dependency, framerate-independent smooth wheel
 * scroller strictly for the public landing page.
 *
 * - Converts stepped desktop mouse-wheel ticks into silky damped inertia.
 * - Preserves pinch-zoom (`ctrlKey`/`metaKey`), horizontal trackpad gestures,
 *   inner scrollable elements, native scrollbar dragging, touch swipes, and
 *   keyboard scrolling without hijacking.
 * - Hands off seamlessly whenever programmatic navbar scrolling starts or is
 *   interrupted by the user's wheel.
 */
export function attachEditorialWheelScroll(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  let rafId: number | null = null;
  let currentY = window.scrollY || window.pageYOffset || 0;
  let targetY = currentY;
  let lastTimestamp: number | null = null;
  let previousInlineScrollBehavior: string | null = null;

  const stopWheelLoop = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTimestamp = null;
    if (previousInlineScrollBehavior !== null) {
      document.documentElement.style.scrollBehavior =
        previousInlineScrollBehavior;
      previousInlineScrollBehavior = null;
    }
  };

  cancelManualWheelMomentum = stopWheelLoop;

  const tick = (now: number) => {
    const dtSec = lastTimestamp === null ? 1 / 60 : (now - lastTimestamp) / 1000;
    lastTimestamp = now;

    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    targetY = Math.max(0, Math.min(maxScroll, targetY));

    const { nextY, settled } = stepSmoothWheelScroll(
      currentY,
      targetY,
      dtSec,
      WHEEL_DAMPING
    );
    currentY = nextY;
    setImmediateWindowScrollY(currentY);

    if (settled) {
      stopWheelLoop();
    } else {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const handleWheel = (event: WheelEvent) => {
    // Allow browser zoom and horizontal-dominant gestures natively
    if (event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

    const deltaPx = normalizeWheelDeltaY(
      event.deltaY,
      event.deltaMode,
      window.innerHeight
    );
    if (Math.abs(deltaPx) < 0.01) return;

    // Never hijack nested scrollable panels
    if (hasScrollableVerticalAncestor(event.target, deltaPx)) return;

    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    if (maxScroll <= 0) return;

    // Yield immediately from any active programmatic nav scroll without a jump
    if (activeScrollRafId !== null) {
      cancelActiveSmoothScroll(true);
    }

    event.preventDefault();

    const liveY = window.scrollY || window.pageYOffset || 0;
    if (rafId === null) {
      currentY = liveY;
      targetY = liveY;
      previousInlineScrollBehavior =
        document.documentElement.style.scrollBehavior;
      document.documentElement.style.scrollBehavior = "auto";
    }

    targetY = Math.max(0, Math.min(maxScroll, targetY + deltaPx));

    if (rafId === null) {
      lastTimestamp = null;
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (SCROLL_INTERRUPT_KEYS.has(event.key)) {
      stopWheelLoop();
    }
  };

  const handlePointerDown = (event: PointerEvent) => {
    // Stop wheel momentum immediately if user grabs the native vertical scrollbar
    if (event.clientX >= document.documentElement.clientWidth) {
      stopWheelLoop();
    }
  };

  const handleTouchStart = () => {
    stopWheelLoop();
  };

  const handleWindowBlur = () => {
    stopWheelLoop();
  };

  window.addEventListener("wheel", handleWheel, { passive: false });
  window.addEventListener("keydown", handleKeyDown, { passive: true });
  window.addEventListener("pointerdown", handlePointerDown, { passive: true });
  window.addEventListener("touchstart", handleTouchStart, { passive: true });
  window.addEventListener("blur", handleWindowBlur);

  return () => {
    stopWheelLoop();
    if (cancelManualWheelMomentum === stopWheelLoop) {
      cancelManualWheelMomentum = null;
    }
    window.removeEventListener("wheel", handleWheel);
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("touchstart", handleTouchStart);
    window.removeEventListener("blur", handleWindowBlur);
  };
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

  cancelManualWheelMomentum?.();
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
