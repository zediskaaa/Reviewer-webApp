import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SoundEngine,
  SOUND_SPECS,
  volumePercentToGain,
  type SoundEvent,
} from "@/lib/audio/sound-engine";
import { synthesizeSoundEvent } from "@/lib/audio/synthesizer";
import {
  DEFAULT_SOUND_PREFERENCES,
  exportLocalStudyData,
  getSoundPreferences,
  importLocalStudyData,
  resetSoundPreferences,
  setSoundPreferences,
} from "@/lib/storage/local-store";
import { checkQuestionAnswer, classifyAnswerFeedback } from "@/lib/quiz/checker";
import type {
  EnumerationQuestion,
  MatchingQuestion,
  ModifiedTrueOrFalseQuestion,
} from "@/types/database";

function createMockAudioParam() {
  return {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
}

function createMockAudioContext(initialState: AudioContextState = "running") {
  let state: AudioContextState = initialState;
  const oscillatorsCreated: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
  const bufferSourcesCreated: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];

  const ctx = {
    get state() {
      return state;
    },
    sampleRate: 48000,
    currentTime: 1.0,
    destination: { connect: vi.fn() },
    resume: vi.fn(async () => {
      state = "running";
    }),
    suspend: vi.fn(async () => {
      state = "suspended";
    }),
    createGain: vi.fn(() => ({
      gain: createMockAudioParam(),
      connect: vi.fn(),
    })),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: createMockAudioParam(),
      knee: createMockAudioParam(),
      ratio: createMockAudioParam(),
      attack: createMockAudioParam(),
      release: createMockAudioParam(),
      connect: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: "lowpass",
      frequency: createMockAudioParam(),
      Q: createMockAudioParam(),
      gain: createMockAudioParam(),
      connect: vi.fn(),
    })),
    createOscillator: vi.fn(() => {
      const osc = {
        type: "sine",
        frequency: createMockAudioParam(),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillatorsCreated.push(osc);
      return osc;
    }),
    createBuffer: vi.fn((_ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      bufferSourcesCreated.push(src);
      return src;
    }),
    _setState(next: AudioContextState) {
      state = next;
    },
    _oscillatorsCreated: oscillatorsCreated,
    _bufferSourcesCreated: bufferSourcesCreated,
  };

  return ctx as unknown as AudioContext & {
    _setState: (next: AudioContextState) => void;
    _oscillatorsCreated: typeof oscillatorsCreated;
    _bufferSourcesCreated: typeof bufferSourcesCreated;
    resume: ReturnType<typeof vi.fn>;
    suspend: ReturnType<typeof vi.fn>;
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe("Sound preferences persistence and isolation", () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage,
      dispatchEvent: vi.fn(),
    });
  });

  it("uses audible defaults, persists per user, clamps invalid values, and restores defaults", () => {
    const userA = "11111111-1111-4111-8111-111111111111";
    const userB = "22222222-2222-4222-8222-222222222222";

    expect(getSoundPreferences(userA)).toEqual(DEFAULT_SOUND_PREFERENCES);
    expect(DEFAULT_SOUND_PREFERENCES.volume).toBe(75);
    expect(DEFAULT_SOUND_PREFERENCES.startupSound).toBe(true);
    expect(DEFAULT_SOUND_PREFERENCES.studyFeedback).toBe(true);
    expect(DEFAULT_SOUND_PREFERENCES.interfaceSounds).toBe(true);
    expect(DEFAULT_SOUND_PREFERENCES.cardTransitions).toBe(true);
    expect(DEFAULT_SOUND_PREFERENCES.timerWarnings).toBe(true);

    setSoundPreferences(userA, {
      enabled: false,
      volume: 140, // clamped to 100
      startupSound: false,
      studyFeedback: true,
      interfaceSounds: true,
      cardTransitions: true,
      timerWarnings: false,
    });

    expect(getSoundPreferences(userA)).toEqual({
      enabled: false,
      volume: 100,
      startupSound: false,
      studyFeedback: true,
      interfaceSounds: true,
      cardTransitions: true,
      timerWarnings: false,
    });

    // User B stays isolated with defaults
    expect(getSoundPreferences(userB)).toEqual(DEFAULT_SOUND_PREFERENCES);

    // Export / import preserves sound preferences
    const exported = JSON.stringify(exportLocalStudyData(userA));
    const imported = importLocalStudyData(userB, exported);
    expect(imported.ok).toBe(true);
    expect(getSoundPreferences(userB)).toEqual(getSoundPreferences(userA));

    // Restore defaults
    resetSoundPreferences(userA);
    expect(getSoundPreferences(userA)).toEqual(DEFAULT_SOUND_PREFERENCES);
  });
});

describe("SoundEngine playback, autoplay, deduplication, priority, and fault tolerance", () => {
  it("maps 0–100 volume slider to a clearly audible perceptual gain curve", () => {
    expect(volumePercentToGain(0)).toBe(0);
    expect(volumePercentToGain(75)).toBeGreaterThan(0.7);
    expect(volumePercentToGain(75)).toBeLessThan(0.95);
    expect(volumePercentToGain(100)).toBeCloseTo(1.15, 3);
    expect(volumePercentToGain(75)).toBeGreaterThan(volumePercentToGain(50));
    expect(volumePercentToGain(-10)).toBe(0);
    expect(volumePercentToGain(200)).toBeCloseTo(1.15, 3);
  });

  it("enforces autoplay unlock, mute immediate stopAll, category toggles, startupSound, and preview bypass", () => {
    let clock = 10_000;
    const mockCtx = createMockAudioContext("running");
    const stopSpies: Array<ReturnType<typeof vi.fn>> = [];
    const synthSpy = vi.fn(() => {
      const stop = vi.fn();
      stopSpies.push(stop);
      return { stop };
    });
    const engine = new SoundEngine({
      createAudioContext: () => mockCtx,
      now: () => clock,
      synthesize: synthSpy,
    });

    // Before user gesture unlock, ordinary playback is blocked
    expect(engine.play("correct")).toBe(false);
    expect(synthSpy).not.toHaveBeenCalled();

    // Startup intro with allowBeforeGesture plays ONLY when AudioContext starts running
    expect(
      engine.play("appIntro", {
        allowBeforeGesture: true,
        dedupeKey: "intro-test",
      })
    ).toBe(true);
    expect(synthSpy).toHaveBeenCalledTimes(1);

    // Suspended context before gesture MUST stay silent for startup intro (never queue burst)
    const suspendedCtx = createMockAudioContext("suspended");
    const suspendedSynth = vi.fn(() => ({ stop: vi.fn() }));
    const suspendedEngine = new SoundEngine({
      createAudioContext: () => suspendedCtx,
      now: () => clock,
      synthesize: suspendedSynth,
    });
    expect(
      suspendedEngine.play("appIntro", { allowBeforeGesture: true })
    ).toBe(false);
    expect(suspendedSynth).not.toHaveBeenCalled();

    // User interacts -> unlocks cleanly; default categories are ON for cohesive UX
    engine.unlockFromUserGesture();
    expect(engine.play("correct")).toBe(true);
    expect(engine.play("success")).toBe(true);
    expect(engine.play("cardFlip")).toBe(true);
    expect(synthSpy).toHaveBeenCalledTimes(4);

    // Turning off individual categories suppresses only those categories
    clock += 1000;
    engine.configure({
      ...DEFAULT_SOUND_PREFERENCES,
      startupSound: false,
      interfaceSounds: false,
      cardTransitions: false,
    });
    expect(engine.play("appIntro")).toBe(false);
    expect(engine.play("success")).toBe(false);
    expect(engine.play("cardFlip")).toBe(false);

    // Preview mode auditions any sound even if its category is OFF
    expect(engine.play("cardFlip", { isPreview: true })).toBe(true);
    expect(synthSpy).toHaveBeenCalledTimes(5);

    // Master mute immediately stops active voices & blocks non-preview playback
    clock += 100;
    engine.configure({ ...DEFAULT_SOUND_PREFERENCES, enabled: false });
    expect(stopSpies[stopSpies.length - 1]).toHaveBeenCalledTimes(1);
    expect(engine.play("correct")).toBe(false);
    expect(engine.play("timerWarning")).toBe(false);
  });

  it("prevents duplicate playback via cooldowns and dedupeKey", () => {
    let clock = 50_000;
    const mockCtx = createMockAudioContext("running");
    const synthSpy = vi.fn(() => ({ stop: vi.fn() }));
    const engine = new SoundEngine({
      createAudioContext: () => mockCtx,
      now: () => clock,
      synthesize: synthSpy,
    });
    engine.unlockFromUserGesture();

    // Rapid repeated click within cooldown (120ms for correct) is suppressed
    expect(engine.play("correct")).toBe(true);
    clock += 30;
    expect(engine.play("correct")).toBe(false);
    clock += 200;
    expect(engine.play("correct")).toBe(true);
    expect(synthSpy).toHaveBeenCalledTimes(2);

    // Deduplication key blocks Strict Mode double-fire even beyond normal cooldown
    clock += 500;
    expect(
      engine.play("timerWarning", {
        dedupeKey: "timer-60:session-1",
        dedupeWindowMs: 10_000,
      })
    ).toBe(true);
    clock += 2000;
    expect(
      engine.play("timerWarning", {
        dedupeKey: "timer-60:session-1",
        dedupeWindowMs: 10_000,
      })
    ).toBe(false);
    expect(synthSpy).toHaveBeenCalledTimes(3);
  });

  it("caps concurrent voices and prioritizes high-priority completion/warning sounds", () => {
    const clock = 100_000;
    const mockCtx = createMockAudioContext("running");
    const stopSpies: Array<ReturnType<typeof vi.fn>> = [];
    const engine = new SoundEngine({
      createAudioContext: () => mockCtx,
      now: () => clock,
      synthesize: () => {
        const stop = vi.fn();
        stopSpies.push(stop);
        return { stop };
      },
    });
    engine.configure({
      ...DEFAULT_SOUND_PREFERENCES,
      cardTransitions: true,
      interfaceSounds: true,
    });
    engine.unlockFromUserGesture();

    // Fill all 4 concurrent voice slots
    expect(engine.play("cardFlip")).toBe(true);
    expect(engine.play("cardReveal")).toBe(true);
    expect(engine.play("success")).toBe(true);
    expect(engine.play("correct")).toBe(true);
    expect(stopSpies).toHaveLength(4);

    // High-priority perfectScore evicts a low-priority voice cleanly
    expect(engine.play("perfectScore")).toBe(true);
    expect(stopSpies[0]).toHaveBeenCalledTimes(1);
    expect(stopSpies).toHaveLength(5);
  });

  it("handles suspended contexts, visibility transitions, and unsupported browsers safely", async () => {
    const mockCtx = createMockAudioContext("suspended");
    const synthSpy = vi.fn(() => ({ stop: vi.fn() }));
    const engine = new SoundEngine({
      createAudioContext: () => mockCtx,
      now: () => 200_000,
      synthesize: synthSpy,
    });

    engine.unlockFromUserGesture();
    expect(mockCtx.resume).toHaveBeenCalled();

    // Simulate mobile tab backgrounding & returning to foreground
    mockCtx._setState("running");
    engine.handleVisibilityChange("hidden");
    expect(mockCtx.suspend).toHaveBeenCalled();

    mockCtx._setState("suspended");
    engine.handleVisibilityChange("visible");
    expect(mockCtx.resume).toHaveBeenCalledTimes(2);

    // Unavailable Web Audio API never throws
    const unsupportedEngine = new SoundEngine({
      createAudioContext: () => null,
    });
    unsupportedEngine.unlockFromUserGesture();
    expect(() => unsupportedEngine.play("correct")).not.toThrow();
    expect(unsupportedEngine.play("correct")).toBe(false);
  });

  it("synthesizes every sound event in Folionz's complete sonic palette without errors", () => {
    const mockCtx = createMockAudioContext("running");
    const dest = mockCtx.destination;

    const allEvents = Object.keys(SOUND_SPECS) as SoundEvent[];
    expect(allEvents.length).toBe(30);
    expect(allEvents).toContain("appIntro");
    expect(allEvents).toContain("themeSwitch");
    expect(allEvents).toContain("navTap");
    expect(allEvents).toContain("memorizeWordReveal");
    expect(allEvents).toContain("memorizeLetterComplete");
    expect(allEvents).toContain("memorizeShuffle");
    expect(allEvents).toContain("sequencePickup");
    expect(allEvents).toContain("sequenceDrop");

    for (const evt of allEvents) {
      expect(() => {
        const handle = synthesizeSoundEvent(mockCtx, dest, evt);
        handle.stop();
      }).not.toThrow();
    }

    // Verified oscillators & cached pink-noise air-sweep buffers were scheduled
    expect(mockCtx._oscillatorsCreated.length).toBeGreaterThan(40);
    expect(mockCtx._bufferSourcesCreated.length).toBeGreaterThanOrEqual(4);
  });
});

describe("Partial answer evaluation classification", () => {
  const base = {
    id: "q1",
    user_id: "u1",
    topic_id: "t1",
    question: "Prompt",
    explanation: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };

  it("classifies enumeration, matching, and modified true/false partial answers accurately", () => {
    const enumQ: EnumerationQuestion = {
      ...base,
      type: "enumeration",
      choices: null,
      answer: {
        ordered: false,
        items: [{ accepted: ["DNA"] }, { accepted: ["RNA"] }],
      },
    };
    const enumAns = { type: "enumeration" as const, entries: ["DNA", "Wrong"] };
    const enumRes = checkQuestionAnswer(enumQ, enumAns);
    expect(classifyAnswerFeedback(enumQ, enumAns, enumRes)).toBe("partial");

    const matchQ: MatchingQuestion = {
      ...base,
      type: "matching",
      choices: {
        prompts: [
          { id: "p1", text: "Powerhouse" },
          { id: "p2", text: "Blueprint" },
        ],
        options: [
          { id: "o1", text: "Mitochondria" },
          { id: "o2", text: "Nucleus" },
        ],
      },
      answer: { pairs: { p1: "o1", p2: "o2" } },
    };
    const matchAns = {
      type: "matching" as const,
      pairs: { p1: "o1", p2: "o1" },
    };
    const matchRes = checkQuestionAnswer(matchQ, matchAns);
    expect(classifyAnswerFeedback(matchQ, matchAns, matchRes)).toBe("partial");

    const mtfQ: ModifiedTrueOrFalseQuestion = {
      ...base,
      type: "modified_true_or_false",
      choices: { underlinedTerm: "ribosome" },
      answer: { isTrue: false, acceptedCorrections: ["mitochondria"] },
    };
    const mtfAns = {
      type: "modified_true_or_false" as const,
      isTrue: false,
      correction: "lysosome",
    };
    const mtfRes = checkQuestionAnswer(mtfQ, mtfAns);
    expect(classifyAnswerFeedback(mtfQ, mtfAns, mtfRes)).toBe("partial");
  });
});
