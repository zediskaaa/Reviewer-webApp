import { describe, expect, it, vi } from "vitest";
import {
  MOTION_DURATIONS,
  MOTION_EASINGS,
  classifyFlashcardRatingFeedback,
  computeThemeRevealRadius,
  extractElementOrigin,
  prefersReducedMotion,
  resolveDirectionalStep,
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
  it("computes the exact radius needed to reach the farthest viewport corner", () => {
    // Top-right button on a 390x844 mobile viewport -> farthest corner is bottom-left (0, 844)
    const mobileRadius = computeThemeRevealRadius(360, 32, 390, 844);
    expect(mobileRadius).toBe(Math.ceil(Math.hypot(360, 844 - 32)));

    // Exact center of a 1000x1000 viewport -> distance to any corner is hypot(500, 500)
    const centerRadius = computeThemeRevealRadius(500, 500, 1000, 1000);
    expect(centerRadius).toBe(Math.ceil(Math.hypot(500, 500)));

    // Clamps out-of-bounds coordinates cleanly without NaN or negative values
    const clamped = computeThemeRevealRadius(-50, 9999, 1440, 900);
    expect(clamped).toBe(Math.ceil(Math.hypot(1440, 900)));
  });

  it("extracts pointer coordinates when clicked and falls back to button center on keyboard activation", () => {
    const fakeEl = {
      getBoundingClientRect: () => ({
        left: 340,
        top: 12,
        width: 40,
        height: 40,
      }),
    } as unknown as HTMLElement;

    expect(
      extractElementOrigin(fakeEl, { clientX: 355, clientY: 28 })
    ).toEqual({ x: 355, y: 28 });

    // Keyboard Enter/Space fires click with clientX=0, clientY=0 -> use element center
    expect(
      extractElementOrigin(fakeEl, { clientX: 0, clientY: 0 })
    ).toEqual({ x: 360, y: 32 });

    expect(extractElementOrigin(null, { clientX: 0, clientY: 0 })).toBeUndefined();
  });

  it("safely returns false for prefersReducedMotion in SSR/Node environments", () => {
    expect(prefersReducedMotion()).toBe(false);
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
