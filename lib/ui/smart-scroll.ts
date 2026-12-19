import { prefersReducedMotion } from "@/lib/ui/motion";
import { cancelActiveSmoothScroll } from "@/lib/ui/smooth-scroll";

export type ScrollContainer = Window | HTMLElement;

export interface VisibleViewportBounds {
  top: number;
  bottom: number;
  height: number;
}

export interface MinimalVisibilityParams {
  targetTop: number;
  targetBottom: number;
  visibleTop: number;
  visibleBottom: number;
  currentScrollTop: number;
  maxScrollTop: number;
  topPadding?: number;
  bottomPadding?: number;
  deadzonePx?: number;
  /** When target is taller than the safe viewport: align its start (default) or end */
  tallPreference?: "start" | "end";
}

export interface PairVisibilityParams {
  primaryTop: number;
  primaryBottom: number;
  secondaryTop: number;
  secondaryBottom: number;
  visibleTop: number;
  visibleBottom: number;
  currentScrollTop: number;
  maxScrollTop: number;
  topPadding?: number;
  bottomPadding?: number;
  deadzonePx?: number;
}

export interface ReadingStartParams {
  cardTop: number;
  cardBottom: number;
  /** Optional header/progress/timer bar immediately above the card */
  contextTop?: number;
  visibleTop: number;
  visibleBottom: number;
  currentScrollTop: number;
  maxScrollTop: number;
  topPadding?: number;
  bottomPadding?: number;
  deadzonePx?: number;
  /**
   * When the card fits on screen but the context bar does not: "top" (default)
   * pins the card's top edge; "bottom" scrolls all the way so the card's bottom
   * edge (and its actions) sit at the bottom of the viewport.
   */
  fittingCardAnchor?: "top" | "bottom";
}

export interface SmartScrollOptions {
  /** Breathing room below top header/viewport edge (px) */
  topPadding?: number;
  /** Breathing room above floating dock/keyboard/viewport edge (px) */
  bottomPadding?: number;
  /** Ignore tiny scroll deltas below this threshold (px) */
  deadzonePx?: number;
  /** Behavior if target exceeds available viewport height */
  tallPreference?: "start" | "end";
  /**
   * Optional transitioning element (e.g. 3D flip wrapper or collapsible grid)
   * to wait for via `transitionend` before performing final measurement/scroll.
   */
  waitForTransitionEl?: HTMLElement | null;
  /** Keep tracking live target geometry during scroll if images/panels expand */
  trackLiveBounds?: boolean;
  /**
   * Reading-start only: the card's settled height when it is mid-resize (e.g. a
   * height animation), so the scroll targets the final layout, not the current frame.
   */
  resolveCardHeight?: () => number | null | undefined;
  /** Reading-start only: see {@link ReadingStartParams.fittingCardAnchor}. */
  fittingCardAnchor?: "top" | "bottom";
}

const DEFAULT_TOP_PADDING = 14;
const DEFAULT_BOTTOM_PADDING = 20;
const DEFAULT_DEADZONE_PX = 8;

const INTERRUPT_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

/**
 * Natural study-flow ease-in-out curve: crisp initial acceleration with
 * feather-soft landing deceleration so transitions feel intentional and calm.
 */
export function easeStudyScroll(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5
    ? 4 * c * c * c
    : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Scales smooth scroll duration naturally by distance while staying brisk
 * enough for rapid study sessions (240ms–480ms). Returns 0 for reduced motion.
 */
export function computeStudyScrollDuration(
  distancePx: number,
  reducedMotion = false
): number {
  const abs = Math.abs(distancePx);
  if (abs < 4 || reducedMotion) return 0;
  return Math.round(Math.max(240, Math.min(480, 210 + abs * 0.34)));
}

/**
 * Duration of a jump the reader asked for. These can cross a whole reviewer, so
 * they get longer with distance to stay easy on the eyes (500ms–1200ms).
 */
export function computeJumpScrollDuration(
  distancePx: number,
  reducedMotion = false
): number {
  const abs = Math.abs(distancePx);
  if (abs < 4 || reducedMotion) return 0;
  return Math.round(Math.max(500, Math.min(1200, 400 + Math.sqrt(abs) * 6)));
}

function clampDelta(
  rawDelta: number,
  currentScrollTop: number,
  maxScrollTop: number,
  deadzonePx: number
): number {
  const safeMax = Math.max(0, maxScrollTop);
  const clampedTarget = Math.max(
    0,
    Math.min(safeMax, Math.round(currentScrollTop + rawDelta))
  );
  const actualDelta = clampedTarget - currentScrollTop;
  if (Math.abs(actualDelta) < deadzonePx) return 0;
  return actualDelta;
}

/**
 * Pure geometric solver: computes the SMALLEST scroll delta required to bring
 * a target element (e.g. flashcard rating buttons, focused input, result footer)
 * completely inside the unobscured viewport band `[visibleTop, visibleBottom]`.
 *
 * Returns `0` whenever the target is already comfortably visible.
 */
export function computeMinimalVisibilityScrollDelta(
  params: MinimalVisibilityParams
): number {
  const {
    targetTop,
    targetBottom,
    visibleTop,
    visibleBottom,
    currentScrollTop,
    maxScrollTop,
    topPadding = DEFAULT_TOP_PADDING,
    bottomPadding = DEFAULT_BOTTOM_PADDING,
    deadzonePx = DEFAULT_DEADZONE_PX,
    tallPreference = "start",
  } = params;

  const safeTop = visibleTop + topPadding;
  const safeBottom = visibleBottom - bottomPadding;
  const safeHeight = Math.max(40, safeBottom - safeTop);
  const targetHeight = Math.max(0, targetBottom - targetTop);

  // Already comfortably inside the unobscured safe band -> zero unnecessary scroll
  if (
    targetTop >= safeTop - deadzonePx &&
    targetBottom <= safeBottom + deadzonePx
  ) {
    return 0;
  }

  // Target taller than available safe band: respect reading readability instead of fighting layout
  if (targetHeight > safeHeight) {
    const rawDelta =
      tallPreference === "end"
        ? targetBottom - safeBottom
        : targetTop - safeTop;
    return clampDelta(rawDelta, currentScrollTop, maxScrollTop, deadzonePx);
  }

  // Target fits within the safe band: compute minimal travel
  if (targetBottom > safeBottom) {
    const rawDelta = targetBottom - safeBottom;
    return clampDelta(rawDelta, currentScrollTop, maxScrollTop, deadzonePx);
  }

  if (targetTop < safeTop) {
    const rawDelta = targetTop - safeTop;
    return clampDelta(rawDelta, currentScrollTop, maxScrollTop, deadzonePx);
  }

  return 0;
}

/**
 * Pure geometric solver for paired reveal regions (e.g. Practice Quiz feedback
 * explanation + Next action footer):
 * - If BOTH primary and secondary fit together inside the safe band, brings the
 *   combined region into view with minimal travel (preserving the question above).
 * - If the explanation is taller than the safe band, positions the start of the
 *   primary feedback cleanly at the top reading line so the user reads from its start.
 */
export function computePairVisibilityScrollDelta(
  params: PairVisibilityParams
): number {
  const {
    primaryTop,
    primaryBottom,
    secondaryTop,
    secondaryBottom,
    visibleTop,
    visibleBottom,
    currentScrollTop,
    maxScrollTop,
    topPadding = DEFAULT_TOP_PADDING,
    bottomPadding = DEFAULT_BOTTOM_PADDING,
    deadzonePx = DEFAULT_DEADZONE_PX,
  } = params;

  const safeTop = visibleTop + topPadding;
  const safeBottom = visibleBottom - bottomPadding;
  const safeHeight = Math.max(40, safeBottom - safeTop);

  const unionTop = Math.min(primaryTop, secondaryTop);
  const unionBottom = Math.max(primaryBottom, secondaryBottom);
  const unionHeight = Math.max(0, unionBottom - unionTop);

  // Both regions already visible -> no scroll
  if (
    unionTop >= safeTop - deadzonePx &&
    unionBottom <= safeBottom + deadzonePx
  ) {
    return 0;
  }

  if (unionHeight <= safeHeight) {
    return computeMinimalVisibilityScrollDelta({
      targetTop: unionTop,
      targetBottom: unionBottom,
      visibleTop,
      visibleBottom,
      currentScrollTop,
      maxScrollTop,
      topPadding,
      bottomPadding,
      deadzonePx,
      tallPreference: "start",
    });
  }

  // Explanation + controls exceed viewport height -> bring start of feedback into clean view
  return computeMinimalVisibilityScrollDelta({
    targetTop: primaryTop,
    targetBottom: primaryBottom,
    visibleTop,
    visibleBottom,
    currentScrollTop,
    maxScrollTop,
    topPadding,
    bottomPadding,
    deadzonePx,
    tallPreference: "start",
  });
}

/**
 * Pure geometric solver for newly opened study units (next Flashcard, next/previous
 * Quiz/Exam question, Memorize item/stage):
 * - Preserves an optional context bar (progress / exam timer) above the card whenever
 *   both fit cleanly within the viewport.
 * - Avoids scrolling if the card (and fitting context) is already comfortably positioned.
 * - Smoothly returns upward if the user was scrolled down at the bottom of the prior item.
 */
export function computeReadingStartScrollDelta(
  params: ReadingStartParams
): number {
  const {
    cardTop,
    cardBottom,
    contextTop,
    visibleTop,
    visibleBottom,
    currentScrollTop,
    maxScrollTop,
    topPadding = 12,
    bottomPadding = 18,
    deadzonePx = DEFAULT_DEADZONE_PX,
    fittingCardAnchor = "top",
  } = params;

  const safeTop = visibleTop + topPadding;
  const safeBottom = visibleBottom - bottomPadding;
  const safeHeight = Math.max(40, safeBottom - safeTop);

  // Prefer keeping the context/progress/timer header visible if context + entire card fit
  if (typeof contextTop === "number" && contextTop <= cardTop) {
    const combinedHeight = Math.max(0, cardBottom - contextTop);
    if (combinedHeight <= safeHeight) {
      if (
        contextTop >= safeTop - deadzonePx &&
        cardBottom <= safeBottom + deadzonePx
      ) {
        return 0;
      }
      return clampDelta(
        contextTop - safeTop,
        currentScrollTop,
        maxScrollTop,
        deadzonePx
      );
    }
  }

  // Card is taller or context bar wouldn't fit alongside it -> position cleanly at card start
  const cardFits = cardBottom - cardTop <= safeHeight;

  if (cardFits && fittingCardAnchor === "bottom") {
    // Show the whole card flush with the bottom so its actions are fully visible.
    if (cardBottom >= safeBottom - deadzonePx && cardBottom <= safeBottom + deadzonePx) {
      return 0;
    }
    return clampDelta(
      cardBottom - safeBottom,
      currentScrollTop,
      maxScrollTop,
      deadzonePx
    );
  }
  const topAlreadyAnchored =
    cardTop >= safeTop - 12 && cardTop <= safeTop + 28;
  const bottomAlreadyVisible = cardBottom <= safeBottom + deadzonePx;

  if (topAlreadyAnchored && (!cardFits || bottomAlreadyVisible)) {
    return 0;
  }

  // Even if slightly below safeTop, if the whole card is fully visible and near top, avoid jitter
  if (cardFits && cardTop >= safeTop - deadzonePx && bottomAlreadyVisible && cardTop - safeTop <= 48) {
    return 0;
  }

  return clampDelta(
    cardTop - safeTop,
    currentScrollTop,
    maxScrollTop,
    deadzonePx
  );
}

// ============================================================================
// RUNTIME CONTAINER & VIEWPORT MEASUREMENT
// ============================================================================

function isElementVerticallyScrollable(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  const overflowY = style.overflowY;
  if (
    overflowY !== "auto" &&
    overflowY !== "scroll" &&
    overflowY !== "overlay"
  ) {
    return false;
  }
  return el.scrollHeight > el.clientHeight + 2;
}

/**
 * Resolves the actual vertical scroll container governing `element`:
 * - Inside Focus Mode (`fixed inset-0 overflow-y-auto`) or `AdaptiveSheet`/Dialog bodies,
 *   returns that inner container so background pages are NEVER scrolled unintentionally.
 * - Inside normal AppShell workspace pages, returns `window`.
 */
export function findVerticalScrollContainer(
  element: HTMLElement | null
): ScrollContainer {
  if (typeof window === "undefined") {
    return undefined as unknown as Window;
  }
  let node = element?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    const isScrollCapable =
      overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
    if (isScrollCapable) {
      // Fixed full-screen overlays (Focus Mode) or modals own scrolling even before overflow grows
      if (
        style.position === "fixed" ||
        node.getAttribute("role") === "dialog" ||
        isElementVerticallyScrollable(node)
      ) {
        return node;
      }
    }
    node = node.parentElement;
  }
  return window;
}

function getContainerScrollTop(container: ScrollContainer): number {
  if (container instanceof HTMLElement) {
    return container.scrollTop;
  }
  return window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
}

function getContainerMaxScrollTop(container: ScrollContainer): number {
  if (container instanceof HTMLElement) {
    return Math.max(0, container.scrollHeight - container.clientHeight);
  }
  const docEl = document.documentElement;
  const visibleH = window.visualViewport?.height ?? window.innerHeight;
  return Math.max(0, docEl.scrollHeight - Math.min(window.innerHeight, visibleH));
}

function setContainerScrollTopImmediate(
  container: ScrollContainer,
  scrollTop: number
): void {
  const clamped = Math.max(0, scrollTop);
  if (container instanceof HTMLElement) {
    container.scrollTop = clamped;
    return;
  }
  try {
    window.scrollTo({
      top: clamped,
      left: 0,
      behavior: "instant" as ScrollBehavior,
    });
  } catch {
    window.scrollTo(0, clamped);
  }
}

/**
 * Dynamically measures the unobscured vertical viewport band `[top, bottom]`
 * in client coordinates, factoring in:
 * - `window.visualViewport` (iOS Safari / Android Chrome dynamic bars & virtual keyboard)
 * - Sticky `<header data-folion-app-header="true">`
 * - Visible Floating Navigation Dock (`[data-folion-floating-dock="true"]:not([data-hidden="true"])`)
 * - Active inner scroll containers (Focus Mode, modals, bottom sheets)
 */
export function measureVisibleViewportBounds(
  container: ScrollContainer
): VisibleViewportBounds {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  const vvTop = vv ? vv.offsetTop : 0;
  const vvBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;

  if (container instanceof HTMLElement) {
    const rect = container.getBoundingClientRect();
    const top = Math.max(vvTop, rect.top);
    const bottom = Math.min(vvBottom, rect.bottom);
    return {
      top,
      bottom: Math.max(top + 40, bottom),
      height: Math.max(40, bottom - top),
    };
  }

  let top = vvTop;
  let bottom = vvBottom;

  // Measure live sticky app header
  const header = document.querySelector<HTMLElement>(
    '[data-folion-app-header="true"], header.folio-app-header'
  );
  if (header) {
    const style = window.getComputedStyle(header);
    if (style.display !== "none" && style.visibility !== "hidden") {
      const rect = header.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > top && rect.top <= top + 40) {
        top = Math.max(top, rect.bottom);
      }
    }
  }

  // Measure live Floating Navigation Dock (only when actually visible on screen)
  const dock = document.querySelector<HTMLElement>(
    '[data-folion-floating-dock="true"]'
  );
  if (dock && dock.dataset.hidden !== "true") {
    const style = window.getComputedStyle(dock);
    if (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      parseFloat(style.opacity || "1") > 0.1
    ) {
      const rect = dock.getBoundingClientRect();
      if (rect.height > 0 && rect.top > top + 80 && rect.top < bottom) {
        bottom = Math.min(bottom, rect.top);
      }
    }
  }

  return {
    top,
    bottom: Math.max(top + 40, bottom),
    height: Math.max(40, bottom - top),
  };
}

// ============================================================================
// INTERRUPTIBLE, LIFECYCLE-SYNCHRONIZED ANIMATION CONTROLLER
// ============================================================================

let operationSequence = 0;
let activeCleanup: (() => void) | null = null;

/**
 * Cancels any pending layout wait or active Smart Auto-scroll animation immediately.
 */
export function cancelSmartScroll(): void {
  operationSequence += 1;
  if (activeCleanup) {
    const fn = activeCleanup;
    activeCleanup = null;
    fn();
  }
}

function getElementTransitionDurationMs(el: HTMLElement | null | undefined): number {
  if (!el || typeof window === "undefined") return 0;
  try {
    const raw = window.getComputedStyle(el).transitionDuration || "0s";
    const durations = raw
      .split(",")
      .map((part) => {
        const trimmed = part.trim();
        if (trimmed.endsWith("ms")) return parseFloat(trimmed);
        if (trimmed.endsWith("s")) return parseFloat(trimmed) * 1000;
        return 0;
      })
      .filter((n) => Number.isFinite(n) && n > 0);
    return durations.length > 0 ? Math.max(...durations) : 0;
  } catch {
    return 0;
  }
}

/**
 * Waits for actual DOM layout readiness (double rAF) and optionally coordinates
 * with a live CSS transition (`transitionend`) before firing `onReady`.
 * Returns a cancellation function.
 */
function scheduleAfterLayoutReady(
  opId: number,
  waitForTransitionEl: HTMLElement | null | undefined,
  onReady: () => void
): () => void {
  let raf1: number | null = null;
  let raf2: number | null = null;
  let fallbackTimer: number | null = null;
  let transitionTarget: HTMLElement | null = null;
  let transitionHandler: ((e: TransitionEvent) => void) | null = null;
  let settled = false;

  const cleanup = () => {
    if (raf1 !== null) window.cancelAnimationFrame(raf1);
    if (raf2 !== null) window.cancelAnimationFrame(raf2);
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    if (transitionTarget && transitionHandler) {
      transitionTarget.removeEventListener("transitionend", transitionHandler);
    }
    raf1 = null;
    raf2 = null;
    fallbackTimer = null;
    transitionTarget = null;
    transitionHandler = null;
  };

  const finish = () => {
    if (settled || opId !== operationSequence) return;
    settled = true;
    cleanup();
    onReady();
  };

  raf1 = window.requestAnimationFrame(() => {
    raf1 = null;
    if (opId !== operationSequence) return;
    raf2 = window.requestAnimationFrame(() => {
      raf2 = null;
      if (opId !== operationSequence) return;

      const transitionMs =
        !prefersReducedMotion() && waitForTransitionEl
          ? getElementTransitionDurationMs(waitForTransitionEl)
          : 0;

      if (waitForTransitionEl && transitionMs > 40) {
        // Coordinate gently: start scrolling right as the reveal finishes (capped smoothly)
        const waitCapMs = Math.min(260, Math.round(transitionMs * 0.65));
        transitionTarget = waitForTransitionEl;
        transitionHandler = (ev: TransitionEvent) => {
          if (ev.target === waitForTransitionEl) {
            finish();
          }
        };
        waitForTransitionEl.addEventListener("transitionend", transitionHandler);
        fallbackTimer = window.setTimeout(finish, waitCapMs);
      } else {
        finish();
      }
    });
  });

  return cleanup;
}

function animateContainerScroll(
  opId: number,
  container: ScrollContainer,
  resolveTargetScrollTop: () => number,
  trackLiveBounds: boolean,
  computeDuration = computeStudyScrollDuration,
  onArrive?: () => void
): void {
  if (opId !== operationSequence) return;

  cancelActiveSmoothScroll(false);

  const startScrollTop = getContainerScrollTop(container);
  const initialTarget = resolveTargetScrollTop();
  const initialDelta = initialTarget - startScrollTop;

  if (Math.abs(initialDelta) < 2) {
    activeCleanup = null;
    onArrive?.();
    return;
  }

  const reduced = prefersReducedMotion();
  const duration = computeDuration(initialDelta, reduced);

  if (duration === 0) {
    setContainerScrollTopImmediate(container, initialTarget);
    activeCleanup = null;
    onArrive?.();
    return;
  }

  let rafId: number | null = null;
  let startTime: number | null = null;

  const styleTarget =
    container instanceof HTMLElement ? container : document.documentElement;
  const previousInlineBehavior = styleTarget.style.scrollBehavior;
  styleTarget.style.scrollBehavior = "auto";

  const interruptTarget: EventTarget =
    container instanceof HTMLElement ? container : window;

  const handleManualInterrupt = () => {
    cancelSmartScroll();
  };

  const handleKeyInterrupt = (event: KeyboardEvent) => {
    if (INTERRUPT_KEYS.has(event.key)) {
      cancelSmartScroll();
    }
  };

  const handleScrollbarPointerDown = (event: PointerEvent) => {
    // Only cancel on direct scrollbar drag (never cancel on normal button clicks)
    if (
      !(container instanceof HTMLElement) &&
      event.clientX >= document.documentElement.clientWidth
    ) {
      cancelSmartScroll();
    }
  };

  interruptTarget.addEventListener("wheel", handleManualInterrupt, {
    passive: true,
  });
  interruptTarget.addEventListener("touchstart", handleManualInterrupt, {
    passive: true,
  });
  interruptTarget.addEventListener("touchmove", handleManualInterrupt, {
    passive: true,
  });
  window.addEventListener("keydown", handleKeyInterrupt, { passive: true });
  window.addEventListener("pointerdown", handleScrollbarPointerDown, {
    passive: true,
  });

  const cleanup = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    styleTarget.style.scrollBehavior = previousInlineBehavior;
    interruptTarget.removeEventListener("wheel", handleManualInterrupt);
    interruptTarget.removeEventListener("touchstart", handleManualInterrupt);
    interruptTarget.removeEventListener("touchmove", handleManualInterrupt);
    window.removeEventListener("keydown", handleKeyInterrupt);
    window.removeEventListener("pointerdown", handleScrollbarPointerDown);
  };

  activeCleanup = cleanup;

  const step = (now: number) => {
    if (opId !== operationSequence) {
      cleanup();
      return;
    }
    if (startTime === null) {
      startTime = now;
    }
    const elapsed = Math.max(0, now - startTime);
    const progress = Math.min(1, elapsed / duration);
    const eased = easeStudyScroll(progress);

    const destination = trackLiveBounds
      ? resolveTargetScrollTop()
      : initialTarget;
    const nextY = startScrollTop + (destination - startScrollTop) * eased;

    setContainerScrollTopImmediate(container, nextY);

    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      setContainerScrollTopImmediate(container, destination);
      activeCleanup = null;
      cleanup();
      onArrive?.();
    }
  };

  rafId = window.requestAnimationFrame(step);
}

// ============================================================================
// HIGH-LEVEL CONTEXT-AWARE SCROLL ACTIONS
// ============================================================================

/**
 * Smoothly scrolls the owning scroll container just enough to make `targetEl`
 * completely visible within the unobscured viewport (avoiding sticky headers,
 * floating navigation dock, safe areas, and soft keyboards).
 * Does nothing if `targetEl` is already visible.
 */
export function scrollElementIntoViewSmart(
  targetEl: HTMLElement | null | undefined,
  options: SmartScrollOptions = {}
): void {
  if (typeof window === "undefined" || !targetEl || !targetEl.isConnected) {
    return;
  }

  cancelSmartScroll();
  const opId = operationSequence;
  const container = findVerticalScrollContainer(targetEl);

  const cancelWait = scheduleAfterLayoutReady(
    opId,
    options.waitForTransitionEl,
    () => {
      if (opId !== operationSequence || !targetEl.isConnected) return;

      const resolveDestination = (): number => {
        const currentScrollTop = getContainerScrollTop(container);
        const maxScrollTop = getContainerMaxScrollTop(container);
        const bounds = measureVisibleViewportBounds(container);
        const rect = targetEl.getBoundingClientRect();
        const delta = computeMinimalVisibilityScrollDelta({
          targetTop: rect.top,
          targetBottom: rect.bottom,
          visibleTop: bounds.top,
          visibleBottom: bounds.bottom,
          currentScrollTop,
          maxScrollTop,
          topPadding: options.topPadding,
          bottomPadding: options.bottomPadding,
          deadzonePx: options.deadzonePx,
          tallPreference: options.tallPreference,
        });
        return currentScrollTop + delta;
      };

      animateContainerScroll(
        opId,
        container,
        resolveDestination,
        options.trackLiveBounds !== false
      );
    }
  );

  activeCleanup = cancelWait;
}

/**
 * Smoothly brings a paired feedback/explanation element (`primaryEl`) AND its
 * action bar (`secondaryEl`, e.g. Next button) into view together when they fit,
 * or aligns the start of `primaryEl` cleanly when the explanation is very long.
 */
export function scrollPairIntoViewSmart(
  primaryEl: HTMLElement | null | undefined,
  secondaryEl: HTMLElement | null | undefined,
  options: SmartScrollOptions = {}
): void {
  if (typeof window === "undefined") return;
  if (!primaryEl || !primaryEl.isConnected) {
    if (secondaryEl && secondaryEl.isConnected) {
      scrollElementIntoViewSmart(secondaryEl, options);
    }
    return;
  }
  if (!secondaryEl || !secondaryEl.isConnected) {
    scrollElementIntoViewSmart(primaryEl, options);
    return;
  }

  cancelSmartScroll();
  const opId = operationSequence;
  const container = findVerticalScrollContainer(primaryEl);

  const cancelWait = scheduleAfterLayoutReady(
    opId,
    options.waitForTransitionEl,
    () => {
      if (opId !== operationSequence || !primaryEl.isConnected) return;

      const resolveDestination = (): number => {
        const currentScrollTop = getContainerScrollTop(container);
        const maxScrollTop = getContainerMaxScrollTop(container);
        const bounds = measureVisibleViewportBounds(container);
        const pRect = primaryEl.getBoundingClientRect();
        const sRect = secondaryEl.isConnected
          ? secondaryEl.getBoundingClientRect()
          : pRect;

        const delta = computePairVisibilityScrollDelta({
          primaryTop: pRect.top,
          primaryBottom: pRect.bottom,
          secondaryTop: sRect.top,
          secondaryBottom: sRect.bottom,
          visibleTop: bounds.top,
          visibleBottom: bounds.bottom,
          currentScrollTop,
          maxScrollTop,
          topPadding: options.topPadding,
          bottomPadding: options.bottomPadding,
          deadzonePx: options.deadzonePx,
        });
        return currentScrollTop + delta;
      };

      animateContainerScroll(
        opId,
        container,
        resolveDestination,
        options.trackLiveBounds !== false
      );
    }
  );

  activeCleanup = cancelWait;
}

/**
 * Smoothly positions a newly opened study unit (`cardEl`) at its natural top
 * reading start, preserving an optional header/timer bar (`contextEl`) above
 * it whenever both fit cleanly in the viewport.
 */
export function scrollToReadingStartSmart(
  cardEl: HTMLElement | null | undefined,
  contextEl?: HTMLElement | null | undefined,
  options: SmartScrollOptions = {}
): void {
  if (typeof window === "undefined" || !cardEl || !cardEl.isConnected) {
    return;
  }

  cancelSmartScroll();
  const opId = operationSequence;
  const container = findVerticalScrollContainer(cardEl);

  const cancelWait = scheduleAfterLayoutReady(
    opId,
    options.waitForTransitionEl,
    () => {
      if (opId !== operationSequence || !cardEl.isConnected) return;

      const resolveDestination = (): number => {
        const currentScrollTop = getContainerScrollTop(container);
        const maxScrollTop = getContainerMaxScrollTop(container);
        const bounds = measureVisibleViewportBounds(container);
        const cardRect = cardEl.getBoundingClientRect();
        const settledHeight = options.resolveCardHeight?.();
        const cardBottom =
          typeof settledHeight === "number" && settledHeight > 0
            ? cardRect.top + settledHeight
            : cardRect.bottom;
        const ctxTop =
          contextEl && contextEl.isConnected
            ? contextEl.getBoundingClientRect().top
            : undefined;

        const delta = computeReadingStartScrollDelta({
          cardTop: cardRect.top,
          cardBottom,
          contextTop: ctxTop,
          visibleTop: bounds.top,
          visibleBottom: bounds.bottom,
          currentScrollTop,
          maxScrollTop,
          topPadding: options.topPadding ?? 12,
          bottomPadding: options.bottomPadding ?? 18,
          deadzonePx: options.deadzonePx,
          fittingCardAnchor: options.fittingCardAnchor,
        });
        return currentScrollTop + delta;
      };

      animateContainerScroll(
        opId,
        container,
        resolveDestination,
        options.trackLiveBounds !== false
      );
    }
  );

  activeCleanup = cancelWait;
}

let clearArrivalMark: (() => void) | null = null;

/** Lights a heading up for a moment so the reader sees where they landed. */
function markArrival(headingEl: HTMLElement): void {
  clearArrivalMark?.();
  headingEl.dataset.sectionArrived = "true";
  const clear = () => {
    headingEl.removeEventListener("animationend", clear);
    delete headingEl.dataset.sectionArrived;
    if (clearArrivalMark === clear) clearArrivalMark = null;
  };
  clearArrivalMark = clear;
  headingEl.addEventListener("animationend", clear);
}

/**
 * Glides to a section the reader picked (e.g. in a table of contents), placing
 * its heading in the middle of the visible area, or as close as the ends of the
 * page allow. A heading taller than that area starts below the sticky header.
 * Runs whatever the auto-scroll preference says, since the reader asked for it.
 */
export function scrollToSectionSmart(
  headingEl: HTMLElement | null | undefined,
  topPadding = 20
): void {
  if (typeof window === "undefined" || !headingEl?.isConnected) return;

  cancelSmartScroll();
  const opId = operationSequence;
  const container = findVerticalScrollContainer(headingEl);

  activeCleanup = scheduleAfterLayoutReady(opId, null, () => {
    if (!headingEl.isConnected) return;
    const scrollMargin =
      parseFloat(window.getComputedStyle(headingEl).scrollMarginTop) || 0;
    animateContainerScroll(
      opId,
      container,
      () => {
        if (!headingEl.isConnected) return getContainerScrollTop(container);
        const bounds = measureVisibleViewportBounds(container);
        const rect = headingEl.getBoundingClientRect();
        const restingTop = Math.max(
          scrollMargin,
          bounds.top + topPadding,
          bounds.top + (bounds.height - rect.height) / 2
        );
        const target =
          getContainerScrollTop(container) + rect.top - restingTop;
        return Math.max(
          0,
          Math.min(getContainerMaxScrollTop(container), Math.round(target))
        );
      },
      true,
      computeJumpScrollDuration,
      () => markArrival(headingEl)
    );
  });
}

/**
 * Gently ensures a focused input/textarea remains clearly visible above a
 * virtual keyboard or below a sticky header without unnecessary jumping or
 * mid-flight destination oscillation.
 */
export function ensureFocusedInputVisibleSmart(
  inputEl: HTMLElement | null | undefined
): void {
  if (!inputEl || !inputEl.isConnected) return;
  scrollElementIntoViewSmart(inputEl, {
    topPadding: 16,
    bottomPadding: 24,
    deadzonePx: 14,
    tallPreference: "start",
    trackLiveBounds: false,
  });
}
