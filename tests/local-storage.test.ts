import { beforeEach, describe, expect, it } from "vitest";
import {
  appendQuizHistory,
  applyImportedLocalStudyData,
  clearBookmarkedQuestions,
  clearBookmarkedReviewers,
  clearMistakes,
  clearQuizHistory,
  exportLocalStudyData,
  getBookmarkedQuestions,
  getBookmarkedReviewers,
  getMistakes,
  getQuizHistory,
  getQuizReport,
  getQuizReports,
  getUserStorageKeys,
  importLocalStudyData,
  MAX_QUIZ_HISTORY,
  MAX_QUIZ_REPORTS,
  parseLocalStudyImport,
  recordMistakes,
  removeMistake,
  resetLocalStudyProgress,
  saveQuizReport,
  toggleQuestionBookmark,
  toggleReviewerBookmark,
} from "@/lib/storage/local-store";
import { evaluateQuizSession, generateQuizSession } from "@/lib/quiz/engine";
import type { QuestionRecord } from "@/types/database";

const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

beforeEach(() => {
  const storage = createMemoryStorage();
  const listeners = new Map<string, Set<EventListener>>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: storage,
      dispatchEvent: () => true,
      addEventListener: (type: string, fn: EventListener) => {
        const set = listeners.get(type) ?? new Set();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      },
    },
  });
  Object.defineProperty(globalThis, "CustomEvent", {
    configurable: true,
    value: class CustomEvent {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
  });
});

describe("User-namespaced LocalStorage study persistence", () => {
  it("isolates bookmarks, mistakes, and resets strictly per userId", () => {
    const qId = "44444444-4444-4444-8444-444444444101";
    const tId = "22222222-2222-4222-8222-222222222101";
    const sId = "11111111-1111-4111-8111-111111111101";

    toggleReviewerBookmark(USER_A, {
      reviewerId: "33333333-3333-4333-8333-333333333101",
      topicId: tId,
      subjectId: sId,
    });
    recordMistakes(USER_B, [{ questionId: qId, topicId: tId, subjectId: sId }]);

    expect(getBookmarkedReviewers(USER_A)).toHaveLength(1);
    expect(getBookmarkedReviewers(USER_B)).toHaveLength(0);
    expect(getMistakes(USER_A)).toHaveLength(0);
    expect(getMistakes(USER_B)).toHaveLength(1);

    resetLocalStudyProgress(USER_A);
    expect(getBookmarkedReviewers(USER_A)).toHaveLength(0);
    // User B data remains untouched
    expect(getMistakes(USER_B)).toHaveLength(1);
  });

  it("deduplicates mistakes and increments wrongCount rather than creating copies", () => {
    const qId = "44444444-4444-4444-8444-444444444101";
    const tId = "22222222-2222-4222-8222-222222222101";
    const sId = "11111111-1111-4111-8111-111111111101";

    recordMistakes(USER_A, [{ questionId: qId, topicId: tId, subjectId: sId }]);
    recordMistakes(USER_A, [{ questionId: qId, topicId: tId, subjectId: sId }]);

    const mistakes = getMistakes(USER_A);
    expect(mistakes).toHaveLength(1);
    expect(mistakes[0]?.wrongCount).toBe(2);

    removeMistake(USER_A, qId);
    expect(getMistakes(USER_A)).toHaveLength(0);
  });

  it("caps quiz history at MAX_QUIZ_HISTORY entries", () => {
    for (let i = 0; i < MAX_QUIZ_HISTORY + 10; i++) {
      appendQuizHistory(USER_A, {
        id: `attempt-${i}`,
        completedAt: 1700000000000 + i,
        mode: "practice",
        subjectLabel: "Biology",
        totalQuestions: 10,
        correctCount: 8,
        incorrectCount: 2,
        unansweredCount: 0,
        percentage: 80,
        durationSeconds: 120,
        incorrectQuestionIds: [],
      });
    }
    expect(getQuizHistory(USER_A)).toHaveLength(MAX_QUIZ_HISTORY);
    expect(getQuizHistory(USER_A)[0]?.id).toBe(
      `attempt-${MAX_QUIZ_HISTORY + 9}`
    );
  });

  it("recovers gracefully from corrupted LocalStorage JSON", () => {
    const mistakeKey = getUserStorageKeys(USER_A).mistakes;
    window.localStorage.setItem(mistakeKey, "{corrupted-json");
    expect(getMistakes(USER_A)).toEqual([]);
    expect(window.localStorage.getItem(mistakeKey)).toBeNull();
  });

  it("validates and restores exported local study data and rejects invalid payloads", () => {
    toggleReviewerBookmark(USER_A, {
      reviewerId: "33333333-3333-4333-8333-333333333101",
      topicId: "22222222-2222-4222-8222-222222222101",
      subjectId: "11111111-1111-4111-8111-111111111101",
    });
    const exported = JSON.stringify(exportLocalStudyData(USER_A));

    resetLocalStudyProgress(USER_A);
    expect(getBookmarkedReviewers(USER_A)).toHaveLength(0);

    const restored = importLocalStudyData(USER_A, exported);
    expect(restored.ok).toBe(true);
    expect(getBookmarkedReviewers(USER_A)).toHaveLength(1);

    const bad = importLocalStudyData(USER_A, '{"schemaVersion": 99}');
    expect(bad.ok).toBe(false);

    clearMistakes(USER_A);
    expect(getMistakes(USER_A)).toEqual([]);
  });

  it("supports bulk clearing bookmarks, quiz history, and two-step import confirmation without mutating on preview", () => {
    toggleReviewerBookmark(USER_A, {
      reviewerId: "33333333-3333-4333-8333-333333333101",
      topicId: "22222222-2222-4222-8222-222222222101",
      subjectId: "11111111-1111-4111-8111-111111111101",
    });
    toggleQuestionBookmark(USER_A, {
      questionId: "44444444-4444-4444-8444-444444444101",
      topicId: "22222222-2222-4222-8222-222222222101",
      subjectId: "11111111-1111-4111-8111-111111111101",
    });
    appendQuizHistory(USER_A, {
      id: "attempt-clear-test",
      completedAt: 1700000000000,
      mode: "exam",
      subjectLabel: "Biology",
      totalQuestions: 5,
      correctCount: 5,
      incorrectCount: 0,
      unansweredCount: 0,
      percentage: 100,
      durationSeconds: 90,
      incorrectQuestionIds: [],
    });

    const backupJson = JSON.stringify(exportLocalStudyData(USER_A));

    clearBookmarkedReviewers(USER_A);
    clearBookmarkedQuestions(USER_A);
    clearQuizHistory(USER_A);
    expect(getBookmarkedReviewers(USER_A)).toHaveLength(0);
    expect(getBookmarkedQuestions(USER_A)).toHaveLength(0);
    expect(getQuizHistory(USER_A)).toHaveLength(0);

    // Previewing a backup must NOT mutate current LocalStorage until explicitly confirmed
    const preview = parseLocalStudyImport(backupJson);
    expect(preview.ok).toBe(true);
    expect(getBookmarkedReviewers(USER_A)).toHaveLength(0);

    if (preview.ok) {
      applyImportedLocalStudyData(USER_A, preview.data);
    }
    expect(getBookmarkedReviewers(USER_A)).toHaveLength(1);
    expect(getBookmarkedQuestions(USER_A)).toHaveLength(1);
    expect(getQuizHistory(USER_A)).toHaveLength(1);
  });
});

describe("saved quiz reports for reviewing recent sessions", () => {
  const question: QuestionRecord = {
    id: "q-1",
    user_id: USER_A,
    topic_id: "22222222-2222-4222-8222-222222222101",
    type: "multiple_choice",
    question: "Which layer handles retransmission?",
    question_json: null,
    choices: [
      { id: "a", text: "Transport" },
      { id: "b", text: "Physical" },
    ],
    answer: { correctChoiceId: "a" },
    explanation: null,
    explanation_json: null,
    tags: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  } as unknown as QuestionRecord;

  function makeReport(label: string) {
    const session = generateQuizSession(
      [question],
      {
        subjectId: "all",
        topicIds: [],
        questionTypes: ["multiple_choice"],
        questionCount: 1,
        randomizeOrder: false,
        shuffleChoices: false,
        timeLimitMinutes: null,
        mode: "exam",
      },
      { sourceLabel: label }
    );
    session.answers["q-1"] = { type: "multiple_choice", choiceId: "b" };
    return evaluateQuizSession(session, label);
  }

  it("saves a finished report so its history entry can be reopened", () => {
    const report = makeReport("Networking");
    appendQuizHistory(USER_A, report.summary);
    saveQuizReport(USER_A, report);

    const history = getQuizHistory(USER_A);
    expect(history[0]?.id).toBe(report.summary.id);
    const reopened = getQuizReport(USER_A, history[0]!.id);
    expect(reopened?.summary.id).toBe(report.summary.id);
    expect(reopened?.answers["q-1"]).toEqual({
      type: "multiple_choice",
      choiceId: "b",
    });
  });

  it("keeps only the most recent reports and clears them with the history", () => {
    for (let i = 0; i < MAX_QUIZ_REPORTS + 3; i += 1) {
      const report = makeReport(`Run ${i}`);
      appendQuizHistory(USER_A, report.summary);
      saveQuizReport(USER_A, report);
    }
    expect(getQuizReports(USER_A)).toHaveLength(MAX_QUIZ_REPORTS);

    clearQuizHistory(USER_A);
    expect(getQuizReports(USER_A)).toHaveLength(0);
  });
});
