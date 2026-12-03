import { beforeEach, describe, expect, it } from "vitest";
import {
  appendQuizHistory,
  clearMistakes,
  exportLocalStudyData,
  getBookmarkedReviewers,
  getMistakes,
  getQuizHistory,
  importLocalStudyData,
  MAX_QUIZ_HISTORY,
  recordMistakes,
  removeMistake,
  resetLocalStudyProgress,
  STORAGE_KEYS,
  toggleReviewerBookmark,
} from "@/lib/storage/local-store";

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

describe("LocalStorage study persistence", () => {
  it("deduplicates mistakes and increments wrongCount rather than creating copies", () => {
    const qId = "44444444-4444-4444-8444-444444444101";
    const tId = "22222222-2222-4222-8222-222222222101";
    const sId = "11111111-1111-4111-8111-111111111101";

    recordMistakes([{ questionId: qId, topicId: tId, subjectId: sId }]);
    recordMistakes([{ questionId: qId, topicId: tId, subjectId: sId }]);

    const mistakes = getMistakes();
    expect(mistakes).toHaveLength(1);
    expect(mistakes[0]?.wrongCount).toBe(2);

    removeMistake(qId);
    expect(getMistakes()).toHaveLength(0);
  });

  it("caps quiz history at MAX_QUIZ_HISTORY entries", () => {
    for (let i = 0; i < MAX_QUIZ_HISTORY + 10; i++) {
      appendQuizHistory({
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
    expect(getQuizHistory()).toHaveLength(MAX_QUIZ_HISTORY);
    expect(getQuizHistory()[0]?.id).toBe(`attempt-${MAX_QUIZ_HISTORY + 9}`);
  });

  it("recovers gracefully from corrupted LocalStorage JSON", () => {
    window.localStorage.setItem(STORAGE_KEYS.mistakes, "{corrupted-json");
    expect(getMistakes()).toEqual([]);
    expect(window.localStorage.getItem(STORAGE_KEYS.mistakes)).toBeNull();
  });

  it("validates and restores exported local study data and rejects invalid payloads", () => {
    toggleReviewerBookmark({
      reviewerId: "33333333-3333-4333-8333-333333333101",
      topicId: "22222222-2222-4222-8222-222222222101",
      subjectId: "11111111-1111-4111-8111-111111111101",
    });
    const exported = JSON.stringify(exportLocalStudyData());

    resetLocalStudyProgress();
    expect(getBookmarkedReviewers()).toHaveLength(0);

    const restored = importLocalStudyData(exported);
    expect(restored.ok).toBe(true);
    expect(getBookmarkedReviewers()).toHaveLength(1);

    const bad = importLocalStudyData('{"schemaVersion": 99}');
    expect(bad.ok).toBe(false);

    clearMistakes();
    expect(getMistakes()).toEqual([]);
  });
});
