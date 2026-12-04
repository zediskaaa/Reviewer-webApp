import type { SoundEvent } from "@/lib/audio/types";

/**
 * Folionz Signature Sonic Identity — Crystalline D-Major 9th Family
 * 100% client-side Web Audio API synthesis (zero downloaded audio files, zero egress).
 *
 * Mastering & Acoustic Design Principles:
 * - Harmonic family centered on D Major 9th (D, F#, A, C#, E) for cohesive brand recognition
 * - Mid-band fundamental + warm 2nd harmonic presence (260 Hz – 2.8 kHz) so every sound
 *   reads cleanly on smartphone/tablet/laptop speakers AND feels silky on headphones
 * - Zero sub-bass mud (paired with 165 Hz HPF + soft-knee bus compression + -1.5 dB limiter)
 * - Calibrated loudness hierarchy:
 *     Major study outcomes & completions (0.48 – 0.62 peak)
 *     > Confirmations / alerts / drops (0.38 – 0.48 peak)
 *     > Tactile reveals / transitions / pickups (0.28 – 0.38 peak)
 *     > Micro navigation & slot ticks (0.18 – 0.24 peak)
 * - Anti-click linear attacks (>= 4ms) and exponential release to 0.0001 before node stop
 */

const NOTE = {
  B3: 246.94,
  Cs4: 277.18,
  D4: 293.66,
  E4: 329.63,
  Fs4: 369.99,
  A4: 440.0,
  B4: 493.88,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  A5: 880.0,
  B5: 987.77,
  D6: 1174.66,
  E6: 1318.51,
} as const;

export interface VoiceHandle {
  stop: () => void;
}

interface ToneParams {
  freq: number;
  endFreq?: number;
  pitchGlideRatio?: number;
  startOffset?: number;
  duration: number;
  attack?: number;
  gain: number;
  type?: OscillatorType;
  filterFreq?: number;
  filterQ?: number;
}

// Reusable cached mono noise buffers per AudioContext (zero per-play allocation)
const noiseBufferCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function getOrCreateNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = noiseBufferCache.get(ctx);
  if (existing) return existing;

  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.28));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);

  // Silky pink-filtered noise for organic paper whooshes and airy swells
  let prev = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    prev = prev * 0.68 + white * 0.32;
    channel[i] = prev;
  }

  noiseBufferCache.set(ctx, buffer);
  return buffer;
}

function scheduleTone(
  ctx: AudioContext,
  destination: AudioNode,
  baseTime: number,
  params: ToneParams,
  nodes: AudioScheduledSourceNode[]
): void {
  const {
    freq,
    endFreq,
    pitchGlideRatio = 0.65,
    startOffset = 0,
    duration,
    attack = 0.006,
    gain,
    type = "sine",
    filterFreq = 3400,
    filterQ = 0.7,
  } = params;

  const start = baseTime + startOffset;
  const end = start + duration;
  const safeAttack = Math.min(Math.max(0.004, attack), duration * 0.45);
  const peak = Math.max(0.0005, gain);

  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(60, endFreq),
      start + Math.max(0.012, duration * pitchGlideRatio)
    );
  }

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(filterFreq, start);
  filter.Q.setValueAtTime(filterQ, start);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(peak, start + safeAttack);
  env.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(filter);
  filter.connect(env);
  env.connect(destination);

  osc.start(start);
  osc.stop(end + 0.02);
  nodes.push(osc);
}

/**
 * Folionz signature crystalline bell voice: warm fundamental + gentle 2nd harmonic
 * + whisper-brief glass attack transient that translates clearly on mobile speakers.
 */
function scheduleBellNote(
  ctx: AudioContext,
  destination: AudioNode,
  baseTime: number,
  opts: {
    freq: number;
    startOffset: number;
    duration: number;
    gain: number;
    brightness?: number;
    overtoneRatio?: number;
    shimmer?: number;
  },
  nodes: AudioScheduledSourceNode[]
): void {
  const brightness = opts.brightness ?? 3200;
  const shimmer = opts.shimmer ?? 0.24;

  // Fundamental body
  scheduleTone(
    ctx,
    destination,
    baseTime,
    {
      freq: opts.freq,
      startOffset: opts.startOffset,
      duration: opts.duration,
      attack: 0.006,
      gain: opts.gain,
      type: "sine",
      filterFreq: brightness,
    },
    nodes
  );

  // Refined 2nd harmonic for crisp phone-speaker clarity & glassy warmth
  scheduleTone(
    ctx,
    destination,
    baseTime,
    {
      freq: opts.freq * (opts.overtoneRatio ?? 2),
      startOffset: opts.startOffset,
      duration: opts.duration * 0.56,
      attack: 0.005,
      gain: opts.gain * shimmer,
      type: "triangle",
      filterFreq: Math.min(5200, brightness * 1.4),
    },
    nodes
  );
}

/**
 * Band-passed air/paper texture synchronized to flashcard flips & sweeps.
 */
function scheduleAirSweep(
  ctx: AudioContext,
  destination: AudioNode,
  baseTime: number,
  opts: {
    startOffset?: number;
    duration: number;
    startFreq: number;
    endFreq: number;
    gain: number;
    q?: number;
  },
  nodes: AudioScheduledSourceNode[]
): void {
  const start = baseTime + (opts.startOffset ?? 0);
  const source = ctx.createBufferSource();
  source.buffer = getOrCreateNoiseBuffer(ctx);

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.Q.setValueAtTime(opts.q ?? 1.4, start);
  bandpass.frequency.setValueAtTime(opts.startFreq, start);
  bandpass.frequency.exponentialRampToValueAtTime(
    opts.endFreq,
    start + opts.duration
  );

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(opts.gain, start + opts.duration * 0.24);
  env.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);

  source.connect(bandpass);
  bandpass.connect(env);
  env.connect(destination);

  source.start(start);
  source.stop(start + opts.duration + 0.02);
  nodes.push(source);
}

/**
 * Synthesizes and plays a Folionz sound event into the mastering bus.
 */
export function synthesizeSoundEvent(
  ctx: AudioContext,
  destination: AudioNode,
  event: SoundEvent
): VoiceHandle {
  const now = ctx.currentTime + 0.003;
  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(1, now);
  voiceGain.connect(destination);

  const nodes: AudioScheduledSourceNode[] = [];

  switch (event) {
    // =========================================================================
    // SIGNATURE STARTUP INTRO
    // =========================================================================
    case "appIntro": {
      // Signature Folionz atmospheric Dmaj9 entrance & crystalline bloom (~720ms)
      scheduleAirSweep(
        ctx,
        voiceGain,
        now,
        { duration: 0.24, startFreq: 900, endFreq: 2800, gain: 0.14, q: 1.8 },
        nodes
      );
      // Warm harmonic bed (D4 + A4)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D4,
          startOffset: 0,
          duration: 0.64,
          attack: 0.035,
          gain: 0.24,
          type: "sine",
          filterFreq: 1400,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A4,
          startOffset: 0.04,
          duration: 0.6,
          attack: 0.03,
          gain: 0.22,
          type: "sine",
          filterFreq: 2100,
        },
        nodes
      );
      // Signature ascending crystalline motif (D5 -> F#5 -> A5 -> E6 shimmer)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0.02, duration: 0.34, gain: 0.34, brightness: 3000 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.11, duration: 0.4, gain: 0.38, brightness: 3400 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.21, duration: 0.46, gain: 0.4, brightness: 3800 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.E6, startOffset: 0.31, duration: 0.42, gain: 0.24, brightness: 4600, shimmer: 0.18 },
        nodes
      );
      break;
    }

    // =========================================================================
    // GENERAL UI & NAVIGATION
    // =========================================================================
    case "themeSwitch": {
      // Soft tonal sweep matching the smooth circular theme transform (~180ms)
      scheduleAirSweep(
        ctx,
        voiceGain,
        now,
        { duration: 0.14, startFreq: 1400, endFreq: 2600, gain: 0.13, q: 1.6 },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E5,
          endFreq: NOTE.A4,
          pitchGlideRatio: 0.85,
          startOffset: 0,
          duration: 0.17,
          attack: 0.012,
          gain: 0.32,
          type: "sine",
          filterFreq: 2600,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A5,
          endFreq: NOTE.E5,
          pitchGlideRatio: 0.85,
          startOffset: 0.012,
          duration: 0.14,
          attack: 0.01,
          gain: 0.12,
          type: "triangle",
          filterFreq: 3200,
        },
        nodes
      );
      break;
    }

    case "navTap": {
      // Short, refined digital tap (~50ms — subtle & non-fatiguing)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D6,
          endFreq: NOTE.A5,
          pitchGlideRatio: 0.6,
          startOffset: 0,
          duration: 0.048,
          attack: 0.004,
          gain: 0.2,
          type: "sine",
          filterFreq: 3400,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: 460,
          endFreq: 320,
          startOffset: 0,
          duration: 0.032,
          attack: 0.004,
          gain: 0.14,
          type: "triangle",
          filterFreq: 1400,
        },
        nodes
      );
      break;
    }

    case "bookmark": {
      // Delicate rising fifth crystalline tuck (A4 -> E5, ~135ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.08, gain: 0.26, brightness: 2600 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.E5, startOffset: 0.045, duration: 0.11, gain: 0.34, brightness: 3200 },
        nodes
      );
      break;
    }

    // =========================================================================
    // STUDY FEEDBACK (HIGH AUDIBILITY & CLEAR EMOTIONAL DIFFERENTIATION)
    // =========================================================================
    case "correct": {
      // Crisp ascending chime (F#5 -> A5, ~310ms — clear on mobile speakers)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0, duration: 0.16, gain: 0.48, brightness: 3300 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.072, duration: 0.24, gain: 0.56, brightness: 3800, shimmer: 0.28 },
        nodes
      );
      break;
    }

    case "incorrect": {
      // Gentle descending tone (E4 -> C#4 with clear mid-harmonic overtone for small speakers)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E4,
          startOffset: 0,
          duration: 0.125,
          attack: 0.008,
          gain: 0.46,
          type: "sine",
          filterFreq: 1650,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E5,
          startOffset: 0,
          duration: 0.09,
          attack: 0.006,
          gain: 0.13,
          type: "triangle",
          filterFreq: 2000,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Cs4,
          startOffset: 0.088,
          duration: 0.165,
          attack: 0.009,
          gain: 0.44,
          type: "sine",
          filterFreq: 1450,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Cs5,
          startOffset: 0.088,
          duration: 0.11,
          attack: 0.007,
          gain: 0.11,
          type: "triangle",
          filterFreq: 1800,
        },
        nodes
      );
      break;
    }

    case "partialCorrect": {
      // Balanced neutral warm pluck (E4 + A4, ~210ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E4,
          startOffset: 0,
          duration: 0.145,
          attack: 0.007,
          gain: 0.32,
          type: "sine",
          filterFreq: 1800,
        },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0.042, duration: 0.17, gain: 0.42, brightness: 2400 },
        nodes
      );
      break;
    }

    case "quizSubmit": {
      // Clean neutral exam submission confirmation (never hints correct/incorrect)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0, duration: 0.14, gain: 0.4, brightness: 2500, shimmer: 0.18 },
        nodes
      );
      break;
    }

    // =========================================================================
    // FLASHCARD TRANSITIONS & SRS RATINGS
    // =========================================================================
    case "cardFlip": {
      // Lightweight textured paper whoosh + soft body tap (~120ms)
      scheduleAirSweep(
        ctx,
        voiceGain,
        now,
        { duration: 0.115, startFreq: 1050, endFreq: 2650, gain: 0.34, q: 1.3 },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: 330,
          endFreq: 230,
          startOffset: 0,
          duration: 0.055,
          attack: 0.005,
          gain: 0.18,
          type: "sine",
          filterFreq: 900,
        },
        nodes
      );
      break;
    }

    case "cardReveal": {
      // Upward textured lift + subtle crystalline F#5 harmonic (~140ms)
      scheduleAirSweep(
        ctx,
        voiceGain,
        now,
        { duration: 0.11, startFreq: 1300, endFreq: 3100, gain: 0.28, q: 1.5 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.018, duration: 0.12, gain: 0.24, brightness: 3100, shimmer: 0.2 },
        nodes
      );
      break;
    }

    case "ratingAgain": {
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D4,
          endFreq: NOTE.Cs4,
          startOffset: 0,
          duration: 0.185,
          attack: 0.009,
          gain: 0.42,
          type: "sine",
          filterFreq: 1500,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D5,
          endFreq: NOTE.Cs5,
          startOffset: 0,
          duration: 0.11,
          attack: 0.007,
          gain: 0.12,
          type: "triangle",
          filterFreq: 1900,
        },
        nodes
      );
      break;
    }

    case "ratingHard": {
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.E4, startOffset: 0, duration: 0.18, gain: 0.4, brightness: 1850, shimmer: 0.22 },
        nodes
      );
      break;
    }

    case "ratingGood": {
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs4, startOffset: 0, duration: 0.145, gain: 0.42, brightness: 2600 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0.07, duration: 0.19, gain: 0.48, brightness: 3000 },
        nodes
      );
      break;
    }

    case "ratingEasy": {
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.13, gain: 0.38, brightness: 2800 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0.058, duration: 0.16, gain: 0.44, brightness: 3200 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.118, duration: 0.22, gain: 0.5, brightness: 3700 },
        nodes
      );
      break;
    }

    // =========================================================================
    // MEMORIZE INTERACTION SUITE
    // =========================================================================
    case "memorizeWordReveal": {
      // Soft crystalline tick synchronized to Progressive Hiding word reveal (~90ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0, duration: 0.085, gain: 0.34, brightness: 3900, shimmer: 0.22 },
        nodes
      );
      break;
    }

    case "memorizeLetterComplete": {
      // Subtle tonal shimmer synchronized with the 215ms inline First Letter sweep
      scheduleAirSweep(
        ctx,
        voiceGain,
        now,
        { duration: 0.15, startFreq: 1800, endFreq: 3800, gain: 0.14, q: 2.0 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0, duration: 0.14, gain: 0.28, brightness: 3600 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.055, duration: 0.16, gain: 0.34, brightness: 4200, shimmer: 0.26 },
        nodes
      );
      break;
    }

    case "memorizeConceal": {
      // Refined downward concealment whisper when hiding revealed answers (~130ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A5,
          endFreq: NOTE.E5,
          pitchGlideRatio: 0.8,
          startOffset: 0,
          duration: 0.125,
          attack: 0.008,
          gain: 0.24,
          type: "sine",
          filterFreq: 2200,
        },
        nodes
      );
      break;
    }

    case "memorizeDifficultyStep": {
      // Short ascending progression when stepping difficulty up (~160ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0, duration: 0.09, gain: 0.34, brightness: 2900 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.055, duration: 0.11, gain: 0.4, brightness: 3400 },
        nodes
      );
      break;
    }

    case "memorizeShuffle": {
      // Single subtle crystalline ripple on pattern reshuffle (~120ms, never per-word)
      scheduleAirSweep(
        ctx,
        voiceGain,
        now,
        { duration: 0.095, startFreq: 1600, endFreq: 3200, gain: 0.11, q: 1.9 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.E5, startOffset: 0, duration: 0.075, gain: 0.25, brightness: 3400 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.038, duration: 0.088, gain: 0.28, brightness: 3900, shimmer: 0.18 },
        nodes
      );
      break;
    }

    case "sequencePickup": {
      // Light tactile pop on sequence drag pickup (~65ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: 360,
          endFreq: 620,
          pitchGlideRatio: 0.75,
          startOffset: 0,
          duration: 0.064,
          attack: 0.004,
          gain: 0.38,
          type: "sine",
          filterFreq: 2400,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D5,
          startOffset: 0.008,
          duration: 0.05,
          attack: 0.004,
          gain: 0.16,
          type: "triangle",
          filterFreq: 3200,
        },
        nodes
      );
      break;
    }

    case "sequenceShift": {
      // Ultra-lightweight controlled tick when crossing a meaningful slot (~36ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A5,
          endFreq: NOTE.Fs5,
          pitchGlideRatio: 0.65,
          startOffset: 0,
          duration: 0.036,
          attack: 0.004,
          gain: 0.22,
          type: "sine",
          filterFreq: 3200,
        },
        nodes
      );
      break;
    }

    case "sequenceDrop": {
      // Satisfying, controlled settling click when item drops into place (~95ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: 620,
          endFreq: 370,
          pitchGlideRatio: 0.55,
          startOffset: 0,
          duration: 0.072,
          attack: 0.004,
          gain: 0.42,
          type: "triangle",
          filterFreq: 2200,
        },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0.01, duration: 0.085, gain: 0.3, brightness: 2800 },
        nodes
      );
      break;
    }

    // =========================================================================
    // COMPLETIONS & MUSICAL RESOLUTIONS
    // =========================================================================
    case "quizComplete": {
      // Elegant harmonic resolution (D5 -> F#5 -> A5 + warm D4 foundation, ~800ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D4,
          startOffset: 0,
          duration: 0.72,
          attack: 0.02,
          gain: 0.26,
          type: "sine",
          filterFreq: 1400,
        },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0, duration: 0.34, gain: 0.4, brightness: 2900 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.125, duration: 0.42, gain: 0.46, brightness: 3300 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.25, duration: 0.54, gain: 0.5, brightness: 3700 },
        nodes
      );
      break;
    }

    case "perfectScore": {
      // Signature completion chime (D5 -> F#5 -> A5 -> D6 with harmonic fifth bed, ~1000ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D4,
          startOffset: 0,
          duration: 0.92,
          attack: 0.025,
          gain: 0.26,
          type: "sine",
          filterFreq: 1500,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A4,
          startOffset: 0.12,
          duration: 0.82,
          attack: 0.025,
          gain: 0.22,
          type: "sine",
          filterFreq: 2000,
        },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0, duration: 0.35, gain: 0.4, brightness: 3000 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.11, duration: 0.42, gain: 0.44, brightness: 3400 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.22, duration: 0.5, gain: 0.48, brightness: 3800 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D6, startOffset: 0.34, duration: 0.64, gain: 0.42, brightness: 4400 },
        nodes
      );
      break;
    }

    case "sessionComplete": {
      // Premium musical resolution for Flashcards & Memorize completions (A4 -> D5 -> F#5 -> A5)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.28, gain: 0.38, brightness: 2600 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0.105, duration: 0.36, gain: 0.44, brightness: 3100 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.21, duration: 0.44, gain: 0.46, brightness: 3500 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.32, duration: 0.44, gain: 0.38, brightness: 3900 },
        nodes
      );
      break;
    }

    // =========================================================================
    // TIMER & SYSTEM FEEDBACK
    // =========================================================================
    case "timerWarning": {
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.13, gain: 0.48, brightness: 2500 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0.155, duration: 0.175, gain: 0.52, brightness: 2700 },
        nodes
      );
      break;
    }

    case "timeExpired": {
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.22, gain: 0.48, brightness: 2400 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs4, startOffset: 0.17, duration: 0.24, gain: 0.46, brightness: 2200 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D4, startOffset: 0.34, duration: 0.34, gain: 0.48, brightness: 1950 },
        nodes
      );
      break;
    }

    case "success": {
      // Clean confirmation tone (F#5 -> A5 warm glide, ~170ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Fs5,
          endFreq: NOTE.A5,
          pitchGlideRatio: 0.55,
          startOffset: 0,
          duration: 0.165,
          attack: 0.006,
          gain: 0.42,
          type: "sine",
          filterFreq: 3200,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D6,
          startOffset: 0.045,
          duration: 0.11,
          attack: 0.005,
          gain: 0.14,
          type: "triangle",
          filterFreq: 4200,
        },
        nodes
      );
      break;
    }

    case "error": {
      // Controlled low-mid tone (C#4 -> B3 + subtle 2nd harmonic for phone-speaker clarity)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Cs4,
          startOffset: 0,
          duration: 0.105,
          attack: 0.008,
          gain: 0.44,
          type: "sine",
          filterFreq: 1450,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Cs5,
          startOffset: 0,
          duration: 0.075,
          attack: 0.006,
          gain: 0.13,
          type: "triangle",
          filterFreq: 1850,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.B3,
          startOffset: 0.082,
          duration: 0.135,
          attack: 0.009,
          gain: 0.42,
          type: "sine",
          filterFreq: 1300,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.B4,
          startOffset: 0.082,
          duration: 0.09,
          attack: 0.007,
          gain: 0.11,
          type: "triangle",
          filterFreq: 1700,
        },
        nodes
      );
      break;
    }

    case "warning": {
      // Calm attentive double pulse (E4 + warm harmonic shadow, ~250ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.E4, startOffset: 0, duration: 0.115, gain: 0.4, brightness: 2000, shimmer: 0.22 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.E4, startOffset: 0.128, duration: 0.125, gain: 0.38, brightness: 2000, shimmer: 0.22 },
        nodes
      );
      break;
    }
  }

  return {
    stop: () => {
      try {
        const stopAt = ctx.currentTime;
        voiceGain.gain.cancelScheduledValues(stopAt);
        voiceGain.gain.setTargetAtTime(0.0001, stopAt, 0.012);
        for (const node of nodes) {
          try {
            node.stop(stopAt + 0.05);
          } catch {
            // Node already stopped
          }
        }
      } catch {
        // Context closed or unavailable
      }
    },
  };
}
