import type { SoundEvent } from "@/lib/audio/types";

/**
 * Folion Sonic Palette — D Major / Warm Acoustic-Electronic Family
 * Synthesized natively with the Web Audio API (zero downloaded MP3s, zero egress).
 *
 * Acoustic design targets:
 * - Native hardware sample rate (44.1 kHz / 48 kHz), mono signal path
 * - Anti-click attack (>= 6ms) and exponential release to 0.0001 before node stop
 * - Low-pass / band-pass BiquadFilter shaping for warmth and zero ear fatigue
 * - Balanced perceptual loudness across mid-band frequencies (246 Hz – 1175 Hz)
 */

// Exact equal-tempered frequencies in Folion's D Major family
const NOTE = {
  B3: 246.94,
  Cs4: 277.18,
  D4: 293.66,
  E4: 329.63,
  Fs4: 369.99,
  A4: 440.0,
  B4: 493.88,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  A5: 880.0,
  D6: 1174.66,
} as const;

export interface VoiceHandle {
  stop: () => void;
}

interface ToneParams {
  freq: number;
  endFreq?: number;
  startOffset?: number;
  duration: number;
  attack?: number;
  gain: number;
  type?: OscillatorType;
  filterFreq?: number;
  filterQ?: number;
}

// Reusable cached mono noise buffers per AudioContext so card flips allocate zero memory per play
const noiseBufferCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function getOrCreateNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = noiseBufferCache.get(ctx);
  if (existing) return existing;

  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);

  // Subtle pink-ish smoothed noise (gentler than raw harsh white noise)
  let prev = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    prev = prev * 0.65 + white * 0.35;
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
    startOffset = 0,
    duration,
    attack = 0.008,
    gain,
    type = "sine",
    filterFreq = 2400,
    filterQ = 0.7,
  } = params;

  const start = baseTime + startOffset;
  const end = start + duration;
  const safeAttack = Math.min(Math.max(0.006, attack), duration * 0.45);
  const peak = Math.max(0.0005, gain);

  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, endFreq),
      start + Math.min(duration * 0.65, 0.09)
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
 * Adds a warm bell-like harmonic pair (fundamental sine + soft triangle overtone)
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
  },
  nodes: AudioScheduledSourceNode[]
): void {
  const brightness = opts.brightness ?? 2300;
  // Warm fundamental
  scheduleTone(
    ctx,
    destination,
    baseTime,
    {
      freq: opts.freq,
      startOffset: opts.startOffset,
      duration: opts.duration,
      attack: 0.008,
      gain: opts.gain,
      type: "sine",
      filterFreq: brightness,
    },
    nodes
  );
  // Subtle musical overtone that decays faster than fundamental for acoustic warmth
  scheduleTone(
    ctx,
    destination,
    baseTime,
    {
      freq: opts.freq * (opts.overtoneRatio ?? 2),
      startOffset: opts.startOffset,
      duration: opts.duration * 0.55,
      attack: 0.006,
      gain: opts.gain * 0.16,
      type: "triangle",
      filterFreq: Math.min(3200, brightness * 1.15),
    },
    nodes
  );
}

/**
 * Synthesizes an organic, whisper-soft paper swipe texture for flashcard transitions
 */
function schedulePaperSwipe(
  ctx: AudioContext,
  destination: AudioNode,
  baseTime: number,
  opts: {
    duration: number;
    startFreq: number;
    endFreq: number;
    gain: number;
  },
  nodes: AudioScheduledSourceNode[]
): void {
  const source = ctx.createBufferSource();
  source.buffer = getOrCreateNoiseBuffer(ctx);

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.Q.setValueAtTime(1.3, baseTime);
  bandpass.frequency.setValueAtTime(opts.startFreq, baseTime);
  bandpass.frequency.exponentialRampToValueAtTime(
    opts.endFreq,
    baseTime + opts.duration
  );

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, baseTime);
  env.gain.linearRampToValueAtTime(opts.gain, baseTime + opts.duration * 0.25);
  env.gain.exponentialRampToValueAtTime(0.0001, baseTime + opts.duration);

  source.connect(bandpass);
  bandpass.connect(env);
  env.connect(destination);

  source.start(baseTime);
  source.stop(baseTime + opts.duration + 0.02);
  nodes.push(source);
}

/**
 * Synthesizes and plays a specific Folion sound event into `destination`.
 * Returns a stop handle so the AudioEngine can smoothly duck or cancel if needed.
 */
export function synthesizeSoundEvent(
  ctx: AudioContext,
  destination: AudioNode,
  event: SoundEvent
): VoiceHandle {
  const now = ctx.currentTime + 0.004;
  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(1, now);
  voiceGain.connect(destination);

  const nodes: AudioScheduledSourceNode[] = [];

  switch (event) {
    case "correct": {
      // Soft ascending 2-note bell chime (F#5 -> A5, ~300ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0, duration: 0.16, gain: 0.2, brightness: 2300 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.075, duration: 0.24, gain: 0.22, brightness: 2600 },
        nodes
      );
      break;
    }

    case "incorrect": {
      // Gentle muted descending tone (E4 -> C#4, ~250ms, informative not punitive)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E4,
          startOffset: 0,
          duration: 0.12,
          attack: 0.01,
          gain: 0.2,
          type: "sine",
          filterFreq: 950,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Cs4,
          startOffset: 0.085,
          duration: 0.16,
          attack: 0.012,
          gain: 0.19,
          type: "sine",
          filterFreq: 850,
        },
        nodes
      );
      break;
    }

    case "partialCorrect": {
      // Neutral soft pluck (warm A4 + gentle E4 undertone, ~200ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E4,
          startOffset: 0,
          duration: 0.14,
          attack: 0.008,
          gain: 0.13,
          type: "sine",
          filterFreq: 1200,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A4,
          startOffset: 0.045,
          duration: 0.16,
          attack: 0.007,
          gain: 0.18,
          type: "triangle",
          filterFreq: 1450,
        },
        nodes
      );
      break;
    }

    case "cardFlip": {
      // Gentle paper swipe (~120ms)
      schedulePaperSwipe(
        ctx,
        voiceGain,
        now,
        { duration: 0.11, startFreq: 950, endFreq: 2100, gain: 0.15 },
        nodes
      );
      // Whisper-soft tactile body tap
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: 260,
          endFreq: 190,
          startOffset: 0,
          duration: 0.055,
          attack: 0.006,
          gain: 0.06,
          type: "sine",
          filterFreq: 600,
        },
        nodes
      );
      break;
    }

    case "cardReveal": {
      // Soft upward paper lift + subtle airy shimmer (~130ms)
      schedulePaperSwipe(
        ctx,
        voiceGain,
        now,
        { duration: 0.115, startFreq: 1150, endFreq: 2550, gain: 0.14 },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E5,
          startOffset: 0.02,
          duration: 0.095,
          attack: 0.008,
          gain: 0.05,
          type: "sine",
          filterFreq: 1800,
        },
        nodes
      );
      break;
    }

    case "ratingAgain": {
      // Soft neutral low step in D family (D4 -> C#4, ~180ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D4,
          endFreq: NOTE.Cs4,
          startOffset: 0,
          duration: 0.18,
          attack: 0.01,
          gain: 0.2,
          type: "sine",
          filterFreq: 950,
        },
        nodes
      );
      break;
    }

    case "ratingHard": {
      // Muted single warm note (E4, ~180ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E4,
          startOffset: 0,
          duration: 0.18,
          attack: 0.009,
          gain: 0.2,
          type: "triangle",
          filterFreq: 1100,
        },
        nodes
      );
      break;
    }

    case "ratingGood": {
      // Warm double chime (F#4 -> A4, ~250ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs4, startOffset: 0, duration: 0.14, gain: 0.19, brightness: 1850 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0.07, duration: 0.19, gain: 0.21, brightness: 2050 },
        nodes
      );
      break;
    }

    case "ratingEasy": {
      // Brighter ascending 3-note chime (A4 -> D5 -> F#5, ~350ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.13, gain: 0.16, brightness: 2100 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0.06, duration: 0.16, gain: 0.19, brightness: 2350 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.12, duration: 0.22, gain: 0.21, brightness: 2650 },
        nodes
      );
      break;
    }

    case "quizComplete": {
      // Elegant harmonic progression (D5 -> F#5 -> A5 + warm D4 foundation, ~800ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D4,
          startOffset: 0,
          duration: 0.72,
          attack: 0.02,
          gain: 0.12,
          type: "sine",
          filterFreq: 1000,
        },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0, duration: 0.34, gain: 0.17, brightness: 2200 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.13, duration: 0.42, gain: 0.19, brightness: 2450 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.26, duration: 0.54, gain: 0.2, brightness: 2600 },
        nodes
      );
      break;
    }

    case "perfectScore": {
      // Signature completion chime (richer D5 -> F#5 -> A5 -> D6 with warm fifth bed, ~1000ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.D4,
          startOffset: 0,
          duration: 0.92,
          attack: 0.025,
          gain: 0.12,
          type: "sine",
          filterFreq: 1100,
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
          gain: 0.09,
          type: "sine",
          filterFreq: 1500,
        },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0, duration: 0.35, gain: 0.17, brightness: 2300 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.11, duration: 0.42, gain: 0.18, brightness: 2500 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A5, startOffset: 0.22, duration: 0.5, gain: 0.19, brightness: 2650 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D6, startOffset: 0.35, duration: 0.64, gain: 0.16, brightness: 2800 },
        nodes
      );
      break;
    }

    case "sessionComplete": {
      // Warm resolving 3-note flashcard session chime (A4 -> D5 -> F#5, ~720ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.28, gain: 0.17, brightness: 1950 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D5, startOffset: 0.12, duration: 0.36, gain: 0.19, brightness: 2250 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs5, startOffset: 0.24, duration: 0.48, gain: 0.19, brightness: 2450 },
        nodes
      );
      break;
    }

    case "timerWarning": {
      // Soft double pulse (A4 twice, ~320ms, calm & unmistakable)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A4,
          startOffset: 0,
          duration: 0.13,
          attack: 0.01,
          gain: 0.21,
          type: "sine",
          filterFreq: 1600,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.A4,
          startOffset: 0.155,
          duration: 0.17,
          attack: 0.01,
          gain: 0.22,
          type: "sine",
          filterFreq: 1600,
        },
        nodes
      );
      break;
    }

    case "timeExpired": {
      // Clear gentle descending bell resolution (A4 -> F#4 -> D4, ~650ms)
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.A4, startOffset: 0, duration: 0.22, gain: 0.2, brightness: 1750 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.Fs4, startOffset: 0.17, duration: 0.24, gain: 0.19, brightness: 1600 },
        nodes
      );
      scheduleBellNote(
        ctx,
        voiceGain,
        now,
        { freq: NOTE.D4, startOffset: 0.34, duration: 0.34, gain: 0.21, brightness: 1400 },
        nodes
      );
      break;
    }

    case "success": {
      // Soft confirmation pop (F#5 -> A5 quick warm glide, ~150ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Fs5,
          endFreq: NOTE.A5,
          startOffset: 0,
          duration: 0.15,
          attack: 0.006,
          gain: 0.17,
          type: "sine",
          filterFreq: 2200,
        },
        nodes
      );
      break;
    }

    case "error": {
      // Gentle low notification (C#4 -> B3, ~200ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.Cs4,
          startOffset: 0,
          duration: 0.1,
          attack: 0.009,
          gain: 0.19,
          type: "sine",
          filterFreq: 850,
        },
        nodes
      );
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.B3,
          startOffset: 0.08,
          duration: 0.13,
          attack: 0.01,
          gain: 0.18,
          type: "sine",
          filterFreq: 780,
        },
        nodes
      );
      break;
    }

    case "warning": {
      // Calm attentive pulse (E4 -> Fs4 soft muted interval, ~240ms)
      scheduleTone(
        ctx,
        voiceGain,
        now,
        {
          freq: NOTE.E4,
          startOffset: 0,
          duration: 0.11,
          attack: 0.01,
          gain: 0.18,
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
          freq: NOTE.E4,
          startOffset: 0.125,
          duration: 0.12,
          attack: 0.01,
          gain: 0.17,
          type: "sine",
          filterFreq: 1300,
        },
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
        voiceGain.gain.setTargetAtTime(0.0001, stopAt, 0.015);
        for (const node of nodes) {
          try {
            node.stop(stopAt + 0.06);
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
