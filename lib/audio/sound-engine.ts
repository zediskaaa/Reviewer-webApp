"use client";

import { DEFAULT_SOUND_PREFERENCES } from "@/lib/storage/local-store";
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
 * Perceptual volume curve (0..100% -> 0..0.85 linear gain) so 30–40% defaults
 * feel calm and comfortable on both headphones and laptop speakers.
 */
export function volumePercentToGain(volumePercent: number): number {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(volumePercent) ? volumePercent : 0));
  if (clamped === 0) return 0;
  return Number((Math.pow(clamped / 100, 1.45) * 0.85).toFixed(4));
}

export class SoundEngine {
  private prefs: SoundPreferences = { ...DEFAULT_SOUND_PREFERENCES };
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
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
    this.prefs = {
      enabled: Boolean(next.enabled),
      volume: Math.max(
        0,
        Math.min(100, Math.round(Number.isFinite(next.volume) ? next.volume : 35))
      ),
      studyFeedback: Boolean(next.studyFeedback),
      interfaceSounds: Boolean(next.interfaceSounds),
      cardTransitions: Boolean(next.cardTransitions),
      timerWarnings: Boolean(next.timerWarnings),
    };

    if (this.ctx && this.masterGain) {
      const targetGain = this.prefs.enabled
        ? volumePercentToGain(this.prefs.volume)
        : 0;
      try {
        this.masterGain.gain.setTargetAtTime(
          targetGain,
          this.ctx.currentTime,
          0.02
        );
      } catch {
        // Ignore ramp errors on closed/mocked contexts
      }
    }
  }

  public isCategoryEnabled(category: SoundCategory): boolean {
    switch (category) {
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
   * Lazily initializes the single shared AudioContext + soft limiter + masterGain.
   * Should ONLY be invoked after a real user interaction so browsers never warn about autoplay.
   */
  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === "closed") {
        this.ctx = null;
        this.masterGain = null;
        this.compressor = null;
      } else {
        return this.ctx;
      }
    }

    const ctx = this.createAudioContext();
    if (!ctx) return null;

    try {
      const masterGain = ctx.createGain();
      const targetGain = this.prefs.enabled
        ? volumePercentToGain(this.prefs.volume)
        : 0;
      masterGain.gain.setValueAtTime(targetGain, ctx.currentTime);
      masterGain.connect(ctx.destination);

      let inputNode: AudioNode = masterGain;
      if (typeof ctx.createDynamicsCompressor === "function") {
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(4, ctx.currentTime);
        compressor.attack.setValueAtTime(0.004, ctx.currentTime);
        compressor.release.setValueAtTime(0.12, ctx.currentTime);
        compressor.connect(masterGain);
        this.compressor = compressor;
        inputNode = compressor;
      }

      this.ctx = ctx;
      this.masterGain = masterGain;
      if (!this.compressor) {
        this.compressor = inputNode as unknown as DynamicsCompressorNode;
      }
      return ctx;
    } catch {
      return null;
    }
  }

  /**
   * Unlocks/resumes the shared AudioContext during a valid user gesture
   * (pointerdown, keydown, or explicit click). Never emits any audible tone on unlock.
   */
  public unlockFromUserGesture(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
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
   * Handles browser tab backgrounding/foregrounding to save battery on mobile
   * and recover cleanly from suspended audio sessions.
   */
  public handleVisibilityChange(visibilityState: DocumentVisibilityState): void {
    if (!this.ctx || this.ctx.state === "closed") return;
    if (visibilityState === "hidden") {
      if (this.ctx.state === "running" && typeof this.ctx.suspend === "function") {
        try {
          void this.ctx.suspend().catch(() => {});
        } catch {
          // Ignore suspend failure
        }
      }
    } else if (visibilityState === "visible" && this.unlocked) {
      if (this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
        try {
          void this.ctx.resume().catch(() => {});
        } catch {
          // Ignore resume failure
        }
      }
    }
  }

  /**
   * Installs global passive gesture-unlock & visibility lifecycle listeners once.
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

    window.addEventListener("pointerdown", onGesture, { passive: true, capture: true });
    window.addEventListener("touchstart", onGesture, { passive: true, capture: true });
    window.addEventListener("keydown", onGesture, { passive: true, capture: true });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      this.listenersInstalled = false;
      window.removeEventListener("pointerdown", onGesture, { capture: true });
      window.removeEventListener("touchstart", onGesture, { capture: true });
      window.removeEventListener("keydown", onGesture, { capture: true });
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
   * browser autoplay policies. Never throws.
   */
  public play(event: SoundEvent, options: PlaySoundOptions = {}): boolean {
    const spec = SOUND_SPECS[event];
    if (!spec) return false;

    const { dedupeKey, dedupeWindowMs = 1500, isPreview = false } = options;

    // Master mute & volume guard (preview still respects master volume > 0)
    if (!isPreview && !this.prefs.enabled) return false;
    if (this.prefs.volume <= 0) return false;
    if (!isPreview && !this.isCategoryEnabled(spec.category)) return false;

    // Respect autoplay rules: interactive previews unlock immediately,
    // while background/non-gesture callers require prior user unlock
    if (isPreview) {
      this.unlocked = true;
    } else if (!this.unlocked) {
      return false;
    }

    const nowMs = this.now();

    // Event deduplication (guards React Strict Mode, double-renders, restored state)
    if (dedupeKey) {
      const expiresAt = this.lastPlayedByKey.get(dedupeKey) ?? 0;
      if (expiresAt > nowMs) {
        return false;
      }
    }

    // Per-event cooldown
    const lastEventAt = this.lastPlayedByEvent.get(event) ?? 0;
    if (!isPreview && nowMs - lastEventAt < spec.cooldownMs) {
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;

    const destination: AudioNode = this.compressor ?? this.masterGain;

    // If previewing while master switch is OFF, temporarily set master gain cleanly
    const activeGain = volumePercentToGain(this.prefs.volume);
    try {
      this.masterGain.gain.setValueAtTime(
        isPreview || this.prefs.enabled ? activeGain : 0,
        ctx.currentTime
      );
    } catch {
      // Ignore gain update failure
    }

    // Manage concurrent voices cleanly by priority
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
          endsAt: this.now() + spec.durationMs + 40,
          handle,
        });
      } catch {
        // Never allow audio synthesis failure to interrupt app UX
      }
    };

    // Record playback timestamps before scheduling
    this.lastPlayedByEvent.set(event, nowMs);
    if (dedupeKey) {
      this.lastPlayedByKey.set(dedupeKey, nowMs + Math.max(50, dedupeWindowMs));
      this.pruneDedupeKeys(nowMs);
    }

    // Handle suspended AudioContext gracefully (mobile Safari / background tabs)
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      const requestedAt = nowMs;
      try {
        void ctx
          .resume()
          .then(() => {
            // Only emit if resume completed promptly (avoid delayed burst after tab restore)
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

    if (ctx.state === "closed") return false;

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
    this.masterGain = null;
    this.compressor = null;
  }
}

export const soundEngine = new SoundEngine();

/**
 * Primary strongly typed sound playback API for Folion.
 * Example: `playSound("correct")`, `playSound("quizComplete", { dedupeKey })`.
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
