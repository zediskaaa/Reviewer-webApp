import { describe, expect, it, vi } from "vitest";
import {
  HERO_LOGO_BOUNDS,
  HERO_LOGO_SPRING,
  RESTING_HERO_POSE,
  computeHeroLogoTargetPose,
  createInitialHeroSpringState,
  normalizePointerInRect,
  stepHeroSpringState,
  stepSpringChannel,
} from "@/lib/ui/hero-logo-motion";

describe("folionz hero logo pointer normalization & perspective bounds", () => {
  it("normalizes pointer coordinates cleanly within [-1, 1] and handles degenerate rects safely", () => {
    const rect = { left: 100, top: 200, width: 400, height: 400 };

    expect(normalizePointerInRect(300, 400, rect)).toEqual({ nx: 0, ny: 0 });

    const topLeft = normalizePointerInRect(0, 0, rect);
    expect(topLeft.nx).toBe(-1);
    expect(topLeft.ny).toBe(-1);

    const bottomRight = normalizePointerInRect(900, 900, rect);
    expect(bottomRight.nx).toBe(1);
    expect(bottomRight.ny).toBe(1);

    expect(
      normalizePointerInRect(200, 200, { left: 0, top: 0, width: 0, height: 0 })
    ).toEqual({ nx: 0, ny: 0 });
  });

  it("keeps interactive tilt, translation, and specular lighting strictly restrained and natural", () => {
    const activePose = computeHeroLogoTargetPose(
      { nx: 1, ny: -1, active: true },
      0,
      { enableAmbient: false }
    );

    expect(Math.abs(activePose.rotateY)).toBeLessThanOrEqual(
      HERO_LOGO_BOUNDS.maxTiltYDeg
    );
    expect(Math.abs(activePose.rotateX)).toBeLessThanOrEqual(
      HERO_LOGO_BOUNDS.maxTiltXDeg
    );
    expect(Math.abs(activePose.translateX)).toBeLessThanOrEqual(
      HERO_LOGO_BOUNDS.maxShiftPx
    );
    expect(activePose.translateZ).toBe(HERO_LOGO_BOUNDS.hoverLiftPx);
    expect(activePose.lightX).toBeGreaterThanOrEqual(16);
    expect(activePose.lightX).toBeLessThanOrEqual(84);
    expect(activePose.lightY).toBeGreaterThanOrEqual(16);
    expect(activePose.lightY).toBeLessThanOrEqual(84);
  });

  it("produces a seamless continuous ambient breathing loop with zero discontinuity", () => {
    const t0 = computeHeroLogoTargetPose(
      { nx: 0, ny: 0, active: false },
      0,
      { enableAmbient: true }
    );
    const tFullPeriod = computeHeroLogoTargetPose(
      { nx: 0, ny: 0, active: false },
      HERO_LOGO_BOUNDS.ambientPeriodSec,
      { enableAmbient: true }
    );

    // Continuous trigonometric vertical float wraps seamlessly at the full period
    expect(Math.abs(t0.translateY - tFullPeriod.translateY)).toBeLessThan(1e-6);
    expect(Math.abs(t0.translateY)).toBeLessThanOrEqual(
      HERO_LOGO_BOUNDS.ambientFloatPx
    );
    expect(t0.translateZ).toBe(0);
  });
});

describe("critically damped spring interpolation for fluid cursor response & resting return", () => {
  it("converges smoothly toward an interactive target and settles back to rest without instability", () => {
    const spring = createInitialHeroSpringState(RESTING_HERO_POSE);
    const hoverTarget = computeHeroLogoTargetPose(
      { nx: 0.75, ny: -0.5, active: true },
      0,
      { enableAmbient: false }
    );

    // Simulate 1.2s at 60fps approaching hover target
    let pose = RESTING_HERO_POSE;
    for (let i = 0; i < 72; i += 1) {
      pose = stepHeroSpringState(spring, hoverTarget, 1 / 60, HERO_LOGO_SPRING);
    }

    expect(Math.abs(pose.rotateY - hoverTarget.rotateY)).toBeLessThan(0.08);
    expect(Math.abs(pose.rotateX - hoverTarget.rotateX)).toBeLessThan(0.08);
    expect(Math.abs(pose.translateZ - hoverTarget.translateZ)).toBeLessThan(0.08);

    // Cursor leaves -> fluid return to calm resting pose
    for (let i = 0; i < 90; i += 1) {
      pose = stepHeroSpringState(
        spring,
        RESTING_HERO_POSE,
        1 / 60,
        HERO_LOGO_SPRING
      );
    }

    expect(Math.abs(pose.rotateY)).toBeLessThan(0.05);
    expect(Math.abs(pose.rotateX)).toBeLessThan(0.05);
    expect(Math.abs(pose.translateZ)).toBeLessThan(0.05);
  });

  it("clamps oversized frame deltas (e.g. backgrounded tabs) and performs zero network requests", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const stepped = stepSpringChannel(
        { value: 0, velocity: 0 },
        8,
        10, // huge 10s tab-switch delta
        HERO_LOGO_SPRING
      );
      expect(Number.isFinite(stepped.value)).toBe(true);
      expect(Math.abs(stepped.value)).toBeLessThan(8);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
