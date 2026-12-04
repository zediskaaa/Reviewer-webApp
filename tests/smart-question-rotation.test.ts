import { beforeEach, describe, expect, it } from "vitest";
import type { QuestionType } from "@/types/database";
import type { MistakeEntry, QuestionAnswerHistoryEntry } from "@/types/storage";
import {
  computeCatalogPoolCoverage,
  computeExactPoolCoverage,
  getDefaultSelectionMode,
  selectRotatedQuestions,
  type RotationCandidate,
} from "@/lib/quiz/rotation";
import {
  exportLocalStudyData,
  getQuestionHistory,
  importLocalStudyData,
  recordQuestionAnswers,
  resetLocalStudyProgress,
} from "@/lib/storage/local-store";

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function buildCandidates(
  count: number,
  options?: {
    topics?: string[];
    types?: QuestionType[];
  }
): RotationCandidate[] {
  const topics = options?.topics ?? ["topic-1", "topic-2", "topic-3", "topic-4"];
  const types = options?.types ?? [
    "multiple_choice",
    "identification",
    "true_or_false",
  ];
  return Array.from({ length: count }, (_, idx) => ({
    id: `q-${String(idx + 1).padStart(4, "0")}`,
    topic_id: topics[idx % topics.length]!,
    type: types[idx % types.length]!,
    created_at: new Date(1_700_000_000_000 + idx * 1000).toISOString(),
  }));
}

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

describe("Smart Question Rotation strategies & scalability", () => {
  it("selects Unseen first as default for Practice and Randomized for Exam", () => {
    expect(getDefaultSelectionMode("practice")).toBe("unseen_first");
    expect(getDefaultSelectionMode("exam")).toBe("randomized");
  });

  it("handles edge-case bank sizes (0, 1, 50, 100, 250, 500, 1,200) cleanly with 100-question session cap and zero duplicates", () => {
    const sizes = [0, 1, 50, 100, 250, 500, 1200];
    const modes = [
      "randomized",
      "unseen_first",
      "mistakes_first",
      "balanced_coverage",
    ] as const;

    for (const size of sizes) {
      const pool = buildCandidates(size);
      for (const mode of modes) {
        const result = selectRotatedQuestions(pool, {
          mode,
          requestedCount: 100,
          rng: createSeededRng(42 + size),
        });

        const expectedLen = Math.min(100, size);
        expect(result.selected).toHaveLength(expectedLen);
        expect(new Set(result.selected.map((q) => q.id)).size).toBe(expectedLen);
      }
    }
  });

  it("rotates cleanly across a 250-question bank in Unseen first mode (100 -> 100 -> 50 unseen + 50 least-recent)", () => {
    const pool = buildCandidates(250);
    const history: Record<string, QuestionAnswerHistoryEntry> = {};

    // Session 1: 100 unseen
    const s1 = selectRotatedQuestions(pool, {
      mode: "unseen_first",
      requestedCount: 100,
      questionHistory: history,
      rng: createSeededRng(101),
    });
    expect(s1.selected).toHaveLength(100);
    expect(s1.counts.unseenPicked).toBe(100);
    const s1Ids = new Set(s1.selected.map((q) => q.id));

    for (const q of s1.selected) {
      history[q.id] = {
        topicId: q.topic_id,
        subjectId: "subj-1",
        attempts: 1,
        correctCount: 1,
        incorrectCount: 0,
        lastAnsweredAt: 1_700_000_000_000,
        lastOutcome: "correct",
      };
    }

    // Session 2: 100 distinct unseen
    const s2 = selectRotatedQuestions(pool, {
      mode: "unseen_first",
      requestedCount: 100,
      questionHistory: history,
      rng: createSeededRng(202),
    });
    expect(s2.selected).toHaveLength(100);
    expect(s2.counts.unseenPicked).toBe(100);
    for (const q of s2.selected) {
      expect(s1Ids.has(q.id)).toBe(false);
      history[q.id] = {
        topicId: q.topic_id,
        subjectId: "subj-1",
        attempts: 1,
        correctCount: 1,
        incorrectCount: 0,
        lastAnsweredAt: 1_700_003_600_000, // 1 hour later
        lastOutcome: "correct",
      };
    }

    // Session 3: remaining 50 unseen + 50 least-recently-reviewed (from Session 1!)
    const s3 = selectRotatedQuestions(pool, {
      mode: "unseen_first",
      requestedCount: 100,
      questionHistory: history,
      rng: createSeededRng(303),
    });
    expect(s3.selected).toHaveLength(100);
    expect(s3.counts.unseenPicked).toBe(50);
    expect(s3.counts.seenPicked).toBe(50);
    expect(new Set(s3.selected.map((q) => q.id)).size).toBe(100);

    // Every backfill question in Session 3 must come from the older Session 1 pool
    const backfill = s3.selected.slice(50);
    expect(backfill.every((q) => s1Ids.has(q.id))).toBe(true);

    // Mark remaining 50 unseen as answered -> all 250 covered, Session 4 still serves 100 without exclusion
    for (const q of s3.selected) {
      history[q.id] = {
        topicId: q.topic_id,
        subjectId: "subj-1",
        attempts: (history[q.id]?.attempts ?? 0) + 1,
        correctCount: (history[q.id]?.correctCount ?? 0) + 1,
        incorrectCount: 0,
        lastAnsweredAt: 1_700_007_200_000,
        lastOutcome: "correct",
      };
    }

    const s4 = selectRotatedQuestions(pool, {
      mode: "unseen_first",
      requestedCount: 100,
      questionHistory: history,
      rng: createSeededRng(404),
    });
    expect(s4.selected).toHaveLength(100);
    expect(s4.counts.unseenPicked).toBe(0);
    expect(new Set(s4.selected.map((q) => q.id)).size).toBe(100);

    // Newly created question becomes unseen immediately
    const extendedPool: RotationCandidate[] = [
      ...pool,
      { id: "q-new-1", topic_id: "topic-1", type: "multiple_choice" },
    ];
    const s5 = selectRotatedQuestions(extendedPool, {
      mode: "unseen_first",
      requestedCount: 10,
      questionHistory: history,
      rng: createSeededRng(505),
    });
    expect(s5.selected[0]?.id).toBe("q-new-1");
  });

  it("prioritizes unresolved & repeatedly incorrect questions in Mistakes first mode and backfills with unseen then seen", () => {
    const pool = buildCandidates(30);
    const mistakes: MistakeEntry[] = [
      {
        questionId: "q-0005",
        topicId: "topic-1",
        subjectId: "subj-1",
        wrongCount: 4,
        lastMissedAt: 1_700_001_000_000,
        status: "needs_review",
      },
      {
        questionId: "q-0010",
        topicId: "topic-2",
        subjectId: "subj-1",
        wrongCount: 1,
        lastMissedAt: 1_700_002_000_000,
        status: "reviewing",
      },
      // Deleted question ID should be safely ignored
      {
        questionId: "q-deleted-999",
        topicId: "topic-1",
        subjectId: "subj-1",
        wrongCount: 9,
        lastMissedAt: 1_700_003_000_000,
        status: "needs_review",
      },
    ];
    const history: Record<string, QuestionAnswerHistoryEntry> = {
      "q-0001": {
        topicId: "topic-1",
        subjectId: "subj-1",
        attempts: 2,
        correctCount: 2,
        incorrectCount: 0,
        lastAnsweredAt: 1_700_000_000_000,
        lastOutcome: "correct",
      },
    };

    const result = selectRotatedQuestions(pool, {
      mode: "mistakes_first",
      requestedCount: 10,
      questionHistory: history,
      mistakes,
      rng: createSeededRng(77),
    });

    expect(result.selected).toHaveLength(10);
    // Repeated unresolved mistake ranks strictly #1, followed by reviewing mistake #2
    expect(result.selected[0]?.id).toBe("q-0005");
    expect(result.selected[1]?.id).toBe("q-0010");
    // Deleted question never appears
    expect(result.selected.some((q) => q.id === "q-deleted-999")).toBe(false);
    // Remaining 8 slots come from unseen pool (not already-correct q-0001)
    expect(result.selected.some((q) => q.id === "q-0001")).toBe(false);
    expect(result.counts.mistakesPicked).toBe(2);
    expect(result.counts.unseenPicked).toBe(8);
  });

  it("distributes evenly across uneven topic pools in Balanced coverage and redistributes unused quota", () => {
    const unevenPool: RotationCandidate[] = [
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `a-${i + 1}`,
        topic_id: "topic-small",
        type: "multiple_choice" as const,
      })),
      ...Array.from({ length: 60 }, (_, i) => ({
        id: `b-${i + 1}`,
        topic_id: "topic-medium",
        type: "multiple_choice" as const,
      })),
      ...Array.from({ length: 120 }, (_, i) => ({
        id: `c-${i + 1}`,
        topic_id: "topic-large",
        type: "multiple_choice" as const,
      })),
    ];

    const result = selectRotatedQuestions(unevenPool, {
      mode: "balanced_coverage",
      requestedCount: 100,
      rng: createSeededRng(88),
    });

    const countByTopic = new Map<string, number>();
    for (const q of result.selected) {
      countByTopic.set(q.topic_id, (countByTopic.get(q.topic_id) ?? 0) + 1);
    }

    expect(result.selected).toHaveLength(100);
    // Smaller topic gets all 8 questions; unused quota redistributes evenly 46 / 46
    expect(countByTopic.get("topic-small")).toBe(8);
    expect(countByTopic.get("topic-medium")).toBe(46);
    expect(countByTopic.get("topic-large")).toBe(46);

    // Single-topic graceful fallback
    const singleTopicPool = unevenPool.filter(
      (q) => q.topic_id === "topic-small"
    );
    const singleResult = selectRotatedQuestions(singleTopicPool, {
      mode: "balanced_coverage",
      requestedCount: 20,
      rng: createSeededRng(89),
    });
    expect(singleResult.selected).toHaveLength(8);
  });

  it("strictly respects topic & question-type filters and computes accurate coverage ignoring deleted IDs", () => {
    const pool = buildCandidates(60, {
      topics: ["t-1", "t-2"],
      types: ["multiple_choice", "identification"],
    });
    const history: Record<string, QuestionAnswerHistoryEntry> = {
      "q-0001": {
        topicId: "t-1",
        subjectId: "s-1",
        attempts: 1,
        correctCount: 1,
        incorrectCount: 0,
        lastAnsweredAt: 1_700_000_000_000,
        lastOutcome: "correct",
      },
      "q-stale-deleted": {
        topicId: "t-1",
        subjectId: "s-1",
        attempts: 3,
        correctCount: 2,
        incorrectCount: 1,
        lastAnsweredAt: 1_700_000_000_000,
        lastOutcome: "incorrect",
      },
    };

    const filtered = selectRotatedQuestions(pool, {
      mode: "unseen_first",
      requestedCount: 50,
      topicIds: ["t-1"],
      questionTypes: ["multiple_choice"],
      questionHistory: history,
      rng: createSeededRng(91),
    });

    expect(filtered.selected.every((q) => q.topic_id === "t-1")).toBe(true);
    expect(filtered.selected.every((q) => q.type === "multiple_choice")).toBe(
      true
    );

    const exactCoverage = computeExactPoolCoverage(
      pool.filter((q) => q.topic_id === "t-1" && q.type === "multiple_choice"),
      { questionHistory: history, mistakes: [] }
    );
    expect(exactCoverage.reviewed).toBe(1);
    expect(exactCoverage.unseen).toBe(exactCoverage.total - 1);

    // Catalog coverage clamps safely per topic even if stale IDs exist
    const catalogCoverage = computeCatalogPoolCoverage({
      topicIds: ["t-1"],
      questionCountByTopic: new Map([["t-1", 1]]),
      questionHistory: history,
      mistakes: [],
    });
    expect(catalogCoverage.reviewed).toBe(1);
    expect(catalogCoverage.unseen).toBe(0);
    expect(catalogCoverage.percentage).toBe(100);
  });
});

describe("User-scoped per-question answer history persistence", () => {
  const USER_A = "00000000-0000-4000-8000-0000000000a1";
  const USER_B = "00000000-0000-4000-8000-0000000000b2";
  const TOPIC_1 = "22222222-2222-4222-8222-222222222101";
  const SUBJ_1 = "11111111-1111-4111-8111-111111111101";
  const Q_1 = "44444444-4444-4444-8444-444444444101";

  beforeEach(() => {
    const storage = createMemoryStorage();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: storage,
        dispatchEvent: () => true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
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

  it("isolates questionHistory per user and preserves it through export/import/reset", () => {
    recordQuestionAnswers(
      USER_A,
      [{ questionId: Q_1, topicId: TOPIC_1, subjectId: SUBJ_1, isCorrect: false }],
      1_700_000_000_000
    );
    recordQuestionAnswers(
      USER_A,
      [{ questionId: Q_1, topicId: TOPIC_1, subjectId: SUBJ_1, isCorrect: true }],
      1_700_005_000_000
    );

    const histA = getQuestionHistory(USER_A);
    const histB = getQuestionHistory(USER_B);

    expect(histA[Q_1]).toEqual({
      topicId: TOPIC_1,
      subjectId: SUBJ_1,
      attempts: 2,
      correctCount: 1,
      incorrectCount: 1,
      lastAnsweredAt: 1_700_005_000_000,
      lastOutcome: "correct",
    });
    expect(Object.keys(histB)).toHaveLength(0);

    const exported = JSON.stringify(exportLocalStudyData(USER_A));
    resetLocalStudyProgress(USER_A);
    expect(Object.keys(getQuestionHistory(USER_A))).toHaveLength(0);

    const imported = importLocalStudyData(USER_A, exported);
    expect(imported.ok).toBe(true);
    expect(getQuestionHistory(USER_A)[Q_1]?.attempts).toBe(2);
  });
});
