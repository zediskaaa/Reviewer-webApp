import { describe, expect, it } from "vitest";
import {
  ACTIVE_IDLE_THRESHOLD_MS,
  MAX_ACTIVE_TICK_MS,
  advanceActiveElapsedMs,
  resolveCompletedDurationSeconds,
  resolveInitialElapsedSeconds,
} from "@/lib/quiz/duration";
import { evaluateQuizSession, generateQuizSession } from "@/lib/quiz/engine";
import { formatDuration, formatElapsedDuration } from "@/lib/utils";
import type { QuestionRecord } from "@/types/database";
import type { ActiveQuizSession, QuizConfig } from "@/types/quiz";

const sampleQuestion: QuestionRecord = {
  id: "q-1",
  topic_id: "topic-1",
  user_id: "user-1",
  type: "multiple_choice",
  question: "What does HTTP stand for?",
  choices: [
    { id: "a", text: "HyperText Transfer Protocol" },
    { id: "b", text: "High Transmission Text Path" },
  ],
  answer: { correctChoiceId: "a" },
  explanation: "HTTP stands for HyperText Transfer Protocol.",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const baseConfig: QuizConfig = {
  subjectId: "all",
  topicIds: [],
  questionTypes: ["multiple_choice"],
  questionCount: 1,
  randomizeOrder: false,
  shuffleChoices: false,
  timeLimitMinutes: null,
  mode: "practice",
};

describe("formatElapsedDuration", () => {
  it("formats zero, negative, and non-finite inputs safely", () => {
    expect(formatElapsedDuration(0)).toBe("0s");
    expect(formatElapsedDuration(-12)).toBe("0s");
    expect(formatElapsedDuration(Number.NaN)).toBe("0s");
    expect(formatElapsedDuration(Number.POSITIVE_INFINITY)).toBe("0s");
  });

  it("formats sub-minute durations with explicit seconds unit", () => {
    expect(formatElapsedDuration(1)).toBe("1s");
    expect(formatElapsedDuration(42)).toBe("42s");
    expect(formatElapsedDuration(59)).toBe("59s");
    expect(formatElapsedDuration(59.6)).toBe("1m");
  });

  it("formats minute durations with clear m/s units", () => {
    expect(formatElapsedDuration(60)).toBe("1m");
    expect(formatElapsedDuration(65)).toBe("1m 5s");
    expect(formatElapsedDuration(125)).toBe("2m 5s");
    expect(formatElapsedDuration(3599)).toBe("59m 59s");
  });

  it("rolls over to hours so large durations never appear as cryptic MM:SS like 215:54", () => {
    expect(formatElapsedDuration(3600)).toBe("1h");
    expect(formatElapsedDuration(3605)).toBe("1h 5s");
    expect(formatElapsedDuration(3660)).toBe("1h 1m");
    // 215m 54s = 12,954s
    expect(formatElapsedDuration(12_954)).toBe("3h 35m");
  });
});

describe("formatDuration (countdown clock)", () => {
  it("formats sub-hour countdowns as MM:SS and >= 1h countdowns as H:MM:SS", () => {
    expect(formatDuration(-5)).toBe("00:00");
    expect(formatDuration(Number.NaN)).toBe("00:00");
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(45)).toBe("00:45");
    expect(formatDuration(545)).toBe("09:05");
    expect(formatDuration(3599)).toBe("59:59");
    expect(formatDuration(3600)).toBe("1:00:00");
    expect(formatDuration(3665)).toBe("1:01:05");
    expect(formatDuration(12_954)).toBe("3:35:54");
  });
});

describe("active elapsed time tracking", () => {
  it("credits normal foreground seconds when visible and active", () => {
    const start = 1_700_000_000_000;
    const step1 = advanceActiveElapsedMs({
      elapsedMs: 0,
      lastTickAt: start,
      lastActivityAt: start,
      now: start + 1_000,
      isVisible: true,
    });
    expect(step1.elapsedMs).toBe(1_000);
    expect(step1.lastTickAt).toBe(start + 1_000);

    const step2 = advanceActiveElapsedMs({
      elapsedMs: step1.elapsedMs,
      lastTickAt: step1.lastTickAt,
      lastActivityAt: start,
      now: start + 2_000,
      isVisible: true,
    });
    expect(step2.elapsedMs).toBe(2_000);
  });

  it("pauses when tab is hidden or app is backgrounded", () => {
    const start = 1_700_000_000_000;
    const afterAway = advanceActiveElapsedMs({
      elapsedMs: 15_000,
      lastTickAt: start,
      lastActivityAt: start,
      now: start + 3 * 60 * 60 * 1_000,
      isVisible: false,
    });
    expect(afterAway.elapsedMs).toBe(15_000);
    expect(afterAway.lastTickAt).toBe(start + 3 * 60 * 60 * 1_000);
  });

  it("clamps single-tick OS sleep spikes even if visibility stayed visible", () => {
    const start = 1_700_000_000_000;
    const wakeAt = start + 10_000;
    const clamped = advanceActiveElapsedMs({
      elapsedMs: 10_000,
      lastTickAt: start,
      lastActivityAt: wakeAt - 500,
      now: wakeAt,
      isVisible: true,
    });
    expect(clamped.elapsedMs).toBe(10_000 + MAX_ACTIVE_TICK_MS);
  });

  it("pauses when the user is idle beyond ACTIVE_IDLE_THRESHOLD_MS", () => {
    const start = 1_700_000_000_000;
    const idleNow = start + ACTIVE_IDLE_THRESHOLD_MS + 10_000;
    const paused = advanceActiveElapsedMs({
      elapsedMs: 40_000,
      lastTickAt: idleNow - 1_000,
      lastActivityAt: start,
      now: idleNow,
      isVisible: true,
    });
    expect(paused.elapsedMs).toBe(40_000);
  });
});

describe("resolveInitialElapsedSeconds & evaluateQuizSession duration", () => {
  it("initializes new generated sessions with elapsedSeconds = 0", () => {
    const session = generateQuizSession([sampleQuestion], baseConfig);
    expect(session.elapsedSeconds).toBe(0);
    expect(resolveInitialElapsedSeconds(session)).toBe(0);
  });

  it("uses active elapsedSeconds instead of inflated wall-clock startedAt", () => {
    const fourHoursAgo = Date.now() - 4 * 60 * 60 * 1_000;
    const session: ActiveQuizSession = {
      id: "quiz-resumed",
      startedAt: fourHoursAgo,
      elapsedSeconds: 42,
      config: baseConfig,
      questions: [sampleQuestion],
      answers: {
        "q-1": { type: "multiple_choice", choiceId: "a" },
      },
      checkedIds: [],
      recordedHistoryIds: [],
      currentIndex: 0,
      remainingSeconds: null,
    };

    const report = evaluateQuizSession(session, "Networking");
    expect(report.summary.durationSeconds).toBe(42);
  });

  it("caps timed quiz duration to the configured time limit", () => {
    const timedConfig: QuizConfig = { ...baseConfig, timeLimitMinutes: 5 };
    const session: ActiveQuizSession = {
      id: "quiz-timed",
      startedAt: Date.now() - 2 * 60 * 60 * 1_000,
      elapsedSeconds: 900,
      config: timedConfig,
      questions: [sampleQuestion],
      answers: {},
      checkedIds: [],
      currentIndex: 0,
      remainingSeconds: 0,
    };

    expect(resolveCompletedDurationSeconds(session)).toBe(300);
    expect(resolveInitialElapsedSeconds(session)).toBe(300);
  });

  it("derives elapsed seconds from remainingSeconds for legacy timed sessions", () => {
    const timedConfig: QuizConfig = { ...baseConfig, timeLimitMinutes: 10 };
    const legacyTimedSession: ActiveQuizSession = {
      id: "quiz-legacy-timed",
      startedAt: Date.now() - 3 * 60 * 60 * 1_000,
      config: timedConfig,
      questions: [sampleQuestion],
      answers: {},
      checkedIds: [],
      currentIndex: 0,
      remainingSeconds: 480,
    };

    expect(resolveInitialElapsedSeconds(legacyTimedSession)).toBe(120);
    expect(resolveCompletedDurationSeconds(legacyTimedSession)).toBe(120);
  });

  it("resets stale legacy untimed sessions to 0 on resume and enforces 1s floor on submit", () => {
    const legacyUntimed: ActiveQuizSession = {
      id: "quiz-legacy-untimed",
      startedAt: Date.now() - 3 * 60 * 60 * 1_000,
      config: baseConfig,
      questions: [sampleQuestion],
      answers: {},
      checkedIds: [],
      currentIndex: 0,
      remainingSeconds: null,
    };

    expect(resolveInitialElapsedSeconds(legacyUntimed)).toBe(0);

    const instantSession: ActiveQuizSession = {
      ...legacyUntimed,
      elapsedSeconds: 0,
    };
    expect(resolveCompletedDurationSeconds(instantSession)).toBe(1);
  });
});
