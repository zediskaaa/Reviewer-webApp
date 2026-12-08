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
  SAMPLE_UNIVERSAL_REVIEWER_CSV,
  SAMPLE_UNIVERSAL_REVIEWER_JSON,
  SAMPLE_UNIVERSAL_REVIEWER_TXT,
  generateExternalAiPrompt,
} from "@/lib/import/prompt-generator";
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

  it("parses CSV with multiline fields, Unicode, CRLF, and mixed MC/flashcard rows", () => {
    const crlfCsv = SAMPLE_UNIVERSAL_REVIEWER_CSV.replace(/\n/g, "\r\n");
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
    expect(sampleRes.draft?.title).toBe("Cell Biology — Quick Review");
    expect(sampleRes.draft?.subject).toBe("Biology");
    expect(sampleRes.draft?.questions).toHaveLength(2);
    expect(sampleRes.draft?.questions[0]?.answer).toBe("Mitochondrion");
    expect(sampleRes.draft?.questions[0]?.distractors).toHaveLength(3);
    expect(sampleRes.draft?.questions[1]?.answer).toBe("2 ATP");
    expect(sampleRes.draft?.questions[1]?.distractors).toHaveLength(0);

    // Structured text where Q2 has choices but NO answer line: must NOT invent an answer!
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

  it("detects formats accurately across JSON, CSV, and Structured Text", () => {
    expect(detectImportFormat(SAMPLE_UNIVERSAL_REVIEWER_JSON)).toBe("json");
    expect(detectImportFormat(SAMPLE_UNIVERSAL_REVIEWER_CSV)).toBe("csv");
    expect(detectImportFormat(SAMPLE_UNIVERSAL_REVIEWER_TXT)).toBe("text");
  });
});

describe("Universal Reviewer Import System — Study Mode Integration & AI Prompt", () => {
  it("transforms imported items into unified records compatible with Flashcards, Memorize, Practice Quiz, and Exam with shuffle-safe answers", () => {
    const topicId = "00000000-0000-4000-8000-000000000099";
    const parsed = parseUniversalImport(SAMPLE_UNIVERSAL_REVIEWER_CSV);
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
    expect(promptWithMc).toContain("EXACTLY 3 distinct, plausible incorrect answers");
    expect(promptWithMc).toContain("Pharmacology");

    const promptFlashcardsOnly = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      includeDistractors: false,
      includeExplanations: false,
    });
    expect(promptFlashcardsOnly).toContain('"distractors": []');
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
