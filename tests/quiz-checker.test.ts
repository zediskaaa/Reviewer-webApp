import { describe, expect, it } from "vitest";
import {
  checkQuestionAnswer,
  listMissedAnswers,
  listUserAnswers,
  normalizeAnswerText,
} from "@/lib/quiz/checker";
import {
  evaluateQuizSession,
  generateQuizSession,
  requeueQuestionForRetry,
} from "@/lib/quiz/engine";
import type { QuestionRecord } from "@/types/database";

const BASE = {
  user_id: "00000000-0000-4000-8000-000000000001",
  topic_id: "22222222-2222-4222-8222-222222222101",
  explanation: "Sample explanation",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const sampleQuestions: QuestionRecord[] = [
  {
    ...BASE,
    id: "q-mc",
    type: "multiple_choice",
    question: "Rate-limiting enzyme of glycolysis?",
    choices: [
      { id: "a", text: "Hexokinase" },
      { id: "b", text: "PFK-1" },
    ],
    answer: { correctChoiceId: "b" },
  },
  {
    ...BASE,
    id: "q-id-ci",
    type: "identification",
    question: "Terminal electron acceptor?",
    choices: null,
    answer: { acceptedAnswers: ["Oxygen", "O2"], caseSensitive: false },
  },
  {
    ...BASE,
    id: "q-id-cs",
    type: "identification",
    question: "Exact formula of bicarbonate ion?",
    choices: null,
    answer: { acceptedAnswers: ["HCO3-"], caseSensitive: true },
  },
  {
    ...BASE,
    id: "q-tf",
    type: "true_or_false",
    question: "Glycolysis requires oxygen.",
    choices: null,
    answer: { correct: false },
  },
  {
    ...BASE,
    id: "q-mtf-false",
    type: "modified_true_or_false",
    question: "Citric acid cycle occurs in the [intermembrane space].",
    choices: { underlinedTerm: "intermembrane space" },
    answer: {
      isTrue: false,
      acceptedCorrections: ["mitochondrial matrix", "matrix"],
      caseSensitive: false,
    },
  },
  {
    ...BASE,
    id: "q-mtf-true",
    type: "modified_true_or_false",
    question: "Water at 25 C is neutral at [pH 7.00].",
    choices: { underlinedTerm: "pH 7.00" },
    answer: { isTrue: true, caseSensitive: false },
  },
  {
    ...BASE,
    id: "q-enum-ordered",
    type: "enumeration",
    question: "First two stages of respiration in order",
    choices: null,
    answer: {
      ordered: true,
      caseSensitive: false,
      items: [
        { accepted: ["Glycolysis"] },
        { accepted: ["Pyruvate oxidation", "Link reaction"] },
      ],
    },
  },
  {
    ...BASE,
    id: "q-enum-unordered",
    type: "enumeration",
    question: "Name two stable sorting algorithms",
    choices: null,
    answer: {
      ordered: false,
      caseSensitive: false,
      items: [
        { accepted: ["Merge Sort", "Mergesort"] },
        { accepted: ["Insertion Sort", "Counting Sort"] },
      ],
    },
  },
  {
    ...BASE,
    id: "q-match",
    type: "matching",
    question: "Match stage to compartment",
    choices: {
      prompts: [
        { id: "p1", text: "Glycolysis" },
        { id: "p2", text: "Krebs Cycle" },
      ],
      options: [
        { id: "o1", text: "Cytosol" },
        { id: "o2", text: "Matrix" },
      ],
    },
    answer: { pairs: { p1: "o1", p2: "o2" } },
  },
];

describe("normalizeAnswerText", () => {
  it("trims and collapses internal whitespace while respecting caseSensitivity", () => {
    expect(normalizeAnswerText("  Mitochondrial   Matrix  ", false)).toBe(
      "mitochondrial matrix"
    );
    expect(normalizeAnswerText("  HCO3-  ", true)).toBe("HCO3-");
    expect(normalizeAnswerText("hco3-", true)).not.toBe("HCO3-");
  });
});

describe("checkQuestionAnswer (all 6 question types)", () => {
  it("grades Multiple Choice deterministically by choiceId", () => {
    const q = sampleQuestions[0]!;
    expect(
      checkQuestionAnswer(q, { type: "multiple_choice", choiceId: "b" })
        .isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(q, { type: "multiple_choice", choiceId: "a" })
        .isCorrect
    ).toBe(false);
  });

  it("grades Identification with normalization and case-sensitive scientific preservation", () => {
    const ci = sampleQuestions[1]!;
    expect(
      checkQuestionAnswer(ci, { type: "identification", text: "  o2 " })
        .isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(ci, { type: "identification", text: "CO2" }).isCorrect
    ).toBe(false);

    const cs = sampleQuestions[2]!;
    expect(
      checkQuestionAnswer(cs, { type: "identification", text: "HCO3-" })
        .isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(cs, { type: "identification", text: "hco3-" })
        .isCorrect
    ).toBe(false);
  });

  it("grades True or False by strict boolean equality", () => {
    const q = sampleQuestions[3]!;
    expect(
      checkQuestionAnswer(q, { type: "true_or_false", value: false }).isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(q, { type: "true_or_false", value: true }).isCorrect
    ).toBe(false);
  });

  it("grades Modified True or False for both False+correction and True statements", () => {
    const qFalse = sampleQuestions[4]!;
    expect(
      checkQuestionAnswer(qFalse, {
        type: "modified_true_or_false",
        isTrue: false,
        correction: "  MITOCHONDRIAL   matrix ",
      }).isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(qFalse, {
        type: "modified_true_or_false",
        isTrue: false,
        correction: "cytosol",
      }).isCorrect
    ).toBe(false);
    expect(
      checkQuestionAnswer(qFalse, {
        type: "modified_true_or_false",
        isTrue: true,
        correction: "",
      }).isCorrect
    ).toBe(false);

    const qTrue = sampleQuestions[5]!;
    expect(
      checkQuestionAnswer(qTrue, {
        type: "modified_true_or_false",
        isTrue: true,
        correction: "",
      }).isCorrect
    ).toBe(true);
  });

  it("grades ordered Enumeration sequentially and unordered Enumeration without duplicate exploits", () => {
    const ordered = sampleQuestions[6]!;
    expect(
      checkQuestionAnswer(ordered, {
        type: "enumeration",
        entries: ["glycolysis", "Link Reaction"],
      }).isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(ordered, {
        type: "enumeration",
        entries: ["Link Reaction", "glycolysis"],
      }).isCorrect
    ).toBe(false);

    const unordered = sampleQuestions[7]!;
    expect(
      checkQuestionAnswer(unordered, {
        type: "enumeration",
        entries: ["counting sort", "mergesort"],
      }).isCorrect
    ).toBe(true);
    // Submitting the same valid answer twice must NOT pass
    expect(
      checkQuestionAnswer(unordered, {
        type: "enumeration",
        entries: ["Merge Sort", "Merge Sort"],
      }).isCorrect
    ).toBe(false);
  });

  it("grades Matching Type across every prompt pair", () => {
    const q = sampleQuestions[8]!;
    expect(
      checkQuestionAnswer(q, {
        type: "matching",
        pairs: { p1: "o1", p2: "o2" },
      }).isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(q, {
        type: "matching",
        pairs: { p1: "o2", p2: "o1" },
      }).isCorrect
    ).toBe(false);
  });
});

describe("answer rows", () => {
  const matching: QuestionRecord = {
    ...BASE,
    id: "q-rows-match",
    type: "matching",
    question: "Match each layer with its protocols",
    choices: {
      prompts: [
        { id: "p1", text: "Application" },
        { id: "p2", text: "Transport" },
        { id: "p3", text: "Internet" },
      ],
      options: [
        { id: "o1", text: "HTTP and DNS" },
        { id: "o2", text: "TCP and UDP" },
        { id: "o3", text: "IPv4 and ICMP" },
      ],
    },
    answer: { pairs: { p1: "o1", p2: "o2", p3: "o3" } },
  };
  const enumeration = (ordered: boolean): QuestionRecord => ({
    ...BASE,
    id: "q-rows-enum",
    type: "enumeration",
    question: "Enumerate the CIA triad",
    choices: null,
    answer: {
      ordered,
      items: [
        { accepted: ["Confidentiality"] },
        { accepted: ["Integrity"] },
        { accepted: ["Availability"] },
      ],
    },
  });

  it("lists only the matching pairs the learner got wrong", () => {
    expect(
      listMissedAnswers(matching, {
        type: "matching",
        pairs: { p1: "o3", p2: "o2", p3: "o1" },
      })
    ).toEqual([
      { key: "p1", label: "Application", text: "HTTP and DNS" },
      { key: "p3", label: "Internet", text: "IPv4 and ICMP" },
    ]);
  });

  it("lists only the enumeration items the learner did not give", () => {
    const entries = ["availability", "wrong", "Confidentiality"];
    const texts = (ordered: boolean) =>
      listMissedAnswers(enumeration(ordered), { type: "enumeration", entries })?.map(
        (row) => row.text
      );
    expect(texts(false)).toEqual(["Integrity"]);
    expect(texts(true)).toEqual(["Confidentiality", "Integrity", "Availability"]);
  });

  it("lists every answer when nothing was answered, and none for single answers", () => {
    expect(listMissedAnswers(matching, undefined)).toHaveLength(3);
    expect(listMissedAnswers(enumeration(false), undefined)).toHaveLength(3);
    expect(listUserAnswers(matching, undefined)).toBeNull();
    expect(listMissedAnswers(sampleQuestions[0]!, undefined)).toBeNull();
  });
});

describe("quiz generation and evaluation", () => {
  it("generates bounded session, evaluates scores, and tracks missed question IDs", () => {
    const session = generateQuizSession(
      sampleQuestions.slice(0, 3),
      {
        subjectId: "all",
        topicIds: [],
        questionTypes: ["multiple_choice", "identification"],
        questionCount: 3,
        randomizeOrder: false,
        shuffleChoices: false,
        timeLimitMinutes: 10,
        mode: "exam",
      },
      { sourceLabel: "Biology Drill" }
    );

    expect(session.questions).toHaveLength(3);
    expect(session.remainingSeconds).toBe(600);

    session.answers["q-mc"] = { type: "multiple_choice", choiceId: "b" };
    session.answers["q-id-ci"] = { type: "identification", text: "wrong" };
    // q-id-cs left unanswered

    const report = evaluateQuizSession(session, "Biology");
    expect(report.summary.correctCount).toBe(1);
    expect(report.summary.incorrectCount).toBe(1);
    expect(report.summary.unansweredCount).toBe(1);
    expect(report.summary.percentage).toBe(33);
    expect(report.summary.incorrectQuestionIds).toEqual(["q-id-ci", "q-id-cs"]);
  });
});

describe("repeat-until-correct retake", () => {
  function makeSession() {
    const session = generateQuizSession(
      sampleQuestions.slice(0, 3),
      {
        subjectId: "all",
        topicIds: [],
        questionTypes: ["multiple_choice", "identification"],
        questionCount: 3,
        randomizeOrder: false,
        shuffleChoices: false,
        timeLimitMinutes: null,
        mode: "practice",
      },
      { sourceLabel: "Missed" }
    );
    session.repeatUntilCorrect = true;
    return session;
  }

  it("sends a wrong answer to the end with its answer cleared", () => {
    const session = makeSession();
    const first = session.questions[0]!.id;
    session.answers[first] = { type: "multiple_choice", choiceId: "a" };
    session.checkedIds = [first];

    const next = requeueQuestionForRetry(session, first);
    expect(next.questions.map((q) => q.id)).toEqual([
      session.questions[1]!.id,
      session.questions[2]!.id,
      first,
    ]);
    expect(next.answers[first]).toBeUndefined();
    expect(next.checkedIds).not.toContain(first);
    expect(next.currentIndex).toBe(0);
  });

  it("retries the last question in place and ends with no misses once correct", () => {
    const session = makeSession();
    const last = session.questions[2]!.id;
    session.currentIndex = 2;
    const retried = requeueQuestionForRetry(session, last);
    expect(retried.currentIndex).toBe(2);
    expect(retried.questions[2]!.id).toBe(last);

    for (const q of retried.questions) {
      if (q.type === "multiple_choice") {
        retried.answers[q.id] = { type: "multiple_choice", choiceId: "b" };
      } else if (q.id === "q-id-ci") {
        retried.answers[q.id] = { type: "identification", text: "Oxygen" };
      } else {
        retried.answers[q.id] = { type: "identification", text: "HCO3-" };
      }
    }
    const report = evaluateQuizSession(retried, "Missed");
    expect(report.summary.incorrectQuestionIds).toEqual([]);
  });
});
