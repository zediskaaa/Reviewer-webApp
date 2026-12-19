import { describe, expect, it } from "vitest";
import {
  DEFAULT_EASE_FACTOR,
  MIN_EASE_FACTOR,
  expandStudyItemsToReviewCards,
  formatIntervalLabel,
  isSrsCardDifficult,
  isSrsCardDue,
  isSrsCardNew,
  previewSrsIntervals,
  reviewSrsCard,
} from "@/lib/study/spaced-repetition";
import { parseQuestionRow, parseStudyItemRow } from "@/lib/validation/schemas";
import type { RawQuestionRow, StudyItemRecord } from "@/types/database";

const BASE_NOW = Date.UTC(2026, 0, 1, 12, 0, 0);

describe("client-side SM-2 spaced repetition", () => {
  it("progresses intervals accurately for Good ratings until mastered", () => {
    const r1 = reviewSrsCard(undefined, "good", BASE_NOW);
    expect(r1.repetitions).toBe(1);
    expect(r1.intervalDays).toBe(1);
    expect(r1.easeFactor).toBe(DEFAULT_EASE_FACTOR);
    expect(r1.mastery).toBe("review");

    const r2 = reviewSrsCard(r1, "good", r1.dueAt);
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBe(6);

    const r3 = reviewSrsCard(r2, "good", r2.dueAt);
    expect(r3.repetitions).toBe(3);
    expect(r3.intervalDays).toBe(15);
    expect(r3.mastery).toBe("review");

    const r4 = reviewSrsCard(r3, "good", r3.dueAt);
    expect(r4.intervalDays).toBeGreaterThanOrEqual(21);
    expect(r4.mastery).toBe("mastered");
  });

  it("handles Again lapses, resets repetitions, and enforces ease factor floor", () => {
    let state = reviewSrsCard(undefined, "good", BASE_NOW);
    for (let i = 0; i < 10; i += 1) {
      state = reviewSrsCard(state, "again", BASE_NOW + i * 60_000);
    }
    expect(state.repetitions).toBe(0);
    expect(state.lapses).toBe(10);
    expect(state.intervalDays).toBe(0);
    expect(state.easeFactor).toBe(MIN_EASE_FACTOR);
    expect(state.mastery).toBe("learning");
    expect(isSrsCardDifficult(state)).toBe(true);
  });

  it("computes shorter Hard and longer Easy intervals with readable previews", () => {
    const previews = previewSrsIntervals(undefined, BASE_NOW);
    expect(previews).toEqual({
      again: "10m",
      hard: "12h",
      good: "1d",
      easy: "4d",
    });

    const easy1 = reviewSrsCard(undefined, "easy", BASE_NOW);
    expect(easy1.intervalDays).toBe(4);
    expect(easy1.easeFactor).toBeGreaterThan(DEFAULT_EASE_FACTOR);
    expect(formatIntervalLabel(28)).toBe("4w");
  });

  it("classifies new, due, and difficult cards accurately", () => {
    expect(isSrsCardNew(undefined)).toBe(true);
    expect(isSrsCardDue(undefined, BASE_NOW)).toBe(true);
    expect(isSrsCardDifficult(undefined)).toBe(false);

    const reviewed = reviewSrsCard(undefined, "good", BASE_NOW);
    expect(isSrsCardNew(reviewed)).toBe(false);
    expect(isSrsCardDue(reviewed, BASE_NOW + 1000)).toBe(false);
    expect(isSrsCardDue(reviewed, reviewed.dueAt)).toBe(true);
  });
});

describe("flashcard expansion and quiz-mode isolation", () => {
  const TOPIC_ID = "11111111-1111-4111-8111-111111111111";
  const USER_ID = "22222222-2222-4222-8222-222222222222";
  const IMG_ID = "33333333-3333-4333-8333-333333333333";

  it("excludes flashcard-only records from parseQuestionRow while including them in parseStudyItemRow", () => {
    const basicRow: RawQuestionRow = {
      id: "44444444-4444-4444-8444-444444444444",
      user_id: USER_ID,
      topic_id: TOPIC_ID,
      type: "flashcard_basic",
      question: "ATP",
      choices: { reversible: true },
      answer: { backText: "Adenosine triphosphate", backJson: null },
      explanation: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    // Must NEVER enter Practice Quiz / Exam Mode
    expect(parseQuestionRow(basicRow)).toBeNull();
    // Must load cleanly in Flashcard Studio
    const parsedCard = parseStudyItemRow(basicRow);
    expect(parsedCard?.type).toBe("flashcard_basic");
  });

  it("expands reversible basic, multi-group cloze, and hide_all_guess_one occlusion cards", () => {
    const items: StudyItemRecord[] = [
      {
        id: "card-basic",
        user_id: USER_ID,
        topic_id: TOPIC_ID,
        type: "flashcard_basic",
        question: "Front",
        choices: { reversible: true },
        answer: { backText: "Back", backJson: null },
        explanation: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "card-cloze",
        user_id: USER_ID,
        topic_id: TOPIC_ID,
        type: "flashcard_cloze",
        question: "Water boils at 100C at sea level.",
        choices: null,
        answer: {
          groups: [
            { group: 1, hint: "temp", answers: ["100C"] },
            { group: 2, hint: null, answers: ["sea level"] },
          ],
        },
        explanation: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "card-occ",
        user_id: USER_ID,
        topic_id: TOPIC_ID,
        type: "flashcard_occlusion",
        question: "Heart chambers",
        choices: null,
        answer: {
          imageId: IMG_ID,
          mode: "hide_all_guess_one",
          masks: [
            { id: "m1", x: 0.1, y: 0.1, width: 0.2, height: 0.2, answer: "LA" },
            { id: "m2", x: 0.5, y: 0.5, width: 0.2, height: 0.2, answer: "RV" },
          ],
        },
        explanation: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    const units = expandStudyItemsToReviewCards(items);
    expect(units.map((u) => u.cardKey)).toEqual([
      "card-basic",
      "card-basic:rev",
      "card-cloze:c1",
      "card-cloze:c2",
      "card-occ:m:m1",
      "card-occ:m:m2",
    ]);
  });

  it("gives every matching pair its own card, and keeps unpaired questions whole", () => {
    const matching: StudyItemRecord = {
      id: "match",
      user_id: USER_ID,
      topic_id: TOPIC_ID,
      type: "matching",
      question: "Match each function with its objective.",
      choices: {
        prompts: [
          { id: "p1", text: "Prevent" },
          { id: "p2", text: "Detect" },
        ],
        options: [
          { id: "o1", text: "Identify suspicious activity." },
          { id: "o2", text: "Reduce the chance of an attack." },
        ],
      },
      answer: { pairs: { p1: "o2", p2: "o1" } },
      explanation: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    const units = expandStudyItemsToReviewCards([matching]);
    expect(
      units.map((u) => [u.cardKey, u.sourceId, u.kind === "quiz" && u.matchingPair])
    ).toEqual([
      ["match:p:p1", "match", { prompt: "Prevent", answer: "Reduce the chance of an attack." }],
      ["match:p:p2", "match", { prompt: "Detect", answer: "Identify suspicious activity." }],
    ]);

    const unpaired = expandStudyItemsToReviewCards([
      { ...matching, answer: { pairs: {} } },
    ]);
    expect(unpaired.map((u) => u.cardKey)).toEqual(["match"]);
  });
});
