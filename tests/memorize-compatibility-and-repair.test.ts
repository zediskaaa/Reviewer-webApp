import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  cleanEducationalText,
  separateEmbeddedQuestionMetadata,
} from "@/lib/import/schema";
import { parseUniversalImport } from "@/lib/import/parser";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  generateExternalAiPrompt,
} from "@/lib/import/prompt-generator";
import {
  appendImportedContentToReviewer,
  buildImportedReviewerMarkdown,
} from "@/lib/import/transform";
import { validateUniversalDraft } from "@/lib/import/validator";
import { analyzeReviewerForRepair } from "@/lib/import/repair";
import {
  extractMemorizeItemsFromReviewer,
  type ReviewerSourceContext,
} from "@/lib/memorize/extractor";
import {
  evaluateMemorizeModeCompatibility,
  resolveModeForItemCompatibility,
} from "@/lib/memorize/compatibility";
import {
  evaluateTypeFromMemory,
  evaluateTypeFromMemoryWithVariants,
} from "@/lib/memorize/comparison";
import { tokenizeMemorizeText } from "@/lib/memorize/tokenizer";
import { computeTargetHiddenCount } from "@/lib/memorize/progressive";
import { markdownToRichTextDoc } from "@/lib/rich-text/schema";
import type { MemorizeItem, MemorizeTypeCheckOptions } from "@/types/memorize";

const DEFAULT_CHECK_OPTS: MemorizeTypeCheckOptions = {
  method: "exact",
  ignoreCase: true,
  ignorePunctuation: true,
  allowMinorSpelling: true,
};

function makeReviewerContext(
  content: string,
  opts: Partial<ReviewerSourceContext> = {}
): ReviewerSourceContext {
  return {
    reviewerId: opts.reviewerId ?? "rev-test-1",
    reviewerTitle: opts.reviewerTitle ?? "Food Safety & Biology Reviewer",
    topicId: opts.topicId ?? "topic-1",
    topicName: opts.topicName ?? "Core Concepts",
    subjectId: opts.subjectId ?? "subj-1",
    subjectName: opts.subjectName ?? "Science",
    content,
    content_json:
      opts.content_json !== undefined
        ? opts.content_json
        : markdownToRichTextDoc(content),
  };
}

describe("Content separation, Markdown hygiene & scientific preservation", () => {
  it("strips decorative Markdown and duplicate structural labels while preserving scientific notation and legitimate terms", () => {
    expect(cleanEducationalText("**Answer:** **4°C or below**", "answer")).toBe(
      "4°C or below"
    );
    expect(
      cleanEducationalText(
        "Explanation: *Explanation:* H₂O &lt;= 4°C",
        "explanation"
      )
    ).toBe("H₂O <= 4°C");
    // Preserves legitimate occurrences of words like "source", "answer", "difficulty", "explanation" inside educational text
    expect(
      cleanEducationalText(
        "The primary energy source for cellular respiration is glucose, and a clear explanation links ATP yield to oxygen availability."
      )
    ).toBe(
      "The primary energy source for cellular respiration is glucose, and a clear explanation links ATP yield to oxygen availability."
    );
    // Preserves formulas & inequalities
    expect(cleanEducationalText("pH &lt; 7 indicates acidity (H+ &gt; OH-)")).toBe(
      "pH < 7 indicates acidity (H+ > OH-)"
    );
  });

  it("separates accidentally combined answer, explanation, difficulty, and source metadata", () => {
    const separated = separateEmbeddedQuestionMetadata({
      answer:
        "Answer: 4°C or below\nExplanation: Keeping cold foods at or below 4°C slows bacterial multiplication.\n*Difficulty: Easy · Source: FDA Food Code 2022*",
    });

    expect(separated.answer).toBe("4°C or below");
    expect(separated.explanation).toBe(
      "Keeping cold foods at or below 4°C slows bacterial multiplication."
    );
    expect(separated.difficulty).toBe("easy");
    expect(separated.sourceReference).toBe("FDA Food Code 2022");
  });

  it("keeps degree units like 4°C and 98.6°F as single atomic protected tokens", () => {
    const tokens = tokenizeMemorizeText("Keep food at 4°C or below (98.6°F max).");
    const words = tokens.filter((t) => t.kind === "word");
    const tempC = words.find((w) => w.raw === "4°C");
    const tempF = words.find((w) => w.raw === "98.6°F");

    expect(tempC).toBeDefined();
    expect(tempC?.protectedTerm).toBe(true);
    expect(tempF).toBeDefined();
    expect(tempF?.protectedTerm).toBe(true);
    // Must never split "4°C" into "4°" and "C"
    expect(words.some((w) => w.raw === "C")).toBe(false);
  });
});

describe("JSON & Plain Text AI import normalization and prompt builder", () => {
  it("normalizes JSON and Plain Text imports into the same structured internal model and never treats intros/descriptions as questions", () => {
    const jsonInput = JSON.stringify({
      subject: "Food Microbiology",
      category: "Cold Chain",
      title: "Temperature Danger Zone",
      description:
        "This comprehensive reviewer covers cold holding limits, pathogen growth, and thawing procedures.",
      questions: [
        {
          question: "What is the safe cold-holding temperature for perishable food?",
          answer: "4°C or below",
          answerType: "numerical",
          acceptedAnswers: ["<= 4°C", "≤ 4°C", "4 degrees Celsius or below"],
          distractors: ["10°C or below", "15°C or below", "21°C or below"],
          explanation:
            "Refrigeration at 4°C or below inhibits most foodborne pathogens from multiplying rapidly.",
          difficulty: "easy",
          sourceReference: "Lecture 2, Slide 8",
        },
        {
          question: "Arrange the four stages of mitosis in chronological order.",
          answer: "Prophase, Metaphase, Anaphase, Telophase",
          answerType: "ordered_sequence",
          sequence: {
            items: ["Prophase", "Metaphase", "Anaphase", "Telophase"],
            ordered: true,
          },
          distractors: [
            "Metaphase, Prophase, Telophase, Anaphase",
            "Telophase, Anaphase, Metaphase, Prophase",
            "Anaphase, Prophase, Metaphase, Telophase",
          ],
          explanation:
            "Chromosomes condense, align at the metaphase plate, separate toward opposite poles, and reform nuclei.",
          difficulty: "medium",
          sourceReference: "Chapter 5, Mitosis",
        },
        {
          question: "Name the three primary modes of heat transfer.",
          answer: "Conduction, Convection, Radiation",
          answerType: "enumeration",
          sequence: {
            items: ["Conduction", "Convection", "Radiation"],
            ordered: false,
          },
          distractors: [
            "Sublimation, Deposition, Fusion",
            "Diffusion, Osmosis, Filtration",
            "Reflection, Refraction, Diffraction",
          ],
          explanation:
            "Thermal energy transfers via direct contact, fluid movement, or electromagnetic waves.",
          difficulty: "easy",
          sourceReference: "Thermodynamics Notes p. 4",
        },
      ],
    });

    const plainTextInput = `Subject: Food Microbiology
Category: Cold Chain
Title: Temperature Danger Zone
Description: This comprehensive reviewer covers cold holding limits, pathogen growth, and thawing procedures.

Welcome! Read this introductory overview before studying the questions below.

Q1: What is the safe cold-holding temperature for perishable food?
Answer: **4°C or below**
Answer Type: numerical
Accepted Answers: <= 4°C | ≤ 4°C | 4 degrees Celsius or below
Distractors:
- 10°C or below
- 15°C or below
- 21°C or below
Explanation: Refrigeration at 4°C or below inhibits most foodborne pathogens from multiplying rapidly.
Difficulty: Easy
Source: Lecture 2, Slide 8

Q2: Arrange the four stages of mitosis in chronological order.
Answer: Prophase, Metaphase, Anaphase, Telophase
Answer Type: ordered_sequence
Sequence (ordered):
1. Prophase
2. Metaphase
3. Anaphase
4. Telophase
Distractors:
- Metaphase, Prophase, Telophase, Anaphase
- Telophase, Anaphase, Metaphase, Prophase
- Anaphase, Prophase, Metaphase, Telophase
Explanation: Chromosomes condense, align at the metaphase plate, separate toward opposite poles, and reform nuclei.
Difficulty: Medium
Source: Chapter 5, Mitosis

Q3: Name the three primary modes of heat transfer.
Answer: Conduction, Convection, Radiation
Answer Type: enumeration
Sequence (any order):
- Conduction
- Convection
- Radiation
Distractors:
- Sublimation, Deposition, Fusion
- Diffusion, Osmosis, Filtration
- Reflection, Refraction, Diffraction
Explanation: Thermal energy transfers via direct contact, fluid movement, or electromagnetic waves.
Difficulty: Easy
Source: Thermodynamics Notes p. 4`;

    const parsedJson = parseUniversalImport(jsonInput);
    const parsedText = parseUniversalImport(plainTextInput);

    expect(parsedJson.ok).toBe(true);
    expect(parsedText.ok).toBe(true);
    expect(parsedJson.draft).toBeDefined();
    expect(parsedText.draft).toBeDefined();

    // Neither parser may turn title, description, or introductory paragraph into a question
    expect(parsedJson.draft?.questions).toHaveLength(3);
    expect(parsedText.draft?.questions).toHaveLength(3);
    expect(parsedText.draft?.title).toBe("Temperature Danger Zone");
    expect(parsedText.draft?.description).toContain("cold holding limits");

    // Both formats normalize into identical structured fields
    for (let i = 0; i < 3; i += 1) {
      const jq = parsedJson.draft!.questions[i]!;
      const tq = parsedText.draft!.questions[i]!;
      expect(tq.question).toBe(jq.question);
      expect(tq.answer).toBe(jq.answer);
      expect(tq.answerType).toBe(jq.answerType);
      expect(tq.sequence).toEqual(jq.sequence);
      expect(tq.acceptedAnswers).toEqual(jq.acceptedAnswers);
      expect(tq.explanation).toBe(jq.explanation);
      expect(tq.difficulty).toBe(jq.difficulty);
      expect(tq.sourceReference).toBe(jq.sourceReference);
    }

    // Validate Flashcards, Practice Quiz, and Exam compatibility stays 100% intact
    const validation = validateUniversalDraft(parsedText.draft!);
    expect(validation.canImport).toBe(true);
    expect(validation.summary.totalDetected).toBe(3);
    expect(validation.summary.invalidCount).toBe(0);
    expect(validation.summary.multipleChoiceCompatibleCount).toBe(3);
  });

  it("instructs external AI to enforce strict field separation and optional sequence rules in both JSON and Plain Text prompts", () => {
    const jsonPrompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionCount: 10,
      difficulty: "mixed",
      includeExplanations: true,
      subjectHint: "Biology — Cell Division",
      outputFormats: {
        json: { enabled: true, delivery: "text" },
        plainText: { enabled: false },
      },
    });

    expect(jsonPrompt).toContain("answerType");
    expect(jsonPrompt).toContain("acceptedAnswers");
    expect(jsonPrompt).toContain('"sequence"');
    expect(jsonPrompt).toContain("when the source genuinely establishes");
    expect(jsonPrompt).toContain(
      "NEVER combine the correct answer, explanation, difficulty, or source"
    );

    const textPrompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      questionCount: 10,
      difficulty: "mixed",
      includeExplanations: true,
      outputFormats: {
        json: { enabled: false, delivery: "text" },
        plainText: { enabled: true },
      },
    });

    expect(textPrompt).toContain("Answer Type:");
    expect(textPrompt).toContain("Sequence:");
    expect(textPrompt).toContain("Ordered: true");
    expect(textPrompt).toContain("avoid raw Markdown formatting symbols");
  });
});

describe("End-to-end reviewer markdown & RichText extraction for Memorize", () => {
  it("excludes reviewer descriptions and metadata from study items and extracts clean separated fields across both Markdown and RichTextDoc", () => {
    const parsed = parseUniversalImport(
      JSON.stringify({
        title: "Cell Biology & Food Safety",
        description:
          "An overview covering organelles, safe storage temperatures, mitosis, and heat transfer.",
        questions: [
          {
            question: "What molecule serves as the primary energy currency of the cell?",
            answer: "ATP",
            answerType: "single_word",
            acceptedAnswers: ["Adenosine triphosphate"],
            distractors: ["DNA", "NADH", "RNA"],
            explanation:
              "Adenosine triphosphate stores energy in its high-energy phosphate bonds.",
            difficulty: "easy",
            sourceReference: "Bio 101 Ch. 3",
          },
          {
            question: "What is the safe cold-holding temperature?",
            answer: "4°C or below",
            answerType: "numerical",
            acceptedAnswers: ["<= 4°C"],
            distractors: ["10°C", "15°C", "20°C"],
            explanation:
              "Temperatures at or below 4°C keep bacteria out of the danger zone.",
            difficulty: "easy",
            sourceReference: "Food Safety PDF p. 2",
          },
          {
            question: "List the four stages of mitosis in order.",
            answer: "Prophase, Metaphase, Anaphase, Telophase",
            answerType: "ordered_sequence",
            sequence: {
              items: ["Prophase", "Metaphase", "Anaphase", "Telophase"],
              ordered: true,
            },
            distractors: ["G1, S, G2, M", "Interphase only", "Cytokinesis only"],
            explanation: "Each phase coordinates chromosome alignment and separation.",
            difficulty: "medium",
            sourceReference: "Bio 101 Ch. 5",
          },
          {
            question: "What are the three modes of heat transfer?",
            answer: "Conduction, Convection, Radiation",
            answerType: "enumeration",
            sequence: {
              items: ["Conduction", "Convection", "Radiation"],
              ordered: false,
            },
            distractors: ["Melting, Boiling, Freezing", "A, B, C", "X, Y, Z"],
            explanation: "Heat moves via contact, fluid currents, or waves.",
            difficulty: "easy",
            sourceReference: "Physics Ch. 2",
          },
        ],
      })
    );

    const markdown = buildImportedReviewerMarkdown({
      title: parsed.draft!.title,
      description: parsed.draft!.description,
      questions: parsed.draft!.questions,
    });

    // Verify math inequalities are NOT escaped into &lt; / &gt;
    expect(markdown).not.toContain("&lt;");
    expect(markdown).not.toContain("&gt;");
    expect(markdown).toContain("<= 4°C");

    // Extract via RichTextDoc path
    const itemsFromRichText = extractMemorizeItemsFromReviewer(
      makeReviewerContext(markdown)
    );
    // Extract via plain Markdown fallback path (content_json: null)
    const itemsFromMarkdown = extractMemorizeItemsFromReviewer(
      makeReviewerContext(markdown, { content_json: null })
    );

    for (const items of [itemsFromRichText, itemsFromMarkdown]) {
      // Strictly 4 study items — description preamble NEVER becomes item #1!
      expect(items).toHaveLength(4);
      expect(items[0]?.title).not.toContain("overview");

      // Item 0: short single word "ATP" is NEVER dropped despite < 8 chars
      expect(items[0]?.isQuestionItem).toBe(true);
      expect(items[0]?.text).toBe("ATP");
      expect(items[0]?.answer).toBe("ATP");
      expect(items[0]?.answerType).toBe("single_word");
      expect(items[0]?.acceptedAnswers).toEqual(["Adenosine triphosphate"]);
      expect(items[0]?.explanation).toContain("high-energy phosphate bonds");
      expect(items[0]?.difficulty).toBe("easy");
      expect(items[0]?.sourceReference).toBe("Bio 101 Ch. 3");
      expect(items[0]?.text).not.toContain("Answer:");
      expect(items[0]?.text).not.toContain("Difficulty:");
      expect(items[0]?.text).not.toContain("Source:");

      // Item 1: numerical answer
      expect(items[1]?.text).toBe("4°C or below");
      expect(items[1]?.answerType).toBe("numerical");
      expect(items[1]?.acceptedAnswers).toEqual(["<= 4°C"]);
      expect(items[1]?.hasExplicitSequence).toBeFalsy();

      // Item 2: ordered sequence
      expect(items[2]?.hasExplicitSequence).toBe(true);
      expect(items[2]?.orderRequired).toBe(true);
      expect(items[2]?.sequenceItems).toEqual([
        "Prophase",
        "Metaphase",
        "Anaphase",
        "Telophase",
      ]);

      // Item 3: unordered enumeration
      expect(items[3]?.hasExplicitSequence).toBe(true);
      expect(items[3]?.orderRequired).toBe(false);
      expect(items[3]?.sequenceItems).toEqual([
        "Conduction",
        "Convection",
        "Radiation",
      ]);
    }

    // Verify appending questions to an existing reviewer also extracts cleanly
    const appended = appendImportedContentToReviewer({
      existingContent: markdown,
      existingContentJson: markdownToRichTextDoc(markdown),
      sectionTitle: "Added Osmosis Question",
      questions: [
        {
          question: "Define osmosis.",
          answer:
            "Osmosis is the net movement of water molecules across a selectively permeable membrane from a region of higher water potential to lower water potential.",
          answerType: "definition",
          distractors: ["A", "B", "C"],
          explanation: "Osmosis is a passive transport process requiring no ATP.",
          difficulty: "medium",
          sourceReference: "Bio 101 Ch. 4",
          tags: [],
        },
      ],
    });
    const afterAppend = extractMemorizeItemsFromReviewer(
      makeReviewerContext(appended.content, {
        content_json: appended.content_json,
      })
    );
    expect(afterAppend).toHaveLength(5);
    expect(afterAppend[4]?.answerType).toBe("definition");
    expect(afterAppend[4]?.text).toContain("selectively permeable membrane");
    expect(afterAppend[4]?.text).not.toContain("passive transport");
  });
});

describe("Intelligent Study Mode Compatibility, Content Scope & Smart Mode Switching", () => {
  function makeItem(overrides: Partial<MemorizeItem>): MemorizeItem {
    const text = overrides.text ?? overrides.answer ?? "";
    return {
      id: overrides.id ?? "item-1",
      title: overrides.title ?? "Sample Question",
      text,
      contentHash: "hash-1",
      kind: overrides.kind ?? "definition",
      isQuestionItem: overrides.isQuestionItem ?? true,
      answer: overrides.answer ?? text,
      acceptedAnswers: overrides.acceptedAnswers,
      explanation: overrides.explanation,
      difficulty: overrides.difficulty,
      sourceReference: overrides.sourceReference,
      answerType: overrides.answerType,
      hasExplicitSequence: overrides.hasExplicitSequence,
      sequenceItems: overrides.sequenceItems,
      orderRequired: overrides.orderRequired,
      keywords: overrides.keywords ?? [],
      sourceKind: "section",
    };
  }

  it("classifies single-word answers and recommends Type mode while disabling Progressive, First Letter, and Sequence", () => {
    const item = makeItem({
      title: "Where does glycolysis occur?",
      answer: "Cytosol",
      explanation: "Glycolysis takes place in the fluid portion of the cytoplasm.",
    });
    const report = evaluateMemorizeModeCompatibility(item, "answer_only");

    expect(report.answerType).toBe("single_word");
    expect(report.recommendedMode).toBe("type_memory");
    expect(report.isCompactAnswer).toBe(true);
    expect(report.startTypeInRecall).toBe(true);
    expect(report.modes.type_memory.compatible).toBe(true);
    expect(report.modes.progressive.compatible).toBe(false);
    expect(report.modes.first_letter.compatible).toBe(false);
    expect(report.modes.sequence.compatible).toBe(false);
    expect(report.modes.progressive.reason).toBeTruthy();
    expect(report.modes.first_letter.reason).toBeTruthy();
    expect(report.modes.sequence.reason).toContain("enumerations");
  });

  it("classifies numerical, temperature, and formula answers as Type-recommended and disables First Letter & Progressive", () => {
    const samples = [
      "4°C or below",
      "<= 4°C",
      "98.6°F",
      "F = ma",
      "pH < 7",
      "192.168.1.0/26",
    ];

    for (const sample of samples) {
      const report = evaluateMemorizeModeCompatibility(
        makeItem({ title: "Value question", answer: sample }),
        "answer_only"
      );
      expect(report.answerType).toBe("numerical");
      expect(report.recommendedMode).toBe("type_memory");
      expect(report.modes.progressive.compatible).toBe(false);
      expect(report.modes.first_letter.compatible).toBe(false);
      expect(report.modes.sequence.compatible).toBe(false);
      expect(report.modes.type_memory.compatible).toBe(true);
    }
  });

  it("handles short phrases cleanly: Type recommended, Progressive & Sequence disabled, First Letter enabled only when alphabetic", () => {
    const alphaPhrase = evaluateMemorizeModeCompatibility(
      makeItem({ title: "What transport requires ATP?", answer: "Active transport" }),
      "answer_only"
    );
    expect(alphaPhrase.answerType).toBe("short_phrase");
    expect(alphaPhrase.recommendedMode).toBe("type_memory");
    expect(alphaPhrase.modes.progressive.compatible).toBe(false);
    expect(alphaPhrase.modes.sequence.compatible).toBe(false);
    expect(alphaPhrase.modes.first_letter.compatible).toBe(true);

    const codePhrase = evaluateMemorizeModeCompatibility(
      makeItem({ title: "Formula of water and oxygen?", answer: "H₂O + O₂" }),
      "answer_only"
    );
    expect(codePhrase.modes.first_letter.compatible).toBe(false);
    expect(codePhrase.modes.type_memory.compatible).toBe(true);
  });

  it("enables Progressive (with distinct 25/50/75/100% counts) and First Letter for rich definitions while blocking Sequence", () => {
    const defText =
      "Photosynthesis is the biochemical process by which plants convert light energy into chemical energy stored in glucose.";
    const report = evaluateMemorizeModeCompatibility(
      makeItem({ title: "Define photosynthesis.", answer: defText }),
      "answer_only"
    );

    expect(report.answerType).toBe("definition");
    expect(report.recommendedMode).toBe("progressive");
    expect(report.modes.progressive.compatible).toBe(true);
    expect(report.modes.first_letter.compatible).toBe(true);
    expect(report.modes.type_memory.compatible).toBe(true);
    expect(report.modes.sequence.compatible).toBe(false);

    const eligible = tokenizeMemorizeText(report.effectiveText).filter(
      (t) => t.eligible && t.kind === "word"
    ).length;
    const h25 = computeTargetHiddenCount(eligible, 25);
    const h50 = computeTargetHiddenCount(eligible, 50);
    const h75 = computeTargetHiddenCount(eligible, 75);
    const h100 = computeTargetHiddenCount(eligible, 100);
    expect(h25).toBeLessThan(h50);
    expect(h50).toBeLessThan(h75);
    expect(h75).toBeLessThan(h100);
  });

  it("enables Sequence ONLY for authentic ordered procedures and unordered enumerations, distinguishing orderRequired", () => {
    const ordered = evaluateMemorizeModeCompatibility(
      makeItem({
        title: "Mitosis stages",
        answer: "1. Prophase\n2. Metaphase\n3. Anaphase\n4. Telophase",
        kind: "sequence",
        hasExplicitSequence: true,
        sequenceItems: ["Prophase", "Metaphase", "Anaphase", "Telophase"],
        orderRequired: true,
      }),
      "answer_only"
    );
    expect(ordered.recommendedMode).toBe("sequence");
    expect(ordered.modes.sequence.compatible).toBe(true);
    expect(ordered.effectiveOrderRequired).toBe(true);

    const unordered = evaluateMemorizeModeCompatibility(
      makeItem({
        title: "Modes of heat transfer",
        answer: "• Conduction\n• Convection\n• Radiation",
        kind: "enumeration",
        hasExplicitSequence: true,
        sequenceItems: ["Conduction", "Convection", "Radiation"],
        orderRequired: false,
      }),
      "answer_only"
    );
    expect(unordered.recommendedMode).toBe("sequence");
    expect(unordered.modes.sequence.compatible).toBe(true);
    expect(unordered.effectiveOrderRequired).toBe(false);

    // Multi-sentence prose paragraph MUST NEVER become a Sequence exercise
    const prose = evaluateMemorizeModeCompatibility(
      makeItem({
        title: "Explain enzyme denaturation.",
        answer:
          "High temperatures disrupt hydrogen bonds in an enzyme. As a result, the active site loses its shape. Substrate binding then fails and reaction rate drops sharply.",
        kind: "passage",
        hasExplicitSequence: false,
      }),
      "answer_only"
    );
    expect(prose.modes.sequence.compatible).toBe(false);
    expect(prose.effectiveSequenceItems).toEqual([]);
    expect(prose.preferTypeSelfAssessment).toBe(true);
  });

  it("switches Memorization Content cleanly (Answer only default, Explanation only, Answer and explanation)", () => {
    const item = makeItem({
      title: "What is the safe cold-holding temperature?",
      answer: "4°C or below",
      explanation:
        "Cold holding at or below 4°C slows microbial reproduction significantly so perishable foods remain safe throughout storage and transport before preparation.",
    });

    const ansOnly = evaluateMemorizeModeCompatibility(item, "answer_only");
    expect(ansOnly.effectiveContentScope).toBe("answer_only");
    expect(ansOnly.effectiveText).toBe("4°C or below");
    expect(ansOnly.availableContentScopes).toEqual([
      "answer_only",
      "explanation_only",
      "answer_and_explanation",
    ]);
    expect(ansOnly.modes.progressive.compatible).toBe(false);

    const expOnly = evaluateMemorizeModeCompatibility(item, "explanation_only");
    expect(expOnly.effectiveContentScope).toBe("explanation_only");
    expect(expOnly.effectiveText).toContain("slows microbial reproduction");
    expect(expOnly.modes.progressive.compatible).toBe(true);
    expect(expOnly.preferTypeSelfAssessment).toBe(true);

    const both = evaluateMemorizeModeCompatibility(item, "answer_and_explanation");
    expect(both.effectiveContentScope).toBe("answer_and_explanation");
    expect(both.effectiveText).toContain("4°C or below");
    expect(both.effectiveText).toContain("slows microbial reproduction");
    expect(both.modes.sequence.compatible).toBe(false);

    // Without an explanation, requesting explanation_only safely falls back to answer_only
    const noExpItem = makeItem({
      title: "Capital of Japan?",
      answer: "Tokyo",
    });
    const fallbackScope = evaluateMemorizeModeCompatibility(
      noExpItem,
      "explanation_only"
    );
    expect(fallbackScope.availableContentScopes).toEqual(["answer_only"]);
    expect(fallbackScope.effectiveContentScope).toBe("answer_only");
    expect(fallbackScope.effectiveText).toBe("Tokyo");
  });

  it("falls back smoothly when preferred mode is incompatible and restores it on later compatible items", () => {
    const numericalItem = makeItem({
      id: "q1",
      title: "Safe temperature?",
      answer: "4°C or below",
    });
    const definitionItem = makeItem({
      id: "q2",
      title: "Define homeostasis.",
      answer:
        "Homeostasis is the maintenance of a stable internal physiological environment despite external changes.",
    });

    const preferredMode = "progressive" as const;

    const r1 = resolveModeForItemCompatibility(
      evaluateMemorizeModeCompatibility(numericalItem, "answer_only"),
      preferredMode
    );
    expect(r1.mode).toBe("type_memory");
    expect(r1.fellBack).toBe(true);
    expect(r1.fallbackMessage).toContain("Type");

    // Moving to a compatible definition item restores user's preferred Progressive mode automatically!
    const r2 = resolveModeForItemCompatibility(
      evaluateMemorizeModeCompatibility(definitionItem, "answer_only"),
      preferredMode
    );
    expect(r2.mode).toBe("progressive");
    expect(r2.fellBack).toBe(false);
  });
});

describe("Type Mode comparison accuracy for units, signs, inequalities, formulas & variants", () => {
  it("accepts equivalent formatting and configured variants while preserving critical unit and inequality distinctions", () => {
    // Equivalent temperature formatting
    expect(
      evaluateTypeFromMemory("4°C or below", "4 °C or below", DEFAULT_CHECK_OPTS)
        .passed
    ).toBe(true);
    expect(
      evaluateTypeFromMemory(
        "4°C or below",
        "4 degrees Celsius or below",
        DEFAULT_CHECK_OPTS
      ).passed
    ).toBe(true);

    // Rejects wrong temperature unit (°F vs °C) and wrong number (8°C vs 4°C)
    expect(
      evaluateTypeFromMemory("4°C or below", "4°F or below", DEFAULT_CHECK_OPTS)
        .passed
    ).toBe(false);
    expect(
      evaluateTypeFromMemory("4°C or below", "8°C or below", DEFAULT_CHECK_OPTS)
        .passed
    ).toBe(false);

    // Preserves mathematical inequalities even when ignorePunctuation is true!
    expect(
      evaluateTypeFromMemory("<= 4°C", "≤ 4°C", DEFAULT_CHECK_OPTS).passed
    ).toBe(true);
    expect(
      evaluateTypeFromMemory("<= 4°C", ">= 4°C", DEFAULT_CHECK_OPTS).passed
    ).toBe(false);
    expect(
      evaluateTypeFromMemory("pH < 7", "pH > 7", DEFAULT_CHECK_OPTS).passed
    ).toBe(false);

    // Scientific subscript equivalence (H2O == H₂O) while rejecting wrong formula (H2O2)
    expect(
      evaluateTypeFromMemory("H₂O", "H2O", DEFAULT_CHECK_OPTS).passed
    ).toBe(true);
    expect(
      evaluateTypeFromMemory("H₂O", "H2O2", DEFAULT_CHECK_OPTS).passed
    ).toBe(false);

    // Configured acceptable answer variants
    const variantResult = evaluateTypeFromMemoryWithVariants(
      "4°C or below",
      "<= 4°C",
      DEFAULT_CHECK_OPTS,
      ["<= 4°C", "4 degrees C or lower"]
    );
    expect(variantResult.passed).toBe(true);
    expect(variantResult.accuracy).toBe(100);
    expect(variantResult.matchedVariant).toBe("<= 4°C");

    // Unrelated variant still rejected
    const wrongVariant = evaluateTypeFromMemoryWithVariants(
      "4°C or below",
      ">= 4°C",
      DEFAULT_CHECK_OPTS,
      ["<= 4°C", "4 degrees C or lower"]
    );
    expect(wrongVariant.passed).toBe(false);
  });
});

describe("Safe Existing-Data Repair Mechanism for Legacy Malformed Reviewers", () => {
  const LEGACY_MALFORMED_MARKDOWN = `# Food Safety Reviewer

This reviewer covers safe cold holding temperatures, contamination prevention, and HACCP steps.

### 1. What is the maximum safe cold-holding temperature for perishable foods?

**Answer:** Answer: &lt;= **4°C** or below

Keeping cold foods at 4°C or below slows bacterial reproduction in the temperature danger zone.

*Difficulty: Easy · Source: FDA Food Code 2022*

### 2. What are the first three steps of handwashing?

**Answer:** Wet hands with warm water, apply soap, and scrub for 20 seconds.
Difficulty: Medium · Source: Hygiene Module 1`;

  it("detects legacy issues, produces previews, supports selective confirmation, repairs cleanly, and is idempotent", () => {
    const legacyJson = markdownToRichTextDoc(LEGACY_MALFORMED_MARKDOWN);
    const plan = analyzeReviewerForRepair({
      content: LEGACY_MALFORMED_MARKDOWN,
      content_json: legacyJson,
    });

    expect(plan.hasIssues).toBe(true);
    expect(plan.issueCounts.description_as_question).toBeGreaterThanOrEqual(1);
    expect(plan.issueCounts.duplicate_label).toBeGreaterThanOrEqual(1);
    expect(plan.issueCounts.markdown_artifacts).toBeGreaterThanOrEqual(1);
    expect(plan.issueCounts.explanation_in_answer).toBeGreaterThanOrEqual(1);
    expect(plan.issueCounts.metadata_in_answer).toBeGreaterThanOrEqual(1);

    // Ambiguous changes (like labeling an unmarked explanation paragraph) are surfaced for preview
    expect(plan.changes.some((c) => c.ambiguous)).toBe(true);

    // Selective application: applying empty selection changes nothing
    const noChange = plan.applySelected(new Set<string>());
    expect(noChange.content).toBe(LEGACY_MALFORMED_MARKDOWN);
    expect(noChange.appliedCount).toBe(0);

    // Apply all confirmed changes
    const repaired = plan.applySelected(new Set(plan.changes.map((c) => c.id)));
    expect(repaired.appliedCount).toBe(plan.changes.length);
    expect(repaired.content).not.toContain("&lt;");
    expect(repaired.content).not.toContain("Answer: Answer:");
    expect(repaired.content).toContain("**Explanation:** Keeping cold foods");
    expect(repaired.content).toContain(
      "> This reviewer covers safe cold holding temperatures"
    );

    // Legitimate educational content is preserved completely
    expect(repaired.content).toContain("4°C or below");
    expect(repaired.content).toContain("Wet hands with warm water");
    expect(repaired.content).toContain("FDA Food Code 2022");

    // Repaired reviewer (both markdown and synced content_json!) extracts into clean Memorize items
    const extracted = extractMemorizeItemsFromReviewer(
      makeReviewerContext(repaired.content, {
        content_json: repaired.content_json,
      })
    );
    expect(extracted).toHaveLength(2);
    expect(extracted[0]?.text).toBe("<= 4°C or below");
    expect(extracted[0]?.explanation).toContain("slows bacterial reproduction");
    expect(extracted[0]?.difficulty).toBe("easy");
    expect(extracted[0]?.sourceReference).toBe("FDA Food Code 2022");
    expect(extracted[1]?.difficulty).toBe("medium");
    expect(extracted[1]?.sourceReference).toBe("Hygiene Module 1");

    // Idempotency: re-running repair on already-repaired markdown reports zero issues
    const secondPass = analyzeReviewerForRepair({
      content: repaired.content,
      content_json: repaired.content_json,
    });
    expect(secondPass.hasIssues).toBe(false);
    expect(secondPass.changes).toHaveLength(0);
  });

  it("never modifies clean non-Q&A regular study notes", () => {
    const normalNote = `# Networking Overview

## OSI Model Layers

1. Physical
2. Data Link
3. Network
4. Transport
5. Session
6. Presentation
7. Application

Remember that routers operate at Layer 3 and switches operate at Layer 2.`;

    const plan = analyzeReviewerForRepair({ content: normalNote });
    expect(plan.hasIssues).toBe(false);
    expect(plan.changes).toHaveLength(0);

    // Regular notes still extract properly for Memorize
    const items = extractMemorizeItemsFromReviewer(
      makeReviewerContext(normalNote)
    );
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(items[0]?.hasExplicitSequence).toBe(true);
    expect(items[0]?.sequenceItems).toHaveLength(7);
    expect(items[0]?.orderRequired).toBe(true);
  });
});

describe("MemorizeStudio UI architectural invariants", () => {
  it("removes naive deriveSequenceParts and wires smart compatibility, disabled mode explanations, post-reveal explanations, self-assessment, and Memorization Content", () => {
    const root = path.resolve(__dirname, "..");
    const studioSrc = fs.readFileSync(
      path.join(root, "components/memorize/memorize-studio.tsx"),
      "utf8"
    );

    expect(studioSrc).not.toContain("deriveSequenceParts");
    expect(studioSrc).toContain("evaluateMemorizeModeCompatibility");
    expect(studioSrc).toContain("resolveModeForItemCompatibility");
    expect(studioSrc).toContain("evaluateTypeFromMemoryWithVariants");
    expect(studioSrc).toContain("Memorization content");
    expect(studioSrc).toContain("Self-assess");
    expect(studioSrc).toContain("showPostRevealExplanation");
    expect(studioSrc).toContain("aria-disabled={!isCompatible}");
    expect(studioSrc).toContain("unavailableModeNotice");
  });
});
