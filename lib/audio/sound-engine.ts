"use client";

import {
  DEFAULT_SOUND_PREFERENCES,
  getGlobalSoundPreferences,
  sanitizeSoundPreferences,
} from "@/lib/storage/local-store";
import {
  SOUND_SPECS,
  type PlaySoundOptions,
  type SoundCategory,
  type SoundEvent,
  type SoundPriority,
} from "@/lib/audio/types";
import {
  synthesizeSoundEvent,
  type VoiceHandle,
} from "@/lib/audio/synthesizer";
import type { SoundPreferences } from "@/types/storage";

const MAX_CONCURRENT_VOICES = 4;
const PRIORITY_RANK: Record<SoundPriority, number> = {
  low: 0,
  normal: 1,
  high: 2,
};

interface ActiveVoice {
  id: number;
  priority: SoundPriority;
  endsAt: number;
  handle: VoiceHandle;
}

export interface SoundEngineDeps {
  createAudioContext?: () => AudioContext | null;
  now?: () => number;
  synthesize?: (
    ctx: AudioContext,
    destination: AudioNode,
    event: SoundEvent
  ) => VoiceHandle;
}

function defaultCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

/**
 * Calibrated perceptual volume curve (0..100% -> 0..1.15 pre-limiter bus gain).
 * Engineered so the 75% default (~0.80 linear into the soft-knee limiter) is
 * clearly audible through ordinary smartphone, tablet, and laptop speakers
 * while remaining warm, clean, and non-fatiguing on headphones.
 */
export function volumePercentToGain(volumePercent: number): number {
  const clamped = Math.max(
    0,
    Math.min(100, Number.isFinite(volumePercent) ? volumePercent : 0)
  );
  if (clamped === 0) return 0;
  return Number((Math.pow(clamped / 100, 1.25) * 1.15).toFixed(4));
}

export class SoundEngine {
  private prefs: SoundPreferences = { ...DEFAULT_SOUND_PREFERENCES };
  private ctx: AudioContext | null = null;
  private busInput: AudioNode | null = null;
  private masterGain: GainNode | null = null;
  private unlocked = false;
  private listenersInstalled = false;
  private voiceCounter = 0;

  private activeVoices: ActiveVoice[] = [];
  private lastPlayedByEvent = new Map<SoundEvent, number>();
  private lastPlayedByKey = new Map<string, number>();

  private readonly createAudioContext: () => AudioContext | null;
  private readonly now: () => number;
  private readonly synthesize: (
    ctx: AudioContext,
    destination: AudioNode,
    event: SoundEvent
  ) => VoiceHandle;

  constructor(deps: SoundEngineDeps = {}) {
    this.createAudioContext =
      deps.createAudioContext ?? defaultCreateAudioContext;
    this.now = deps.now ?? (() => Date.now());
    this.synthesize = deps.synthesize ?? synthesizeSoundEvent;
  }

  public getPreferences(): SoundPreferences {
    return { ...this.prefs };
  }

  public configure(next: SoundPreferences): void {
    this.prefs = sanitizeSoundPreferences(next);

    if (!this.prefs.enabled || this.prefs.volume <= 0) {
      this.stopAll();
    }

    if (this.ctx && this.masterGain) {
      const targetGain = this.prefs.enabled
        ? volumePercentToGain(this.prefs.volume)
        : 0;
      try {
        this.masterGain.gain.setTargetAtTime(
          targetGain,
          this.ctx.currentTime,
          0.012
        );
      } catch {
        // Ignore ramp errors on closed/mocked contexts
      }
    }
  }

  public isCategoryEnabled(category: SoundCategory): boolean {
    switch (category) {
      case "startup":
        return this.prefs.startupSound;
      case "study":
        return this.prefs.studyFeedback;
      case "interface":
        return this.prefs.interfaceSounds;
      case "transitions":
        return this.prefs.cardTransitions;
      case "timer":
        return this.prefs.timerWarnings;
    }
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  /**
   * Lazily builds the single shared Web Audio mastering chain:
   *   Voices -> High-Pass (165 Hz) -> Mobile Presence EQ (2.25 kHz, +2.6 dB)
   *          -> Bus Compressor (-12 dB) -> Master Gain -> Peak Limiter (-1.5 dB)
   *          -> Destination
   *
   * Eliminates sub-bass rumble that tiny mobile speakers cannot reproduce,
   * enhances crystalline clarity, maintains balanced perceived loudness across
   * concurrent voices, and prevents digital clipping.
   */
  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === "closed") {
        this.ctx = null;
        this.busInput = null;
        this.masterGain = null;
      } else {
        return this.ctx;
      }
    }

    const ctx = this.createAudioContext();
    if (!ctx) return null;

    try {
      const now = ctx.currentTime;

      // Final safety brickwall limiter protecting speakers & headphones from clipping
      let outputTarget: AudioNode = ctx.destination;
      if (typeof ctx.createDynamicsCompressor === "function") {
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.setValueAtTime(-1.5, now);
        limiter.knee.setValueAtTime(2, now);
        limiter.ratio.setValueAtTime(20, now);
        limiter.attack.setValueAtTime(0.001, now);
        limiter.release.setValueAtTime(0.045, now);
        limiter.connect(ctx.destination);
        outputTarget = limiter;
      }

      const masterGain = ctx.createGain();
      const targetGain = this.prefs.enabled
        ? volumePercentToGain(this.prefs.volume)
        : 0;
      masterGain.gain.setValueAtTime(targetGain, now);
      masterGain.connect(outputTarget);

      let headNode: AudioNode = masterGain;

      // Gentle bus glue compressor to keep multi-voice stacks cohesive & smooth
      if (typeof ctx.createDynamicsCompressor === "function") {
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-12, now);
        compressor.knee.setValueAtTime(12, now);
        compressor.ratio.setValueAtTime(3.5, now);
        compressor.attack.setValueAtTime(0.003, now);
        compressor.release.setValueAtTime(0.11, now);
        compressor.connect(headNode);
        headNode = compressor;
      }

      // Acoustic shaping for mobile & laptop speakers: gentle presence + clean HPF
      if (typeof ctx.createBiquadFilter === "function") {
        const presenceEq = ctx.createBiquadFilter();
        presenceEq.type = "peaking";
        presenceEq.frequency.setValueAtTime(2250, now);
        presenceEq.Q.setValueAtTime(0.85, now);
        if (presenceEq.gain && typeof presenceEq.gain.setValueAtTime === "function") {
          presenceEq.gain.setValueAtTime(2.6, now);
        }
        presenceEq.connect(headNode);
        headNode = presenceEq;

        const highpass = ctx.createBiquadFilter();
        highpass.type = "highpass";
        highpass.frequency.setValueAtTime(165, now);
        highpass.Q.setValueAtTime(0.707, now);
        highpass.connect(headNode);
        headNode = highpass;
      }

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.busInput = headNode;
      return ctx;
    } catch {
      return null;
    }
  }

  /**
   * Unlocks/resumes the shared AudioContext during a valid user gesture
   * (pointerdown, touchstart, keydown, or explicit click). Never emits any tone.
   */
  public unlockFromUserGesture(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const state = ctx.state as string;
    if (
      (state === "suspended" || state === "interrupted") &&
      typeof ctx.resume === "function"
    ) {
      try {
        void ctx.resume().catch(() => {
          // Suspended by browser policy; next user interaction will retry silently
        });
      } catch {
        // Ignore resume errors
      }
    }
  }

  /**
   * Handles tab/app backgrounding and foregrounding to conserve mobile battery
   * and recover reliably from OS audio interruptions (iOS PWA / Android WebView).
   */
  public handleVisibilityChange(visibilityState: DocumentVisibilityState): void {
    if (!this.ctx || this.ctx.state === "closed") return;
    if (visibilityState === "hidden") {
      this.stopAll();
      if (this.ctx.state === "running" && typeof this.ctx.suspend === "function") {
        try {
          void this.ctx.suspend().catch(() => {});
        } catch {
          // Ignore suspend failure
        }
      }
    } else if (visibilityState === "visible" && this.unlocked) {
      const state = this.ctx.state as string;
      if (
        (state === "suspended" || state === "interrupted") &&
        typeof this.ctx.resume === "function"
      ) {
        try {
          void this.ctx.resume().catch(() => {});
        } catch {
          // Ignore resume failure
        }
      }
    }
  }

  /**
   * Installs global passive gesture-unlock & lifecycle recovery listeners once.
   */
  public installLifecycleListeners(): () => void {
    if (typeof window === "undefined" || this.listenersInstalled) {
      return () => {};
    }
    this.listenersInstalled = true;

    const onGesture = () => {
      this.unlockFromUserGesture();
    };

    const onVisibility = () => {
      if (typeof document !== "undefined") {
        this.handleVisibilityChange(document.visibilityState);
      }
    };

    const onForegroundRecovery = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        this.handleVisibilityChange("visible");
      }
    };

    window.addEventListener("pointerdown", onGesture, { passive: true, capture: true });
    window.addEventListener("touchstart", onGesture, { passive: true, capture: true });
    window.addEventListener("keydown", onGesture, { passive: true, capture: true });
    window.addEventListener("pageshow", onForegroundRecovery, { passive: true });
    window.addEventListener("focus", onForegroundRecovery, { passive: true });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      this.listenersInstalled = false;
      window.removeEventListener("pointerdown", onGesture, { capture: true });
      window.removeEventListener("touchstart", onGesture, { capture: true });
      window.removeEventListener("keydown", onGesture, { capture: true });
      window.removeEventListener("pageshow", onForegroundRecovery);
      window.removeEventListener("focus", onForegroundRecovery);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }

  private pruneVoices(nowMs: number): void {
    this.activeVoices = this.activeVoices.filter((v) => v.endsAt > nowMs);
  }

  private pruneDedupeKeys(nowMs: number): void {
    if (this.lastPlayedByKey.size <= 128) return;
    for (const [k, expiresAt] of this.lastPlayedByKey.entries()) {
      if (expiresAt <= nowMs) {
        this.lastPlayedByKey.delete(k);
      }
    }
  }

  /**
   * Plays a strongly typed sound event honoring master mute, volume, category
   * toggles, cooldowns, deduplication keys, priority concurrency caps, and
   * platform autoplay policies. Never throws.
   */
  public play(event: SoundEvent, options: PlaySoundOptions = {}): boolean {
    const spec = SOUND_SPECS[event];
    if (!spec) return false;

    const {
      dedupeKey,
      dedupeWindowMs = 1500,
      isPreview = false,
      allowBeforeGesture = false,
    } = options;

    if (!isPreview && !this.prefs.enabled) return false;
    if (this.prefs.volume <= 0) return false;
    if (!isPreview && !this.isCategoryEnabled(spec.category)) return false;

    if (isPreview) {
      this.unlocked = true;
    } else if (!this.unlocked && !allowBeforeGesture) {
      return false;
    }

    const nowMs = this.now();

    if (dedupeKey) {
      const expiresAt = this.lastPlayedByKey.get(dedupeKey) ?? 0;
      if (expiresAt > nowMs) {
        return false;
      }
    }

    const lastEventAt = this.lastPlayedByEvent.get(event) ?? 0;
    if (!isPreview && nowMs - lastEventAt < spec.cooldownMs) {
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;

    // Autoplay safety for startup intro: if the browser/OS started the context
    // suspended before any user gesture, stay completely silent instead of
    // queuing a stale sound burst later.
    if (allowBeforeGesture && !this.unlocked && ctx.state !== "running") {
      return false;
    }

    const destination: AudioNode = this.busInput ?? this.masterGain;

    const activeGain = volumePercentToGain(this.prefs.volume);
    try {
      this.masterGain.gain.setValueAtTime(
        isPreview || this.prefs.enabled ? activeGain : 0,
        ctx.currentTime
      );
    } catch {
      // Ignore gain update failure
    }

    // Enforce priority-aware polyphony cap so study feedback is never drowned out
    this.pruneVoices(nowMs);
    if (this.activeVoices.length >= MAX_CONCURRENT_VOICES) {
      const incomingRank = PRIORITY_RANK[spec.priority];
      let lowestIdx = -1;
      let lowestRank = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.activeVoices.length; i += 1) {
        const rank = PRIORITY_RANK[this.activeVoices[i]!.priority];
        if (rank < lowestRank) {
          lowestRank = rank;
          lowestIdx = i;
        }
      }
      if (lowestIdx >= 0 && lowestRank <= incomingRank) {
        const evicted = this.activeVoices.splice(lowestIdx, 1)[0];
        evicted?.handle.stop();
      } else {
        return false;
      }
    }

    const triggerSynthesis = () => {
      try {
        const handle = this.synthesize(ctx, destination, event);
        this.voiceCounter += 1;
        this.activeVoices.push({
          id: this.voiceCounter,
          priority: spec.priority,
          endsAt: this.now() + spec.durationMs + 45,
          handle,
        });
      } catch {
        // Never allow audio synthesis failure to interrupt app UX
      }
    };

    this.lastPlayedByEvent.set(event, nowMs);
    if (dedupeKey) {
      this.lastPlayedByKey.set(dedupeKey, nowMs + Math.max(50, dedupeWindowMs));
      this.pruneDedupeKeys(nowMs);
    }

    const ctxState = ctx.state as string;
    if (
      (ctxState === "suspended" || ctxState === "interrupted") &&
      typeof ctx.resume === "function"
    ) {
      const requestedAt = nowMs;
      try {
        void ctx
          .resume()
          .then(() => {
            if (this.now() - requestedAt <= 250) {
              triggerSynthesis();
            }
          })
          .catch(() => {
            // Browser blocked playback; fail silently
          });
      } catch {
        return false;
      }
      return true;
    }

    if (ctxState === "closed") return false;

    triggerSynthesis();
    return true;
  }

  public stopAll(): void {
    for (const v of this.activeVoices) {
      v.handle.stop();
    }
    this.activeVoices = [];
  }

  /** Used in tests to reset engine state cleanly */
  public resetForTests(): void {
    this.stopAll();
    this.lastPlayedByEvent.clear();
    this.lastPlayedByKey.clear();
    this.prefs = { ...DEFAULT_SOUND_PREFERENCES };
    this.unlocked = false;
    this.ctx = null;
    this.busInput = null;
    this.masterGain = null;
  }
}

export const soundEngine = new SoundEngine();

// Initialize from device-level mirrored preferences on client boot so pre-auth
// screens (startup splash, login theme toggle) honor persisted volume & toggles.
if (typeof window !== "undefined") {
  soundEngine.configure(getGlobalSoundPreferences());
}

/**
 * Primary strongly typed sound playback API for Folionz.
 */
export function playSound(
  event: SoundEvent,
  options?: PlaySoundOptions
): boolean {
  return soundEngine.play(event, options);
}

/**
 * Auditions a sound in Settings (works regardless of individual category toggles
 * as long as master volume > 0).
 */
export function previewSound(event: SoundEvent = "correct"): boolean {
  return soundEngine.play(event, { isPreview: true });
}

export function unlockAudioEngine(): void {
  soundEngine.unlockFromUserGesture();
}

export type { SoundEvent, SoundCategory, SoundPriority, PlaySoundOptions };
export { SOUND_SPECS };
