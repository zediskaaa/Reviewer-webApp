/**
 * Pure spring-physics, perspective tilt, ambient breathing, and studio lighting
 * calculations for the folionz editorial hero logo centerpiece.
 *
 * 100% client-side, zero external dependencies, zero network requests, SSR-safe.
 */

export interface HeroPointerVector {
  /** Normalized horizontal pointer position in [-1, 1] (-1 left, +1 right) */
  nx: number;
  /** Normalized vertical pointer position in [-1, 1] (-1 top, +1 bottom) */
  ny: number;
  /** Whether the pointer is currently actively hovering/interacting */
  active: boolean;
}

export interface HeroLogoPose {
  /** Tilt around X axis in degrees (positive tilts top away) */
  rotateX: number;
  /** Tilt around Y axis in degrees (positive tilts right forward) */
  rotateY: number;
  /** Horizontal micro parallax translation in px */
  translateX: number;
  /** Vertical float + micro parallax translation in px */
  translateY: number;
  /** Subtle depth elevation in px on hover */
  translateZ: number;
  /** Horizontal specular light coordinate in percentage [16..84] */
  lightX: number;
  /** Vertical specular light coordinate in percentage [16..84] */
  lightY: number;
  /** Specular sheen visibility intensity [0..1] */
  sheenIntensity: number;
  /** Directional specular rim angle in degrees */
  rimAngle: number;
}

export interface SpringChannelState {
  value: number;
  velocity: number;
}

export interface HeroSpringState {
  rotateX: SpringChannelState;
  rotateY: SpringChannelState;
  translateX: SpringChannelState;
  translateY: SpringChannelState;
  translateZ: SpringChannelState;
  lightX: SpringChannelState;
  lightY: SpringChannelState;
  sheenIntensity: SpringChannelState;
  rimAngle: SpringChannelState;
}

export interface SpringConfig {
  stiffness: number;
  damping: number;
}

/**
 * Critically-damped hardware-like spring constants: feels weighty, calm,
 * and luxurious with zero rubbery overshoot or jitter.
 */
export const HERO_LOGO_SPRING: SpringConfig = {
  stiffness: 112,
  damping: 20,
};

export const HERO_LOGO_BOUNDS = {
  maxTiltXDeg: 7.5,
  maxTiltYDeg: 8.5,
  maxShiftPx: 5.5,
  hoverLiftPx: 8,
  ambientFloatPx: 3.6,
  ambientTiltXDeg: 0.75,
  ambientTiltYDeg: 0.95,
  /** Full ambient loop period in seconds (seamless trigonometric phase) */
  ambientPeriodSec: 7.6,
} as const;

export const RESTING_HERO_POSE: HeroLogoPose = {
  rotateX: 0,
  rotateY: 0,
  translateX: 0,
  translateY: 0,
  translateZ: 0,
  lightX: 34,
  lightY: 26,
  sheenIntensity: 0.34,
  rimAngle: 135,
};

export function createInitialHeroSpringState(
  initial: HeroLogoPose = RESTING_HERO_POSE
): HeroSpringState {
  return {
    rotateX: { value: initial.rotateX, velocity: 0 },
    rotateY: { value: initial.rotateY, velocity: 0 },
    translateX: { value: initial.translateX, velocity: 0 },
    translateY: { value: initial.translateY, velocity: 0 },
    translateZ: { value: initial.translateZ, velocity: 0 },
    lightX: { value: initial.lightX, velocity: 0 },
    lightY: { value: initial.lightY, velocity: 0 },
    sheenIntensity: { value: initial.sheenIntensity, velocity: 0 },
    rimAngle: { value: initial.rimAngle, velocity: 0 },
  };
}

/**
 * Normalizes viewport pointer coordinates relative to an element's bounding rect
 * into a smoothly clamped [-1, 1] vector with subtle soft-knee compression near
 * the outer edge so cursor entry and exit feel organic.
 */
export function normalizePointerInRect(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): { nx: number; ny: number } {
  if (rect.width <= 0 || rect.height <= 0) {
    return { nx: 0, ny: 0 };
  }
  const rawX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const rawY = ((clientY - rect.top) / rect.height) * 2 - 1;
  const clampedX = Math.max(-1, Math.min(1, rawX));
  const clampedY = Math.max(-1, Math.min(1, rawY));

  // Gentle soft-knee shaping keeps near-center motion crisp while smoothing edges
  const shape = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.92);
  return {
    nx: shape(clampedX),
    ny: shape(clampedY),
  };
}

/**
 * Computes the desired target 3D pose combining seamless trigonometric ambient
 * breathing and subtle pointer-responsive perspective + directional studio lighting.
 */
export function computeHeroLogoTargetPose(
  pointer: HeroPointerVector,
  elapsedSec: number,
  options?: { enableAmbient?: boolean }
): HeroLogoPose {
  const enableAmbient = options?.enableAmbient ?? true;
  const omega = (Math.PI * 2) / HERO_LOGO_BOUNDS.ambientPeriodSec;
  const phase = enableAmbient ? elapsedSec * omega : 0;

  const ambientFloatY = enableAmbient
    ? Math.sin(phase) * HERO_LOGO_BOUNDS.ambientFloatPx
    : 0;
  const ambientTiltX = enableAmbient
    ? Math.cos(phase * 0.75) * HERO_LOGO_BOUNDS.ambientTiltXDeg
    : 0;
  const ambientTiltY = enableAmbient
    ? Math.sin(phase * 0.5) * HERO_LOGO_BOUNDS.ambientTiltYDeg
    : 0;
  const ambientLightDriftX = enableAmbient ? Math.sin(phase * 0.65) * 6.5 : 0;
  const ambientLightDriftY = enableAmbient ? Math.cos(phase * 0.5) * 4.5 : 0;

  if (!pointer.active) {
    return {
      rotateX: ambientTiltX,
      rotateY: ambientTiltY,
      translateX: 0,
      translateY: ambientFloatY,
      translateZ: 0,
      lightX: RESTING_HERO_POSE.lightX + ambientLightDriftX,
      lightY: RESTING_HERO_POSE.lightY + ambientLightDriftY,
      sheenIntensity: RESTING_HERO_POSE.sheenIntensity,
      rimAngle: RESTING_HERO_POSE.rimAngle + ambientLightDriftX * 1.4,
    };
  }

  const nx = Math.max(-1, Math.min(1, pointer.nx));
  const ny = Math.max(-1, Math.min(1, pointer.ny));

  // Natural physical tilt: moving cursor right tilts right edge gently toward/back with balanced depth
  const rotateY = nx * HERO_LOGO_BOUNDS.maxTiltYDeg + ambientTiltY * 0.35;
  const rotateX = -ny * HERO_LOGO_BOUNDS.maxTiltXDeg + ambientTiltX * 0.35;
  const translateX = nx * HERO_LOGO_BOUNDS.maxShiftPx;
  const translateY = ny * HERO_LOGO_BOUNDS.maxShiftPx + ambientFloatY * 0.55;
  const translateZ = HERO_LOGO_BOUNDS.hoverLiftPx;

  // Directional key-light glides naturally across the surface opposite-balanced with cursor
  const lightX = Math.max(16, Math.min(84, 50 + nx * 32));
  const lightY = Math.max(16, Math.min(84, 50 + ny * 32));
  const distanceFromCenter = Math.min(1, Math.hypot(nx, ny));
  const sheenIntensity = 0.42 + distanceFromCenter * 0.34;
  const rimAngle =
    Math.atan2(ny + 0.35, nx + 0.35) * (180 / Math.PI) + 135;

  return {
    rotateX,
    rotateY,
    translateX,
    translateY,
    translateZ,
    lightX,
    lightY,
    sheenIntensity,
    rimAngle,
  };
}

/**
 * Advances a single spring channel by `dtSec` (clamped <= 50ms for tab-switch safety).
 */
export function stepSpringChannel(
  channel: SpringChannelState,
  target: number,
  dtSec: number,
  config: SpringConfig = HERO_LOGO_SPRING
): SpringChannelState {
  const dt = Math.max(0.001, Math.min(0.05, dtSec));
  const displacement = channel.value - target;
  const springForce = -config.stiffness * displacement;
  const dampingForce = -config.damping * channel.velocity;
  const acceleration = springForce + dampingForce;
  const nextVelocity = channel.velocity + acceleration * dt;
  const nextValue = channel.value + nextVelocity * dt;
  return { value: nextValue, velocity: nextVelocity };
}

/**
 * Steps all 9 channels of the hero logo spring state toward `target` and
 * returns the updated pose snapshot for GPU transform application.
 */
export function stepHeroSpringState(
  state: HeroSpringState,
  target: HeroLogoPose,
  dtSec: number,
  config: SpringConfig = HERO_LOGO_SPRING
): HeroLogoPose {
  state.rotateX = stepSpringChannel(state.rotateX, target.rotateX, dtSec, config);
  state.rotateY = stepSpringChannel(state.rotateY, target.rotateY, dtSec, config);
  state.translateX = stepSpringChannel(state.translateX, target.translateX, dtSec, config);
  state.translateY = stepSpringChannel(state.translateY, target.translateY, dtSec, config);
  state.translateZ = stepSpringChannel(state.translateZ, target.translateZ, dtSec, config);
  state.lightX = stepSpringChannel(state.lightX, target.lightX, dtSec, config);
  state.lightY = stepSpringChannel(state.lightY, target.lightY, dtSec, config);
  state.sheenIntensity = stepSpringChannel(
    state.sheenIntensity,
    target.sheenIntensity,
    dtSec,
    config
  );
  state.rimAngle = stepSpringChannel(state.rimAngle, target.rimAngle, dtSec, config);

  return {
    rotateX: state.rotateX.value,
    rotateY: state.rotateY.value,
    translateX: state.translateX.value,
    translateY: state.translateY.value,
    translateZ: state.translateZ.value,
    lightX: state.lightX.value,
    lightY: state.lightY.value,
    sheenIntensity: state.sheenIntensity.value,
    rimAngle: state.rimAngle.value,
  };
}
