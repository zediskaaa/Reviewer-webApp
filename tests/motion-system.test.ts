import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  MOTION_DURATIONS,
  MOTION_EASINGS,
  classifyFlashcardRatingFeedback,
  computeThemeRevealRadius,
  extractElementOrigin,
  prefersReducedMotion,
  resolveDirectionalStep,
  resolveThemeSnapshotViewport,
} from "@/lib/ui/motion";

describe("centralized folionz motion scale & timing bounds", () => {
  it("enforces refined duration ranges for every interaction category", () => {
    expect(MOTION_DURATIONS.tapMs).toBeGreaterThanOrEqual(100);
    expect(MOTION_DURATIONS.tapMs).toBeLessThanOrEqual(150);

    expect(MOTION_DURATIONS.menuMs).toBeGreaterThanOrEqual(180);
    expect(MOTION_DURATIONS.menuMs).toBeLessThanOrEqual(250);

    expect(MOTION_DURATIONS.feedbackMs).toBeGreaterThanOrEqual(250);
    expect(MOTION_DURATIONS.feedbackMs).toBeLessThanOrEqual(350);

    expect(MOTION_DURATIONS.navigationMs).toBeGreaterThanOrEqual(250);
    expect(MOTION_DURATIONS.navigationMs).toBeLessThanOrEqual(400);

    expect(MOTION_DURATIONS.flipMs).toBeGreaterThanOrEqual(350);
    expect(MOTION_DURATIONS.flipMs).toBeLessThanOrEqual(500);

    expect(MOTION_DURATIONS.themeMs).toBeGreaterThanOrEqual(350);
    expect(MOTION_DURATIONS.themeMs).toBeLessThanOrEqual(500);

    expect(MOTION_EASINGS.standard).toContain("cubic-bezier");
    expect(MOTION_EASINGS.flip).toContain("cubic-bezier");
  });
});

describe("circular theme reveal geometry & pointer/keyboard origin extraction", () => {
  it("computes a reveal radius that cleanly overshoots the farthest viewport corner", () => {
    // Top-right button on a 390x844 mobile viewport -> farthest corner is lower-left (0, 844)
    const mobileExact = Math.hypot(360, 844 - 32);
    const mobileRadius = computeThemeRevealRadius(360, 32, 390, 844);
    expect(mobileRadius).toBeGreaterThan(Math.ceil(mobileExact));
    expect(mobileRadius).toBe(Math.ceil(mobileExact * 1.06) + 24);

    // Registration page toggle near top-right on 1440x900 desktop -> clears lower-left corner cleanly
    const desktopExact = Math.hypot(910, 900 - 170);
    const desktopRadius = computeThemeRevealRadius(910, 170, 1440, 900);
    expect(desktopRadius).toBeGreaterThan(Math.ceil(desktopExact));

    // Exact center of a 1000x1000 viewport -> overshoots all 4 corners evenly
    const centerExact = Math.hypot(500, 500);
    const centerRadius = computeThemeRevealRadius(500, 500, 1000, 1000);
    expect(centerRadius).toBeGreaterThan(Math.ceil(centerExact));

    // Clamps out-of-bounds coordinates cleanly without NaN or negative values
    const clampedExact = Math.hypot(1440, 900);
    const clamped = computeThemeRevealRadius(-50, 9999, 1440, 900);
    expect(clamped).toBe(Math.ceil(clampedExact * 1.06) + 24);
  });

  it("accounts for mobile dynamic browser toolbars without inflating desktop windows", () => {
    // Mobile phone with collapsible URL bar: innerHeight=710, full screen/lvh=844
    const mobile = resolveThemeSnapshotViewport({
      innerWidth: 390,
      innerHeight: 710,
      clientWidth: 390,
      clientHeight: 710,
      screenHeight: 844,
      isCoarsePointer: true,
    });
    expect(mobile).toEqual({ width: 390, height: 844 });

    // Desktop half-screen window on 1920x1080 monitor must NOT inflate to 1080
    const desktop = resolveThemeSnapshotViewport({
      innerWidth: 960,
      innerHeight: 720,
      clientWidth: 945,
      clientHeight: 720,
      screenHeight: 1080,
      isCoarsePointer: false,
    });
    expect(desktop).toEqual({ width: 960, height: 720 });
  });

  it("anchors concentrically to the toggle button center and falls back to pointer coordinates", () => {
    const fakeEl = {
      getBoundingClientRect: () => ({
        left: 340,
        top: 12,
        width: 40,
        height: 40,
      }),
    } as unknown as HTMLElement;

    // Even when clicked near the button edge, anchors cleanly to optical button center (360, 32)
    expect(
      extractElementOrigin(fakeEl, { clientX: 344, clientY: 16 })
    ).toEqual({ x: 360, y: 32 });

    // Keyboard Enter/Space fires click with clientX=0, clientY=0 -> exact button center
    expect(
      extractElementOrigin(fakeEl, { clientX: 0, clientY: 0 })
    ).toEqual({ x: 360, y: 32 });

    // Without element bounds, uses valid pointer coordinates
    expect(
      extractElementOrigin(null, { clientX: 250.4, clientY: 88.6 })
    ).toEqual({ x: 250, y: 89 });

    expect(extractElementOrigin(null, { clientX: 0, clientY: 0 })).toBeUndefined();
  });

  it("uses a balanced non-stalling theme reveal curve", () => {
    expect(MOTION_EASINGS.theme).toBe("cubic-bezier(0.4, 0, 0.2, 1)");
  });

  it("safely returns false for prefersReducedMotion in SSR/Node environments", () => {
    expect(prefersReducedMotion()).toBe(false);
  });

  it("uses lightweight gradual color crossfade without heavy View Transition clip-path snapshots or box-shadow repaints", () => {
    const root = path.resolve(__dirname, "..");
    const providerSrc = fs.readFileSync(
      path.join(root, "components/providers/theme-provider.tsx"),
      "utf8"
    );
    const cssSrc = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");

    expect(providerSrc).not.toContain("startViewTransition");
    expect(providerSrc).not.toContain("clipPath");
    expect(providerSrc).toContain("folio-theme-transitioning");
    expect(cssSrc).toContain(
      "transition-property: background-color, color, border-color, fill, stroke !important;"
    );
    expect(cssSrc).not.toContain("folio-theme-vt-active");
  });
});

describe("flashcard & quiz directional navigation and rating feedback helpers", () => {
  it("resolves forward, backward, and neutral index navigation directions", () => {
    expect(resolveDirectionalStep(0, 1)).toBe("forward");
    expect(resolveDirectionalStep(3, 8)).toBe("forward");
    expect(resolveDirectionalStep(5, 4)).toBe("backward");
    expect(resolveDirectionalStep(2, 0)).toBe("backward");
    expect(resolveDirectionalStep(2, 2)).toBe("neutral");
  });

  it("maps SM-2 flashcard ratings to controlled visual feedback classes", () => {
    expect(classifyFlashcardRatingFeedback("again")).toBe("incorrect");
    expect(classifyFlashcardRatingFeedback("hard")).toBe("hard");
    expect(classifyFlashcardRatingFeedback("good")).toBe("correct");
    expect(classifyFlashcardRatingFeedback("easy")).toBe("correct");
  });

  it("performs zero network requests across all motion calculations", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      computeThemeRevealRadius(1200, 36, 1440, 900);
      resolveDirectionalStep(1, 2);
      classifyFlashcardRatingFeedback("again");
      classifyFlashcardRatingFeedback("good");
      prefersReducedMotion();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
