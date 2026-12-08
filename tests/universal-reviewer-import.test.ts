import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  detectImportFormat,
  parseUniversalImport,
  parseUniversalImportAsync,
} from "@/lib/import/parser";
import {
  MAX_IMPORT_FILE_BYTES,
  UNIVERSAL_REVIEWER_SCHEMA_VERSION,
  inspectUploadedFileBytes,
  sanitizeImportedText,
  validateImportFileMeta,
} from "@/lib/import/schema";
import {
  clearSmartImportDraft,
  loadSmartImportDraft,
  saveSmartImportDraft,
} from "@/lib/import/draft-persistence";
import {
  cleanQuestionDistractors,
  validateUniversalDraft,
} from "@/lib/import/validator";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  DEFAULT_OUTPUT_FORMATS,
  SAMPLE_UNIVERSAL_REVIEWER_JSON,
  SAMPLE_UNIVERSAL_REVIEWER_TXT,
  SELECT_ALL_OUTPUT_FORMATS,
  areAllOutputFormatsSelected,
  formatOutputSelectionSummary,
  generateExternalAiPrompt,
  getSelectedOutputFormats,
  hasAnySelectedOutputFormat,
  sanitizeOutputFormats,
  validateCustomQuestionCountInput,
} from "@/lib/import/prompt-generator";
import {
  DEFAULT_IMPORT_PROMPT_PREFERENCES,
  exportLocalStudyData,
  getImportPromptPreferences,
  importLocalStudyData,
  setImportPromptPreferences,
} from "@/lib/storage/local-store";
import {
  appendImportedContentToReviewer,
  buildImportedReviewerMarkdown,
  transformUniversalQuestionToDbRow,
} from "@/lib/import/transform";
import { parseQuestionRow, parseStudyItemRow } from "@/lib/validation/schemas";
import { normalizeDuplicateKey } from "@/lib/validation/duplicates";
import { expandStudyItemsToReviewCards } from "@/lib/study/spaced-repetition";
import {
  evaluateQuizSession,
  generateQuizSession,
  prepareQuestionForQuiz,
} from "@/lib/quiz/engine";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import { extractMemorizeItemsFromReviewer } from "@/lib/memorize/extractor";
import type { RawQuestionRow, RichTextDoc } from "@/types/database";

// Legacy CSV fixture kept strictly to verify backward compatibility of the underlying CSV parser
const LEGACY_COMPAT_CSV = [
  "title,subject,question,answer,distractor_1,distractor_2,distractor_3,explanation,difficulty,source_reference,tags",
  '"Cell Biology — Cellular Respiration & ATP","Biology","Which organelle synthesizes most cellular ATP via oxidative phosphorylation?","Mitochondrion","Golgi apparatus","Smooth endoplasmic reticulum","Peroxisome","The inner mitochondrial membrane houses the electron transport chain and ATP synthase.","easy","Chapter 9, p. 174","biology|respiration"',
  '"Cell Biology — Cellular Respiration & ATP","Biology","Where does glycolysis occur in eukaryotic cells?","Cytosol","Mitochondrial matrix","Thylakoid lumen","Lysosome","Glycolysis occurs in the cytosol without requiring oxygen.","easy","Chapter 9, p. 176","biology|respiration"',
  '"Cell Biology — Cellular Respiration & ATP","Biology","Define chemiosmosis in one concise statement.","The coupling of proton gradient flow across a membrane to ATP synthesis via ATP synthase.",,,,"Open-ended flashcard item without distractors — ready for Flashcards and Memorize.","medium","Chapter 9, p. 184","biology|respiration"',
].join("\n");

function toRawRow(
  dbRow: ReturnType<typeof transformUniversalQuestionToDbRow>,
  id: string
): RawQuestionRow {
  const now = new Date().toISOString();
  return {
    id,
    user_id: "00000000-0000-4000-8000-000000000001",
    topic_id: dbRow.topic_id,
    type: dbRow.type,
    question: dbRow.question,
    question_json: dbRow.question_json,
    choices: dbRow.choices,
    answer: dbRow.answer,
    explanation: dbRow.explanation,
    explanation_json: dbRow.explanation_json,
    tags: dbRow.tags,
    created_at: now,
    updated_at: now,
  };
}

describe("Universal Reviewer Import System — Parsing, Validation & Sanitization", () => {
  it("parses valid JSON v1.0 files and produces equivalent results for fenced pasted JSON", () => {
    const fileRes = parseUniversalImport(SAMPLE_UNIVERSAL_REVIEWER_JSON, {
      fileName: "biology-respiration.json",
    });
    expect(fileRes.ok).toBe(true);
    expect(fileRes.detectedFormat).toBe("json");
    expect(fileRes.schemaVersionDetected).toBe(UNIVERSAL_REVIEWER_SCHEMA_VERSION);
    expect(fileRes.draft?.questions).toHaveLength(4);

    const fencedPaste = [
      "Here is your Folionz reviewer strictly based on your slides:",
      "",
      "```json",
      SAMPLE_UNIVERSAL_REVIEWER_JSON,
      "```",
      "",
      "Let me know if you want more hard questions!",
    ].join("\n");

    const pasteRes = parseUniversalImport(fencedPaste);
    expect(pasteRes.ok).toBe(true);
    expect(pasteRes.detectedFormat).toBe("json");
    expect(pasteRes.draft?.title).toBe(fileRes.draft?.title);
    expect(pasteRes.draft?.subject).toBe(fileRes.draft?.subject);
    expect(pasteRes.draft?.tags).toEqual(fileRes.draft?.tags);
    expect(pasteRes.draft?.questions.map((q) => q.question)).toEqual(
      fileRes.draft?.questions.map((q) => q.question)
    );
    expect(pasteRes.draft?.questions.map((q) => q.answer)).toEqual(
      fileRes.draft?.questions.map((q) => q.answer)
    );
  });

  it("retains backward-compatible CSV parsing with multiline fields, Unicode, CRLF, and mixed MC/flashcard rows", () => {
    const crlfCsv = LEGACY_COMPAT_CSV.replace(/\n/g, "\r\n");
    const res = parseUniversalImport(crlfCsv, { fileName: "respiration.csv" });
    expect(res.ok).toBe(true);
    expect(res.detectedFormat).toBe("csv");
    expect(res.draft?.questions).toHaveLength(3);

    const report = validateUniversalDraft(res.draft!);
    expect(report.canImport).toBe(true);
    expect(report.summary.totalDetected).toBe(3);
    expect(report.summary.multipleChoiceCompatibleCount).toBe(2);
    expect(report.summary.flashcardOnlyCount).toBe(1);
    expect(report.summary.flashcardCompatibleCount).toBe(3);

    // Unicode + multiline quoted CSV cell test
    const unicodeCsv = [
      "question,answer,distractor_1,distractor_2,distractor_3,explanation",
      `"Ano ang simbolo ng ohm sa physics?\n(SI unit of resistance)","Ω (Ohm)","α (Alpha)","β (Beta)","µ (Micro)","Ginagamit ang Ω para sa electrical resistance."`,
    ].join("\r\n");
    const uniRes = parseUniversalImport(unicodeCsv);
    expect(uniRes.ok).toBe(true);
    expect(uniRes.draft?.questions[0]?.question).toContain("Ano ang simbolo");
    expect(uniRes.draft?.questions[0]?.question).toContain("\n");
    expect(uniRes.draft?.questions[0]?.answer).toBe("Ω (Ohm)");
  });

  it("parses structured TXT with numbered MC questions, Q&A pairs, and never invents missing answers", () => {
    const sampleRes = parseUniversalImport(SAMPLE_UNIVERSAL_REVIEWER_TXT, {
      fileName: "bio-notes.txt",
    });
    expect(sampleRes.ok).toBe(true);
    expect(sampleRes.detectedFormat).toBe("text");
    expect(sampleRes.draft?.title).toBe("Cell Biology — Cellular Respiration & ATP");
    expect(sampleRes.draft?.subject).toBe("Biology");
    expect(sampleRes.draft?.description).toContain("glycolysis");
    expect(sampleRes.draft?.questions).toHaveLength(3);
    expect(sampleRes.draft?.questions[0]?.answer).toBe("Mitochondrion");
    expect(sampleRes.draft?.questions[0]?.distractors).toHaveLength(3);
    expect(sampleRes.draft?.questions[1]?.answer).toBe("Cytosol");
    expect(sampleRes.draft?.questions[1]?.distractors).toHaveLength(3);
    expect(sampleRes.draft?.questions[2]?.answer).toBe("Molecular oxygen (O2)");
    expect(sampleRes.draft?.questions[2]?.distractors).toHaveLength(3);

    const sampleReport = validateUniversalDraft(sampleRes.draft!);
    expect(sampleReport.canImport).toBe(true);
    expect(sampleReport.summary.multipleChoiceCompatibleCount).toBe(3);
    expect(sampleReport.summary.flashcardOnlyCount).toBe(0);

    // Structured text where Q1 is open-ended Q&A (0 distractors) and Q2 has choices but NO answer line: must NOT invent an answer!
    const missingAnswerText = [
      "1. Capital of the Philippines?",
      "Answer: Manila",
      "",
      "2. Which planet is closest to the Sun?",
      "A) Venus",
      "B) Mercury",
      "C) Mars",
      "D) Earth",
    ].join("\n");

    const parsed = parseUniversalImport(missingAnswerText);
    expect(parsed.ok).toBe(true);
    expect(parsed.draft?.questions).toHaveLength(2);
    expect(parsed.draft?.questions[0]?.distractors).toHaveLength(0);
    expect(parsed.draft?.questions[1]?.answer).toBe("");

    const report = validateUniversalDraft({
      ...parsed.draft!,
      title: "Geography & Space",
    });
    expect(report.canImport).toBe(false);
    expect(report.summary.invalidCount).toBe(1);
    expect(report.items[1]?.errors.some((e) => e.code === "missing_answer")).toBe(
      true
    );
  });

  it("rejects malformed JSON, unsupported schema versions, and invalid file uploads cleanly", () => {
    const badJson = parseUniversalImport('{"schemaVersion": "1.0", "questions": [');
    expect(badJson.ok).toBe(false);
    expect(badJson.parseError).toContain("Malformed JSON");
    expect(badJson.parseSuggestion).toBeTruthy();

    const unsupportedVersion = parseUniversalImport(
      JSON.stringify({
        schemaVersion: "9.9",
        title: "Future Schema",
        questions: [{ question: "Q?", answer: "A" }],
      })
    );
    expect(unsupportedVersion.ok).toBe(false);
    expect(unsupportedVersion.parseError).toContain('Unsupported schema version "9.9"');

    const pdfCheck = validateImportFileMeta({ name: "lecture.pdf", size: 12000 });
    expect(pdfCheck.ok).toBe(false);
    if (!pdfCheck.ok) {
      expect(pdfCheck.suggestion).toContain("Copy AI Prompt");
    }

    const hugeCheck = validateImportFileMeta({
      name: "huge.json",
      size: MAX_IMPORT_FILE_BYTES + 1,
    });
    expect(hugeCheck.ok).toBe(false);

    const emptyCheck = validateImportFileMeta({ name: "empty.json", size: 0 });
    expect(emptyCheck.ok).toBe(false);
  });

  it("flags duplicate questions, duplicate distractors, distractors matching answers, and supports inline recovery", () => {
    const raw = JSON.stringify({
      schemaVersion: "1.0",
      title: "Validation Edge Cases",
      questions: [
        {
          question: "What is H2O?",
          answer: "Water",
          distractors: ["Water", "Oxygen", "Oxygen"],
        },
        {
          question: "What is H2O?",
          answer: "Water",
          distractors: ["Carbon dioxide", "Methane", "Ammonia"],
        },
        {
          question: "What does DNA stand for?",
          answer: "Deoxyribonucleic acid",
          distractors: ["Ribonucleic acid"],
        },
      ],
    });

    const parsed = parseUniversalImport(raw);
    expect(parsed.ok).toBe(true);

    const existingKeys = new Set([normalizeDuplicateKey("Already saved question")]);
    const report1 = validateUniversalDraft(parsed.draft!, {
      existingQuestionKeys: existingKeys,
    });

    expect(report1.canImport).toBe(false);
    expect(report1.items[0]?.status).toBe("invalid");
    expect(
      report1.items[0]?.errors.some((e) => e.code === "distractor_matches_answer")
    ).toBe(true);
    expect(
      report1.items[0]?.errors.some((e) => e.code === "duplicate_distractor")
    ).toBe(true);

    expect(report1.items[1]?.isDuplicateInBatch).toBe(true);
    expect(report1.items[1]?.duplicateOfIndex).toBe(1);

    // Item #3 has only 1 distractor -> Flashcard & Memorize only
    expect(report1.items[2]?.status).toBe("valid_flashcard_only");
    expect(report1.items[2]?.isFlashcardCompatible).toBe(true);
    expect(report1.items[2]?.isMultipleChoiceCompatible).toBe(false);

    // Clean item #1's conflicting distractors, supply 3 distinct choices, skip duplicate #2
    const fixedQ1 = cleanQuestionDistractors(parsed.draft!.questions[0]!);
    expect(fixedQ1.distractors).toEqual(["Oxygen"]);
    fixedQ1.distractors = ["Oxygen", "Hydrogen peroxide", "Nitrogen"];

    const repairedDraft = {
      ...parsed.draft!,
      questions: [
        fixedQ1,
        { ...parsed.draft!.questions[1]!, skipDuplicate: true },
        parsed.draft!.questions[2]!,
      ],
    };

    const report2 = validateUniversalDraft(repairedDraft);
    expect(report2.canImport).toBe(true);
    expect(report2.summary.invalidCount).toBe(0);
    expect(report2.summary.skippedDuplicateCount).toBe(1);
    expect(report2.summary.readyToImportCount).toBe(2);
    expect(report2.summary.multipleChoiceCompatibleCount).toBe(1);
    expect(report2.summary.flashcardOnlyCount).toBe(1);
  });

  it("strips untrusted script/HTML injection vectors while keeping math and Unicode intact", () => {
    const malicious =
      '<script>alert("xss")</script>What is <b>pH</b> when x < 7 & y > 2? <img src=x onerror=alert(1)> javascript:void(0)';
    const cleaned = sanitizeImportedText(malicious);
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("alert(");
    expect(cleaned).not.toContain("<img");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).toContain("pH");
    expect(cleaned).toContain("x < 7");
  });

  it("detects formats accurately across JSON, Structured Text, and legacy CSV", () => {
    expect(detectImportFormat(SAMPLE_UNIVERSAL_REVIEWER_JSON)).toBe("json");
    expect(detectImportFormat(SAMPLE_UNIVERSAL_REVIEWER_TXT)).toBe("text");
    expect(detectImportFormat(LEGACY_COMPAT_CSV)).toBe("csv");
  });
});

describe("Universal Reviewer Import System — Study Mode Integration & AI Prompt", () => {
  it("transforms imported items into unified records compatible with Flashcards, Memorize, Practice Quiz, and Exam with shuffle-safe answers", () => {
    const topicId = "00000000-0000-4000-8000-000000000099";
    const parsed = parseUniversalImport(LEGACY_COMPAT_CSV);
    expect(parsed.ok).toBe(true);

    const report = validateUniversalDraft(parsed.draft!);
    expect(report.canImport).toBe(true);

    const dbRows = report.items.map((item) =>
      transformUniversalQuestionToDbRow(
        {
          question: item.draft.question,
          answer: item.draft.answer,
          distractors: item.validDistractors,
          explanation: item.draft.explanation,
          difficulty: item.draft.difficulty,
          sourceReference: item.draft.sourceReference,
          tags: item.draft.tags,
        },
        topicId,
        parsed.draft!.tags
      )
    );

    // 2 items had 3 distractors -> multiple_choice; 1 item had 0 distractors -> flashcard_basic
    expect(dbRows.filter((r) => r.type === "multiple_choice")).toHaveLength(2);
    expect(dbRows.filter((r) => r.type === "flashcard_basic")).toHaveLength(1);

    const rawRows = dbRows.map((row, idx) =>
      toRawRow(row, `00000000-0000-4000-8000-00000000010${idx}`)
    );

    // 1. Flashcards: ALL 3 items expand into Flashcard review cards
    const allStudyItems = rawRows
      .map(parseStudyItemRow)
      .filter((item): item is NonNullable<typeof item> => item !== null);
    expect(allStudyItems).toHaveLength(3);
    const reviewCards = expandStudyItemsToReviewCards(allStudyItems);
    expect(reviewCards).toHaveLength(3);

    // 2. Practice Quiz & Exam: ONLY the 2 valid MC items enter quiz pool; flashcard_basic stays excluded
    const quizQuestions = rawRows
      .map(parseQuestionRow)
      .filter((item): item is NonNullable<typeof item> => item !== null);
    expect(quizQuestions).toHaveLength(2);

    // Verify answer accuracy never breaks across 25 shuffled Practice Quiz & Exam sessions
    for (let seed = 1; seed <= 25; seed += 1) {
      let state = seed * 9973;
      const seededRng = () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0xffffffff;
      };

      const session = generateQuizSession(
        quizQuestions,
        {
          subjectId: "all",
          topicIds: [topicId],
          questionTypes: ["multiple_choice"],
          questionCount: 2,
          randomizeOrder: true,
          shuffleChoices: true,
          timeLimitMinutes: 15,
          mode: seed % 2 === 0 ? "exam" : "practice",
        },
        { rng: seededRng }
      );

      expect(session.questions).toHaveLength(2);
      const answeredSession = {
        ...session,
        answers: Object.fromEntries(
          session.questions.map((q) => {
            const shuffledAgain = prepareQuestionForQuiz(q, true, seededRng);
            const expectedText = formatCorrectAnswer(shuffledAgain);
            const matchingChoice =
              shuffledAgain.type === "multiple_choice"
                ? shuffledAgain.choices.find((c) => c.text === expectedText)
                : undefined;
            expect(matchingChoice?.id).toBe(
              shuffledAgain.type === "multiple_choice"
                ? shuffledAgain.answer.correctChoiceId
                : undefined
            );
            return [
              q.id,
              {
                type: "multiple_choice" as const,
                choiceId: matchingChoice!.id,
              },
            ];
          })
        ),
      };

      const evaluated = evaluateQuizSession(answeredSession, "Biology");
      expect(evaluated.summary.percentage).toBe(100);
      expect(evaluated.summary.correctCount).toBe(2);
      expect(evaluated.summary.incorrectCount).toBe(0);
    }

    // 3. Memorize: generated reviewer Markdown extracts cleanly into Memorize items
    const markdown = buildImportedReviewerMarkdown({
      title: parsed.draft!.title,
      description: parsed.draft!.description,
      questions: report.items.map((i) => ({
        question: i.draft.question,
        answer: i.draft.answer,
        distractors: i.validDistractors,
        explanation: i.draft.explanation,
        difficulty: i.draft.difficulty,
        sourceReference: i.draft.sourceReference,
        tags: i.draft.tags,
      })),
    });

    const memorizeItems = extractMemorizeItemsFromReviewer({
      reviewerId: "rev-1",
      reviewerTitle: parsed.draft!.title,
      topicId,
      content: markdown,
      content_json: null,
    });
    expect(memorizeItems).toHaveLength(3);
    expect(memorizeItems[0]?.text).toContain("Mitochondrion");
  });

  it("appends imported notes to existing Markdown and RichTextDoc reviewers without overwriting existing content", () => {
    const existingDoc: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Existing user notes stay safe." }],
        },
      ],
    };

    const appended = appendImportedContentToReviewer({
      existingContent: "# Existing Notes\n\nExisting user notes stay safe.",
      existingContentJson: existingDoc,
      sectionTitle: "AI Imported Practice",
      questions: [
        {
          question: "What is ATP?",
          answer: "Adenosine triphosphate",
          distractors: [],
          explanation: "Primary cellular energy currency.",
          difficulty: "easy",
          sourceReference: "Slide 4",
          tags: [],
        },
      ],
    });

    expect(appended.content).toContain("Existing user notes stay safe.");
    expect(appended.content).toContain("AI Imported Practice");
    expect(appended.content).toContain("Adenosine triphosphate");
    expect(appended.content_json?.content[0]).toEqual(existingDoc.content[0]);
    expect((appended.content_json?.content.length ?? 0) > 1).toBe(true);
  });

  it("generates configurable copy-ready external AI prompts enforcing schema v1.0", () => {
    const promptWithMc = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionCount: 25,
      difficulty: "hard",
      language: "Taglish (English + Filipino)",
      coverage: "comprehensive",
      questionStyle: "scenario",
      includeExplanations: true,
      includeDistractors: true,
      subjectHint: "Pharmacology",
    });

    expect(promptWithMc).toContain(`"schemaVersion": "${UNIVERSAL_REVIEWER_SCHEMA_VERSION}"`);
    expect(promptWithMc).toContain("25 unique questions");
    expect(promptWithMc).toContain("Taglish (English + Filipino)");
    expect(promptWithMc).toContain("EXACTLY 3 distinct, plausible incorrect distractors");
    expect(promptWithMc).toContain("Pharmacology");

    const promptFlashcardsOnly = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      includeDistractors: false,
      includeExplanations: false,
    });
    expect(promptFlashcardsOnly).toContain('"distractors": []');
  });
});

describe("Universal Reviewer Import System — Simplified JSON & Plain Text Output Configuration", () => {
  it("defaults to Downloadable JSON File only with zero CSV or unselected format bloat", () => {
    expect(DEFAULT_OUTPUT_FORMATS).toEqual({
      json: { enabled: true, delivery: "file" },
      plainText: { enabled: false },
    });
    expect(formatOutputSelectionSummary(DEFAULT_OUTPUT_FORMATS)).toBe(
      "JSON File (.json)"
    );

    const prompt = generateExternalAiPrompt(DEFAULT_AI_PROMPT_CONFIG);
    expect(prompt).toContain("#### JSON Deliverable (Downloadable `.json` File)");
    expect(prompt).toContain("Do NOT print the complete JSON content");
    expect(prompt).toContain("minimal completion message");
    expect(prompt).toContain("File creation fallback:");
    expect(prompt).toContain("Never fabricate download links");
    expect(prompt).not.toContain("#### Plain Text Deliverable");
    expect(prompt).not.toContain("Unified Question Bank");
    expect(prompt).not.toContain("Do NOT create a downloadable `.json` file.");
    expect(prompt.toLowerCase()).not.toContain("csv");
  });

  it("supports all 5 active JSON and Plain Text combinations cleanly without redundancy", () => {
    // 1. JSON Text Only
    const jsonTextPrompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      outputFormats: {
        json: { enabled: true, delivery: "text" },
        plainText: { enabled: false },
      },
    });
    expect(jsonTextPrompt).toContain("#### JSON Deliverable (Copyable JSON Text)");
    expect(jsonTextPrompt).toContain("Do NOT create a downloadable `.json` file.");
    expect(jsonTextPrompt).toContain("no unnecessary explanations or surrounding commentary");
    expect(jsonTextPrompt).toContain("Do NOT create a downloadable file.");
    expect(jsonTextPrompt).not.toContain("File creation fallback:");
    expect(jsonTextPrompt).not.toContain("#### Plain Text Deliverable");
    expect(jsonTextPrompt).not.toContain("Unified Question Bank");
    expect(jsonTextPrompt.toLowerCase()).not.toContain("csv");

    // 2. Plain Text Only
    const plainTextPrompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      outputFormats: {
        json: { enabled: false, delivery: "file" },
        plainText: { enabled: true },
      },
    });
    expect(plainTextPrompt).toContain("#### Plain Text Deliverable (Copyable Structured Text)");
    expect(plainTextPrompt).toContain("Title: Concise Reviewer Title");
    expect(plainTextPrompt).toContain("Answer: B");
    expect(plainTextPrompt).toContain("no downloadable files");
    expect(plainTextPrompt).not.toContain("File creation fallback:");
    expect(plainTextPrompt).not.toContain("#### JSON Deliverable");
    expect(plainTextPrompt).not.toContain('"schemaVersion"');
    expect(plainTextPrompt).not.toContain("Unified Question Bank");
    expect(plainTextPrompt.toLowerCase()).not.toContain("csv");

    // 3. JSON File + Plain Text (also matches Select All optimized defaults)
    expect(SELECT_ALL_OUTPUT_FORMATS).toEqual({
      json: { enabled: true, delivery: "file" },
      plainText: { enabled: true },
    });
    expect(areAllOutputFormatsSelected(SELECT_ALL_OUTPUT_FORMATS)).toBe(true);
    expect(formatOutputSelectionSummary(SELECT_ALL_OUTPUT_FORMATS)).toBe(
      "JSON File (.json) + Plain Text"
    );

    const jsonFileAndText = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionCount: 150,
      outputFormats: SELECT_ALL_OUTPUT_FORMATS,
    });
    expect(jsonFileAndText).toContain("Unified Question Bank (Single Source of Truth)");
    expect(jsonFileAndText).toContain(
      "Generate ONE canonical question bank of exactly 150 unique questions first"
    );
    expect(jsonFileAndText).toContain(
      "Both outputs must preserve identical question counts (150), question order, question wording, correct answers, distractors, explanations"
    );
    expect(jsonFileAndText).toContain("1. One downloadable `.json` file (`folionz-reviewer.json`)");
    expect(jsonFileAndText).toContain("2. One complete, copyable structured Plain Text reviewer");
    expect(jsonFileAndText).toContain("Do NOT additionally display raw JSON content");
    expect(jsonFileAndText).toContain("File creation fallback:");
    expect(jsonFileAndText.toLowerCase()).not.toContain("csv");

    // 4. JSON Text + Plain Text
    const jsonTextAndText = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionCount: 50,
      outputFormats: {
        json: { enabled: true, delivery: "text" },
        plainText: { enabled: true },
      },
    });
    expect(jsonTextAndText).toContain("Unified Question Bank (Single Source of Truth)");
    expect(jsonTextAndText).toContain("1. One copyable JSON code block (` ```json `)");
    expect(jsonTextAndText).toContain(
      "2. One separately identifiable, copyable structured Plain Text reviewer"
    );
    expect(jsonTextAndText).toContain("Do NOT create downloadable files.");
    expect(jsonTextAndText).not.toContain("File creation fallback:");
    expect(jsonTextAndText).not.toContain("Do NOT additionally display raw JSON content");
    expect(jsonTextAndText.toLowerCase()).not.toContain("csv");
  });

  it("handles Deselect All / empty format selection and adapts schema fields when distractors or explanations are disabled", () => {
    const emptyFormats = {
      json: { enabled: false, delivery: "file" as const },
      plainText: { enabled: false },
    };
    expect(hasAnySelectedOutputFormat(emptyFormats)).toBe(false);
    expect(getSelectedOutputFormats(emptyFormats)).toHaveLength(0);
    expect(formatOutputSelectionSummary(emptyFormats)).toBe("No output format selected");
    expect(
      generateExternalAiPrompt({
        ...DEFAULT_AI_PROMPT_CONFIG,
        outputFormats: emptyFormats,
      })
    ).toBe("");

    // Flashcards-only + no explanations across JSON File + Plain Text
    const minimalBoth = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      includeDistractors: false,
      includeExplanations: false,
      outputFormats: SELECT_ALL_OUTPUT_FORMATS,
    });
    expect(minimalBoth).toContain('"distractors": []');
    expect(minimalBoth).not.toContain('"explanation":');
    expect(minimalBoth).toContain("omit `Explanation:`");
    expect(minimalBoth).not.toContain("Explanation: Concise source-grounded explanation.");
    expect(minimalBoth).not.toContain("A) Plausible wrong choice 1");
    expect(minimalBoth).not.toContain(", distractors");
    expect(minimalBoth).not.toContain(", explanations");
  });

  it("parses JSON and fenced Plain Text outputs identically and maps them cleanly to all 4 study modes", () => {
    const jsonOutput = JSON.stringify({
      schemaVersion: "1.0",
      title: "Cardiovascular Physiology",
      description: "Core cardiac cycle and conduction principles.",
      subject: "Anatomy & Physiology",
      tags: ["cardio", "midterms"],
      questions: [
        {
          question: "Which structure acts as the primary natural pacemaker of the heart?",
          answer: "Sinoatrial (SA) node",
          distractors: ["Atrioventricular (AV) node", "Purkinje fibers", "Bundle of His"],
          explanation: "The SA node depolarizes fastest and sets normal sinus rhythm.",
          difficulty: "easy",
          sourceReference: "Lecture 4, Slide 12",
        },
      ],
    });

    const fencedPlainTextOutput = [
      "```text",
      "Title: Cardiovascular Physiology",
      "Subject: Anatomy & Physiology",
      "Description: Core cardiac cycle and conduction principles.",
      "Tags: cardio, midterms",
      "",
      "1. Which structure acts as the primary natural pacemaker of the heart?",
      "A) Atrioventricular (AV) node",
      "B) Sinoatrial (SA) node",
      "C) Purkinje fibers",
      "D) Bundle of His",
      "Answer: B",
      "Explanation: The SA node depolarizes fastest and sets normal sinus rhythm.",
      "Difficulty: easy",
      "Source: Lecture 4, Slide 12",
      "```",
    ].join("\n");

    expect(detectImportFormat(jsonOutput)).toBe("json");
    expect(detectImportFormat(fencedPlainTextOutput)).toBe("text");

    const parsedJson = parseUniversalImport(jsonOutput);
    const parsedTxt = parseUniversalImport(fencedPlainTextOutput);

    expect(parsedJson.ok).toBe(true);
    expect(parsedTxt.ok).toBe(true);

    for (const parsed of [parsedJson, parsedTxt]) {
      const draft = parsed.draft!;
      const report = validateUniversalDraft(draft);
      expect(report.canImport).toBe(true);
      expect(report.summary.multipleChoiceCompatibleCount).toBe(1);
      expect(draft.title).toBe("Cardiovascular Physiology");
      expect(draft.subject).toBe("Anatomy & Physiology");
      expect(draft.description).toBe("Core cardiac cycle and conduction principles.");
      expect(draft.tags).toEqual(["cardio", "midterms"]);
      expect(draft.questions[0]?.question).toBe(
        "Which structure acts as the primary natural pacemaker of the heart?"
      );
      expect(draft.questions[0]?.answer).toBe("Sinoatrial (SA) node");
      expect([...(draft.questions[0]?.distractors ?? [])].sort()).toEqual([
        "Atrioventricular (AV) node",
        "Bundle of His",
        "Purkinje fibers",
      ]);
      expect(draft.questions[0]?.explanation).toBe(
        "The SA node depolarizes fastest and sets normal sinus rhythm."
      );
      expect(draft.questions[0]?.difficulty).toBe("easy");
      expect(draft.questions[0]?.sourceReference).toBe("Lecture 4, Slide 12");
    }
  });

  it("persists preferences, migrates legacy CSV-only preferences safely, and removes CSV controls from the Smart Import UI", () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: mockStorage,
        dispatchEvent: () => true,
      },
      configurable: true,
    });

    try {
      const userId = "user-format-prefs-1";
      // New user gets Downloadable JSON File default
      expect(getImportPromptPreferences(userId)).toEqual(
        DEFAULT_IMPORT_PROMPT_PREFERENCES
      );

      // Legacy CSV-only preference migrates cleanly to JSON File default instead of empty selection
      const migrated = sanitizeOutputFormats({
        json: { enabled: false, delivery: "file" },
        csv: { enabled: true, delivery: "file" },
        plainText: { enabled: false },
      });
      expect(migrated).toEqual(DEFAULT_OUTPUT_FORMATS);

      // Save customized JSON Text + Plain Text preferences + verify invalid values sanitize safely
      setImportPromptPreferences(userId, {
        questionCount: 999,
        language: "Spanish", // Disallowed language must fall back to English
        difficulty: "hard",
        includeExplanations: false,
        outputFormats: {
          json: { enabled: true, delivery: "text" },
          plainText: { enabled: true },
        },
      });

      const saved = getImportPromptPreferences(userId);
      expect(saved.questionCount).toBe(200);
      expect(saved.language).toBe("English");
      expect(saved.difficulty).toBe("hard");
      expect(saved.includeExplanations).toBe(false);
      expect(saved.outputFormats).toEqual({
        json: { enabled: true, delivery: "text" },
        plainText: { enabled: true },
      });

      // Round-trip via local study export/import (including legacy backup containing csv field)
      const exported = exportLocalStudyData(userId);
      expect(exported.importPromptPreferences).toEqual(saved);

      const legacyBackupPayload = {
        ...exported,
        importPromptPreferences: {
          ...saved,
          outputFormats: {
            json: { enabled: false, delivery: "file" },
            csv: { enabled: true, delivery: "text" },
            plainText: { enabled: false },
          },
        },
      };

      const secondUserId = "user-format-prefs-2";
      const imported = importLocalStudyData(
        secondUserId,
        JSON.stringify(legacyBackupPayload)
      );
      expect(imported.ok).toBe(true);
      expect(getImportPromptPreferences(secondUserId).outputFormats).toEqual(
        DEFAULT_OUTPUT_FORMATS
      );
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
      });
    }

    // Verify user-facing Smart Import & AI Prompt UI omits CSV controls and labels
    const root = process.cwd();
    const promptUi = fs.readFileSync(
      path.join(root, "components/import/ai-prompt-generator.tsx"),
      "utf8"
    );
    expect(promptUi.toLowerCase()).not.toContain("csv");
    expect(promptUi).toContain("Download Sample JSON");
    expect(promptUi).toContain("Copy Sample JSON");
    expect(promptUi).toContain("Copy Sample Text");
    expect(promptUi).toContain("Try Sample");

    const studioUi = fs.readFileSync(
      path.join(root, "components/import/universal-import-studio.tsx"),
      "utf8"
    );
    expect(studioUi).not.toContain("SAMPLE_UNIVERSAL_REVIEWER_CSV");
    expect(studioUi).not.toContain("<span>CSV</span>");
  });

  it("allows up to 3 digits, blocks 4+ digits, and validates custom question counts against 1–200", () => {
    // Valid 1-to-3 digit entries up to 200 pass cleanly
    expect(validateCustomQuestionCountInput("82", "8")).toEqual({
      displayValue: "82",
      committedCount: 82,
      warning: null,
    });
    expect(validateCustomQuestionCountInput("200", "20")).toEqual({
      displayValue: "200",
      committedCount: 200,
      warning: null,
    });

    // 3rd digit is still allowed (e.g. 82 -> 825), triggers max-200 warning, and keeps prompt count capped at 200
    expect(validateCustomQuestionCountInput("825", "82")).toEqual({
      displayValue: "825",
      committedCount: 200,
      warning: "Maximum is 200 questions.",
    });

    // 4th digit is strictly blocked (cannot enter 4 digits)
    expect(validateCustomQuestionCountInput("8250", "825")).toEqual({
      displayValue: "825",
      committedCount: 200,
      warning: "Maximum is 200 questions.",
    });
    expect(validateCustomQuestionCountInput("2005", "200")).toEqual({
      displayValue: "200",
      committedCount: 200,
      warning: "Maximum is 200 questions.",
    });

    // Pasting 4+ digits is capped to 3 digits max with max-200 validation warning
    expect(validateCustomQuestionCountInput("9999", "")).toEqual({
      displayValue: "999",
      committedCount: 200,
      warning: "Maximum is 200 questions.",
    });

    // Zero and non-digit characters are rejected cleanly
    expect(validateCustomQuestionCountInput("0", "")).toEqual({
      displayValue: "",
      committedCount: null,
      warning: "Minimum is 1 question.",
    });
    expect(validateCustomQuestionCountInput("abc", "")).toEqual({
      displayValue: "",
      committedCount: null,
      warning: "Enter numbers only (1–200).",
    });

    // Clearing the field is allowed so users can retype
    expect(validateCustomQuestionCountInput("", "25")).toEqual({
      displayValue: "",
      committedCount: null,
      warning: null,
    });
  });
});

describe("Universal Reviewer Import System — Mobile Reliability, Large Batches & Draft Persistence", () => {
  it("handles extensionless iCloud Drive / Android Downloads exports while rejecting mislabeled binary files", () => {
    // Cloud provider export without file extension and generic MIME type
    const cloudMeta = validateImportFileMeta({
      name: "BiologyReviewerExport",
      size: 4200,
      type: "application/octet-stream",
    });
    expect(cloudMeta.ok).toBe(true);
    if (cloudMeta.ok) {
      expect(cloudMeta.extension).toBe("auto");
    }

    // Valid UTF-8 JSON bytes pass magic-byte sniffing
    const validUtf8 = new TextEncoder().encode(SAMPLE_UNIVERSAL_REVIEWER_JSON);
    expect(inspectUploadedFileBytes(validUtf8, "BiologyReviewerExport").ok).toBe(
      true
    );

    // Mislabeled PDF renamed to .txt or extensionless is blocked with actionable advice
    const fakePdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const pdfSniff = inspectUploadedFileBytes(fakePdfBytes, "notes.txt");
    expect(pdfSniff.ok).toBe(false);
    if (!pdfSniff.ok) {
      expect(pdfSniff.error).toContain("PDF");
      expect(pdfSniff.suggestion).toContain("Copy AI Prompt");
    }

    // Mislabeled DOCX/ZIP archive (PK\x03\x04) is blocked
    const fakeDocxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(inspectUploadedFileBytes(fakeDocxBytes, "slides").ok).toBe(false);

    // Binary file containing NUL bytes is blocked
    const binaryBytes = new Uint8Array([0x41, 0x42, 0x00, 0x43, 0x44]);
    expect(inspectUploadedFileBytes(binaryBytes, "corrupt.txt").ok).toBe(false);
  });

  it("parses and validates a 500-question large import asynchronously without errors", async () => {
    const questions = Array.from({ length: 500 }, (_, i) => ({
      question: `Question ${i + 1}: Which metabolic pathway step corresponds to marker #${i + 1}?`,
      answer: `Verified Correct Pathway Step ${i + 1}`,
      distractors: [
        `Alternative Step A-${i + 1}`,
        `Alternative Step B-${i + 1}`,
        `Alternative Step C-${i + 1}`,
      ],
      explanation: `Detailed source-grounded explanation for question #${i + 1}.`,
      difficulty: i % 3 === 0 ? "easy" : i % 3 === 1 ? "medium" : "hard",
      sourceReference: `Chapter ${Math.floor(i / 50) + 1}, Slide ${(i % 50) + 1}`,
    }));

    const payload = JSON.stringify({
      schemaVersion: "1.0",
      title: "Comprehensive 500-Question Medical Board Bank",
      subject: "Medicine",
      tags: ["boards", "comprehensive"],
      questions,
    });

    expect(detectImportFormat(payload)).toBe("json");

    const parsed = await parseUniversalImportAsync(payload, {
      fileName: "boards-500.json",
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.draft?.questions).toHaveLength(500);

    const report = validateUniversalDraft(parsed.draft!);
    expect(report.canImport).toBe(true);
    expect(report.summary.totalDetected).toBe(500);
    expect(report.summary.readyToImportCount).toBe(500);
    expect(report.summary.multipleChoiceCompatibleCount).toBe(500);
    expect(report.summary.invalidCount).toBe(0);
    expect(report.summary.duplicateCount).toBe(0);
  });

  it("preserves pasted content and preview edits across app/tab switches and clears cleanly", () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      value: {
        sessionStorage: mockStorage,
        localStorage: mockStorage,
      },
      configurable: true,
    });

    try {
      const userId = "user-mobile-1";
      const parsed = parseUniversalImport(SAMPLE_UNIVERSAL_REVIEWER_JSON);
      expect(parsed.ok).toBe(true);

      const saved = saveSmartImportDraft(userId, {
        version: 1,
        savedAt: Date.now(),
        sourceTab: "paste",
        stage: "preview",
        pasteText: SAMPLE_UNIVERSAL_REVIEWER_JSON,
        detectedFormat: "json",
        parseWarnings: [],
        draft: parsed.draft,
        destination: {
          mode: "create",
          subjectMode: "new",
          subjectId: "",
          newSubjectName: "Biology",
          topicMode: "new",
          topicId: "",
          newTopicName: "Cellular Respiration",
          targetReviewerId: "",
          appendSectionTitle: "",
        },
      });
      expect(saved).toBe(true);

      const restored = loadSmartImportDraft(userId);
      expect(restored).not.toBeNull();
      expect(restored?.stage).toBe("preview");
      expect(restored?.draft?.title).toBe(parsed.draft?.title);
      expect(restored?.draft?.questions).toHaveLength(4);
      expect(restored?.destination.newSubjectName).toBe("Biology");

      clearSmartImportDraft(userId);
      expect(loadSmartImportDraft(userId)).toBeNull();
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
      });
    }
  });

  it("enforces iOS anti-zoom 16px rules, native mobile file picker label activation, and app-switch persistence hooks", () => {
    const root = process.cwd();
    const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    expect(css).toContain('[data-folion-import-studio="true"]');
    expect(css).toContain("font-size: 16px !important");
    expect(css).toContain("overflow-x: clip");

    const studioSrc = fs.readFileSync(
      path.join(root, "components/import/universal-import-studio.tsx"),
      "utf8"
    );
    expect(studioSrc).toContain("htmlFor={fileInputId}");
    expect(studioSrc).toContain("isTouchPicker ? undefined : DESKTOP_FILE_ACCEPT");
    expect(studioSrc).toContain("visibilitychange");
    expect(studioSrc).toContain("pagehide");
    expect(studioSrc).toContain("inspectUploadedFileBytes");
    expect(studioSrc).toContain("parseUniversalImportAsync");
  });
});
