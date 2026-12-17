import { describe, expect, it } from "vitest";
import { parseUniversalImport } from "@/lib/import/parser";
import { validateUniversalDraft } from "@/lib/import/validator";
import { transformUniversalQuestionToDbRow } from "@/lib/import/transform";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  distributePromptQuestionCount,
  generateExternalAiPrompt,
} from "@/lib/import/prompt-generator";
import { universalImportQuestionSubmitSchema } from "@/lib/import/schema";
import { questionTypedPayloadSchema } from "@/lib/validation/schemas";
import { checkQuestionAnswer } from "@/lib/quiz/checker";
import type { QuestionRecord } from "@/types/database";
import type { QuizUserAnswer } from "@/types/quiz";

const TOPIC_ID = "00000000-0000-4000-8000-000000000001";

/** A reviewer shaped exactly like the JSON the AI prompt asks for. */
const TYPED_REVIEWER_JSON = JSON.stringify({
  schemaVersion: "1.0",
  title: "Network Security Basics",
  subject: "Networking",
  tags: ["networking"],
  questions: [
    {
      type: "multiple_choice",
      question: "Which device forwards packets between different networks?",
      answer: "Router",
      distractors: ["Switch", "Hub", "Repeater"],
      explanation: "Routers operate at Layer 3.",
      difficulty: "easy",
    },
    {
      type: "identification",
      question: "Security system that monitors and filters incoming and outgoing traffic.",
      answer: "Firewall",
      acceptedAnswers: ["Network firewall"],
      difficulty: "easy",
    },
    {
      type: "modified_true_or_false",
      question: "A switch connects devices on different networks.",
      underlinedTerm: "switch",
      isTrue: false,
      corrections: ["router"],
      answer: "False",
    },
    {
      type: "modified_true_or_false",
      question: "Encryption protects data confidentiality.",
      underlinedTerm: "confidentiality",
      isTrue: true,
      answer: "True",
    },
    {
      type: "enumeration",
      question: "Enumerate the 3 elements of the CIA triad.",
      items: ["Confidentiality", "Integrity", "Availability"],
      ordered: false,
    },
    {
      type: "matching",
      question: "Match each attack with its description.",
      pairs: [
        { prompt: "Phishing", match: "Deceptive messages that steal credentials" },
        { prompt: "DDoS", match: "Floods a service with traffic" },
        { prompt: "Malware", match: "Malicious software" },
      ],
    },
  ],
});

function toRecord(row: ReturnType<typeof transformUniversalQuestionToDbRow>, id: string) {
  return {
    ...row,
    id,
    user_id: "u",
    created_at: "",
    updated_at: "",
  } as unknown as QuestionRecord;
}

function parseAndValidate(raw: string) {
  const parsed = parseUniversalImport(raw);
  expect(parsed.ok).toBe(true);
  const report = validateUniversalDraft(parsed.draft!);
  return { parsed, report };
}

describe("Typed question import (Identification, Modified T/F, Enumeration, Matching)", () => {
  it("parses every requested type from JSON and marks all of them quiz-ready", () => {
    const { report } = parseAndValidate(TYPED_REVIEWER_JSON);
    expect(report.canImport).toBe(true);
    expect(report.summary.invalidCount).toBe(0);
    expect(report.summary.quizCompatibleCount).toBe(6);
    expect(report.summary.flashcardOnlyCount).toBe(0);
    expect(report.items.map((i) => i.resolvedType)).toEqual([
      "multiple_choice",
      "identification",
      "modified_true_or_false",
      "modified_true_or_false",
      "enumeration",
      "matching",
    ]);
    const mtf = report.items[2]!.draft;
    expect(mtf.modifiedTrueOrFalse).toEqual({
      isTrue: false,
      underlinedTerm: "switch",
      corrections: ["router"],
    });
    expect(mtf.answer).toBe("False — router");
  });

  it("saves each type as a valid native question that the quiz grades correctly", () => {
    const { report } = parseAndValidate(TYPED_REVIEWER_JSON);
    // Round-trip through the server submission schema like the real import does.
    const rows = report.items.map((item) => {
      const submitted = universalImportQuestionSubmitSchema.parse({
        ...item.draft,
        distractors: item.validDistractors,
      });
      return transformUniversalQuestionToDbRow(submitted, TOPIC_ID, []);
    });

    expect(rows.map((r) => r.type)).toEqual([
      "multiple_choice",
      "identification",
      "modified_true_or_false",
      "modified_true_or_false",
      "enumeration",
      "matching",
    ]);
    for (const row of rows) {
      const result = questionTypedPayloadSchema.safeParse(row);
      expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    }

    const [, ident, mtfFalse, mtfTrue, enumeration, matching] = rows.map((row, idx) =>
      toRecord(row, `q${idx}`)
    );

    const grade = (q: QuestionRecord, a: QuizUserAnswer) => checkQuestionAnswer(q, a).isCorrect;

    expect(grade(ident!, { type: "identification", text: "firewall" })).toBe(true);
    expect(grade(ident!, { type: "identification", text: "network firewall" })).toBe(true);
    expect(
      grade(mtfFalse!, { type: "modified_true_or_false", isTrue: false, correction: "Router" })
    ).toBe(true);
    expect(
      grade(mtfFalse!, { type: "modified_true_or_false", isTrue: true, correction: "" })
    ).toBe(false);
    expect(
      grade(mtfTrue!, { type: "modified_true_or_false", isTrue: true, correction: "" })
    ).toBe(true);
    expect(
      grade(enumeration!, {
        type: "enumeration",
        entries: ["availability", "confidentiality", "integrity"],
      })
    ).toBe(true);

    const matchingRow = rows[5]!;
    const choices = matchingRow.choices as {
      prompts: Array<{ id: string; text: string }>;
      options: Array<{ id: string; text: string }>;
    };
    const correctPairs = (matchingRow.answer as { pairs: Record<string, string> }).pairs;
    expect(choices.prompts.map((p) => p.text)).toEqual(["Phishing", "DDoS", "Malware"]);
    expect(choices.options).toHaveLength(3);
    const ddosOption = choices.options.find((o) => o.text === "Floods a service with traffic");
    expect(correctPairs.p2).toBe(ddosOption!.id);
    expect(grade(matching!, { type: "matching", pairs: correctPairs })).toBe(true);
  });

  it("parses the same types from the Plain Text template", () => {
    const text = [
      "Title: Network Security Basics",
      "Subject: Networking",
      "",
      "1. Security system that filters network traffic.",
      "Type: Identification",
      "Answer: Firewall",
      "Accepted Answers: Network firewall",
      "",
      "2. A switch connects devices on different networks.",
      "Type: Modified True or False",
      "Underlined: switch",
      "Answer: False",
      "Correction: router",
      "",
      "3. Enumerate the 3 elements of the CIA triad.",
      "Type: Enumeration",
      "Sequence: Confidentiality | Integrity | Availability",
      "Ordered: false",
      "",
      "4. Match each attack with its description.",
      "Type: Matching",
      "Pairs: Phishing = Deceptive messages | DDoS = Floods a service with traffic | Malware = Malicious software",
    ].join("\n");

    const { report } = parseAndValidate(text);
    expect(report.canImport).toBe(true);
    expect(report.items.map((i) => i.resolvedType)).toEqual([
      "identification",
      "modified_true_or_false",
      "enumeration",
      "matching",
    ]);
    expect(report.items[2]!.draft.sequence).toEqual({
      items: ["Confidentiality", "Integrity", "Availability"],
      ordered: false,
    });
    expect(report.items[3]!.draft.matchingPairs).toHaveLength(3);
  });

  it("blocks typed questions whose structure is incomplete instead of guessing", () => {
    const raw = JSON.stringify({
      title: "Broken",
      questions: [
        { type: "modified_true_or_false", question: "Statement.", isTrue: false },
        { type: "matching", question: "Match these.", pairs: [{ prompt: "A", match: "1" }] },
        { type: "enumeration", question: "List one.", items: ["Only"] },
      ],
    });
    const { report } = parseAndValidate(raw);
    expect(report.canImport).toBe(false);
    expect(report.items.every((i) => i.status === "invalid")).toBe(true);
  });

  it("keeps Answer Type: enumeration as an answer hint, not a question type", () => {
    const text = [
      "1. Name the three primary modes of heat transfer.",
      "Answer: Conduction, Convection, Radiation",
      "Answer Type: enumeration",
      "Distractors: Sublimation | Diffusion | Reflection",
    ].join("\n");
    const { report } = parseAndValidate(text);
    expect(report.items[0]!.draft.questionType ?? "").toBe("");
    expect(report.items[0]!.resolvedType).toBe("multiple_choice");
  });

  it("asks the AI for every selected type with an even split", () => {
    expect(
      distributePromptQuestionCount(25, [
        "multiple_choice",
        "identification",
        "modified_true_or_false",
        "enumeration",
        "matching",
      ]).map((d) => d.count)
    ).toEqual([5, 5, 5, 5, 5]);
    expect(
      distributePromptQuestionCount(7, ["identification", "matching"]).map((d) => d.count)
    ).toEqual([4, 3]);

    const prompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionTypes: [
        "multiple_choice",
        "identification",
        "modified_true_or_false",
        "enumeration",
        "matching",
      ],
      questionCount: 25,
      outputFormats: {
        json: { enabled: true, delivery: "text" },
        plainText: { enabled: true },
      },
    });
    expect(prompt).toContain(
      "5 Multiple Choice, 5 Identification, 5 Modified True or False, 5 Enumeration, 5 Matching Type"
    );
    expect(prompt).toContain('"type": "modified_true_or_false"');
    expect(prompt).toContain('"underlinedTerm"');
    expect(prompt).toContain('"pairs"');
    expect(prompt).toContain('"items"');
    expect(prompt).toContain("Type: Matching");
    expect(prompt).toContain("Pairs: Term A = Description of A");

    const identificationOnly = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionTypes: ["identification"],
    });
    expect(identificationOnly).toContain("Question type: Identification only");
    expect(identificationOnly).not.toContain('"type": "multiple_choice"');
    expect(identificationOnly).not.toContain("EXACTLY 3 distinct");

    // Multiple choice only is the default.
    expect(DEFAULT_AI_PROMPT_CONFIG.questionTypes).toEqual(["multiple_choice"]);
    expect(generateExternalAiPrompt(DEFAULT_AI_PROMPT_CONFIG)).toContain(
      "Question type: Multiple Choice only"
    );
  });

  it("gives the AI clear guardrails when several types are mixed", () => {
    const prompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      language: "Taglish",
      questionTypes: [
        "multiple_choice",
        "identification",
        "modified_true_or_false",
        "enumeration",
        "matching",
      ],
      questionCount: 25,
      outputFormats: {
        json: { enabled: true, delivery: "text" },
        plainText: { enabled: true },
      },
    });

    // Keys and type values stay English even when the content is Taglish.
    expect(prompt).toContain("Write all question content in Taglish");
    expect(prompt).toContain("JSON keys");
    // Grouped by type, in the listed order.
    expect(prompt).toContain(
      "Group the questions by type in this order: Multiple Choice, then Identification"
    );
    // No conflicting optional `sequence` field when Enumeration uses `items`.
    expect(prompt).not.toContain('"sequence": {');
    expect(prompt).not.toContain("Only attach structured `sequence` items");
    // Modified T/F example no longer repeats the verdict as `answer`.
    expect(prompt).not.toContain('"answer": "False"');
    expect(prompt).toContain('"corrections": []');
    // Completeness and a final self-check.
    expect(prompt).toContain("### Completeness");
    expect(prompt).toContain("### Final Check Before Responding");
    expect(prompt).toContain(
      "5 Multiple Choice, 5 Identification, 5 Modified True or False, 5 Enumeration, 5 Matching Type) and the total is exactly 25"
    );
    expect(prompt).toContain("no trailing commas");
    // The distractor requirement appears once for MC, not twice.
    expect(prompt.match(/EXACTLY 3 distinct/g)?.length).toBe(1);
  });

  it("imports the JSON template the prompt shows the AI", () => {
    const prompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionTypes: [
        "multiple_choice",
        "identification",
        "modified_true_or_false",
        "enumeration",
        "matching",
      ],
      outputFormats: {
        json: { enabled: true, delivery: "text" },
        plainText: { enabled: false },
      },
    });
    const block = prompt.match(/```json\n([\s\S]*?)\n```/)?.[1];
    expect(block).toBeTruthy();
    const { report } = parseAndValidate(block!);
    expect(report.summary.invalidCount).toBe(0);
    const types = report.items.map((i) => i.resolvedType);
    expect(types).toEqual(
      expect.arrayContaining([
        "multiple_choice",
        "identification",
        "modified_true_or_false",
        "enumeration",
        "matching",
      ])
    );
    expect(report.items.every((i) => i.isQuizCompatible)).toBe(true);
  });
});
