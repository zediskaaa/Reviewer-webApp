import type { RichTextDoc, RichTextNode } from "@/types/database";
import { normalizeDuplicateKey } from "@/lib/validation/duplicates";
import {
  MAX_ENUMERATION_ITEMS,
  MAX_EXPLANATION_TEXT_LEN,
  MAX_TAGS_COUNT,
  REQUIRED_MC_DISTRACTORS,
  cleanEducationalText,
  sanitizeAcceptedAnswers,
  sanitizeImportSequenceData,
  sanitizeImportedTags,
  type ImportAnswerType,
  type ImportDifficulty,
  type ImportMatchingPair,
  type ImportModifiedTrueOrFalseData,
  type ImportQuestionType,
  type ImportSequenceData,
} from "@/lib/import/schema";

export interface NormalizedImportQuestion {
  question: string;
  answer: string;
  distractors: string[];
  explanation: string;
  difficulty: ImportDifficulty | "";
  sourceReference: string;
  tags: string[];
  answerType?: ImportAnswerType | "";
  acceptedAnswers?: string[];
  sequence?: ImportSequenceData | null;
  questionType?: ImportQuestionType | "";
  modifiedTrueOrFalse?: ImportModifiedTrueOrFalseData | null;
  matchingPairs?: ImportMatchingPair[] | null;
}

type ImportItem = { id: string; text: string };

export interface UnifiedQuestionDbRow {
  topic_id: string;
  type:
    | "multiple_choice"
    | "flashcard_basic"
    | "identification"
    | "modified_true_or_false"
    | "enumeration"
    | "matching";
  question: string;
  question_json: null;
  choices:
    | ImportItem[]
    | { reversible: boolean }
    | { underlinedTerm: string }
    | { prompts: ImportItem[]; options: ImportItem[] }
    | null;
  answer:
    | { correctChoiceId: string }
    | { backText: string; backJson: null }
    | { acceptedAnswers: string[]; caseSensitive: false }
    | { isTrue: boolean; acceptedCorrections?: string[]; caseSensitive: false }
    | { items: Array<{ accepted: string[] }>; ordered: boolean; caseSensitive: false }
    | { pairs: Record<string, string> };
  explanation: string | null;
  explanation_json: null;
  tags: string[];
}

const CHOICE_IDS = ["a", "b", "c", "d"] as const;

/**
 * Deterministic 32-bit FNV-1a hash so initial choice placement is balanced across A–D
 * while still randomized safely per quiz session via `prepareQuestionForQuiz`.
 */
function stableHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function extractValidDistinctDistractors(
  answer: string,
  distractors: readonly string[]
): string[] {
  const answerKey = normalizeDuplicateKey(answer);
  const seen = new Set<string>();
  const valid: string[] = [];

  for (const raw of distractors) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeDuplicateKey(trimmed);
    if (answerKey && key === answerKey) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push(trimmed);
  }

  return valid;
}

export function formatCombinedExplanation(
  explanation: string,
  _sourceReference: string
): string | null {
  // Source / page references are intentionally not stored in the explanation.
  const cleanExp = explanation.trim();
  if (!cleanExp) return null;
  return cleanExp.slice(0, MAX_EXPLANATION_TEXT_LEN + 300);
}

/**
 * Transforms a validated Universal Reviewer question into ONE unified `public.questions`
 * record compatible across all applicable Folionz study modes without duplicating rows:
 *
 * - 3 distinct valid distractors -> `multiple_choice` (works in Flashcards, Memorize via
 *   synced reviewer sheet, Practice Quiz, and Exam with safe ID-based choice shuffling)
 * - < 3 distinct valid distractors -> `flashcard_basic` (works in Flashcards and Memorize
 *   without polluting multiple-choice quiz/exam pools)
 */
export function transformUniversalQuestionToDbRow(
  item: NormalizedImportQuestion,
  topicId: string,
  reviewerTags: readonly string[]
): UnifiedQuestionDbRow {
  const validDistractors = extractValidDistinctDistractors(
    item.answer,
    item.distractors
  );
  const combinedTags = sanitizeImportedTags([
    ...item.tags,
    ...reviewerTags,
    ...(item.difficulty ? [item.difficulty] : []),
  ]).slice(0, MAX_TAGS_COUNT);

  const explanation = formatCombinedExplanation(
    item.explanation,
    item.sourceReference
  );

  const typedRow = buildTypedQuestionRow(item);
  if (typedRow) {
    return {
      topic_id: topicId,
      question: item.question.trim(),
      question_json: null,
      explanation,
      explanation_json: null,
      tags: combinedTags,
      ...typedRow,
    };
  }

  if (validDistractors.length === REQUIRED_MC_DISTRACTORS) {
    // Distribute initial correct position evenly across a–d using a deterministic slot
    const correctSlot = stableHash(`${item.question}::${item.answer}`) % 4;
    const orderedTexts: string[] = [];
    let distractorCursor = 0;

    for (let slot = 0; slot < 4; slot += 1) {
      if (slot === correctSlot) {
        orderedTexts.push(item.answer.trim());
      } else {
        orderedTexts.push(validDistractors[distractorCursor]!);
        distractorCursor += 1;
      }
    }

    const choices = orderedTexts.map((text, idx) => ({
      id: CHOICE_IDS[idx]!,
      text,
    }));
    const correctChoiceId = CHOICE_IDS[correctSlot]!;

    return {
      topic_id: topicId,
      type: "multiple_choice",
      question: item.question.trim(),
      question_json: null,
      choices,
      answer: { correctChoiceId },
      explanation,
      explanation_json: null,
      tags: combinedTags,
    };
  }

  return {
    topic_id: topicId,
    type: "flashcard_basic",
    question: item.question.trim(),
    question_json: null,
    choices: { reversible: false },
    answer: {
      backText: item.answer.trim(),
      backJson: null,
    },
    explanation,
    explanation_json: null,
    tags: combinedTags,
  };
}

function uniqueTexts(values: readonly string[], limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const text = raw.trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Builds the native record for an explicitly typed import (Identification,
 * Modified True or False, Enumeration, Matching Type). Returns null when the
 * item has no explicit type or its structure is incomplete, so the caller falls
 * back to the automatic multiple-choice / flashcard behavior.
 */
function buildTypedQuestionRow(
  item: NormalizedImportQuestion
): Pick<UnifiedQuestionDbRow, "type" | "choices" | "answer"> | null {
  switch (item.questionType) {
    case "identification": {
      const accepted = uniqueTexts(
        [item.answer, ...(item.acceptedAnswers ?? [])],
        20
      );
      if (accepted.length === 0) return null;
      return {
        type: "identification",
        choices: null,
        answer: { acceptedAnswers: accepted, caseSensitive: false },
      };
    }
    case "modified_true_or_false": {
      const data = item.modifiedTrueOrFalse;
      if (!data) return null;
      const corrections = uniqueTexts(data.corrections, 20);
      if (!data.isTrue && corrections.length === 0) return null;
      return {
        type: "modified_true_or_false",
        choices: data.underlinedTerm ? { underlinedTerm: data.underlinedTerm } : null,
        answer: data.isTrue
          ? { isTrue: true, caseSensitive: false }
          : { isTrue: false, acceptedCorrections: corrections, caseSensitive: false },
      };
    }
    case "enumeration": {
      const seq = sanitizeImportSequenceData(item.sequence);
      if (!seq) return null;
      return {
        type: "enumeration",
        choices: null,
        answer: {
          items: seq.items
            .slice(0, MAX_ENUMERATION_ITEMS)
            .map((text) => ({ accepted: [text] })),
          ordered: seq.ordered,
          caseSensitive: false,
        },
      };
    }
    case "matching": {
      const pairs = item.matchingPairs ?? [];
      if (pairs.length < 2) return null;
      const prompts = pairs.map((p, idx) => ({ id: `p${idx + 1}`, text: p.prompt }));
      const optionTexts = uniqueTexts(
        pairs.map((p) => p.match),
        15
      );
      // Deterministic shuffle so the options are not listed in answer order.
      const shuffled = [...optionTexts].sort(
        (a, b) =>
          stableHash(`${item.question}::${a}`) - stableHash(`${item.question}::${b}`)
      );
      const options = shuffled.map((text, idx) => ({ id: `o${idx + 1}`, text }));
      const optionIdByKey = new Map(options.map((o) => [o.text.toLowerCase(), o.id]));
      const answerPairs: Record<string, string> = {};
      pairs.forEach((p, idx) => {
        const optionId = optionIdByKey.get(p.match.trim().toLowerCase());
        if (optionId) answerPairs[`p${idx + 1}`] = optionId;
      });
      if (options.length < 2 || Object.keys(answerPairs).length !== prompts.length) {
        return null;
      }
      return {
        type: "matching",
        choices: { prompts, options },
        answer: { pairs: answerPairs },
      };
    }
    default:
      return null;
  }
}

const ANSWER_TYPE_DISPLAY_LABELS: Record<ImportAnswerType, string> = {
  single_word: "Single word",
  short_phrase: "Short phrase",
  numerical: "Numerical",
  definition: "Definition",
  long_explanation: "Long explanation",
  enumeration: "Enumeration",
  ordered_sequence: "Ordered sequence",
  procedure: "Step-by-step procedure",
  unordered_list: "Unordered list",
};

function safeMarkdownBodyText(text: string): string {
  // Preserve math/scientific inequalities (`4°C <= 5°C`, `x < y`) intact while
  // stripping any stray HTML tag fragments; MarkdownReader also enforces `skipHtml`.
  return cleanEducationalText(text);
}

function headingSafeTitle(question: string, index: number): string {
  const singleLine = safeMarkdownBodyText(question)
    .replace(/\s*\n+\s*/g, " ")
    .trim();
  return `${index}. ${singleLine.slice(0, 180)}`;
}

function formatQuestionMetaLine(q: NormalizedImportQuestion): string {
  const metaParts: string[] = [];
  if (q.answerType && ANSWER_TYPE_DISPLAY_LABELS[q.answerType]) {
    metaParts.push(`Type: ${ANSWER_TYPE_DISPLAY_LABELS[q.answerType]}`);
  }
  if (q.difficulty) {
    metaParts.push(
      `Difficulty: ${q.difficulty.charAt(0).toUpperCase()}${q.difficulty.slice(1)}`
    );
  }
  if (q.sourceReference.trim()) {
    metaParts.push(`Source: ${safeMarkdownBodyText(q.sourceReference.trim())}`);
  }
  return metaParts.join(" · ");
}

/**
 * Generates clean, XSS-safe, structurally separated Markdown study notes:
 * - Reviewer description is rendered in a blockquote preamble separated by `---`
 *   so Memorize NEVER treats reviewer metadata as an independent study question.
 * - Each question cleanly separates `**Answer:**`, optional structured list items
 *   (ordered `1.` or unordered `-`), optional `**Accepted variants:**`, explicit
 *   `**Explanation:**`, and `*Difficulty / Source*` supplementary metadata.
 */
export function buildImportedReviewerMarkdown(params: {
  title: string;
  description?: string;
  questions: readonly NormalizedImportQuestion[];
  startNumber?: number;
}): string {
  const lines: string[] = [];
  const cleanDesc = safeMarkdownBodyText(params.description ?? "");

  if (cleanDesc) {
    const quotedDesc = cleanDesc
      .split("\n")
      .map((l) => `> ${l}`.trimEnd())
      .join("\n");
    lines.push(quotedDesc);
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  const startNum = params.startNumber ?? 1;

  params.questions.forEach((q, idx) => {
    const number = startNum + idx;
    const cleanAnswer = cleanEducationalText(q.answer, "answer");
    const cleanExplanation = cleanEducationalText(q.explanation, "explanation");
    const cleanSequence = sanitizeImportSequenceData(q.sequence);
    const cleanVariants = sanitizeAcceptedAnswers(q.acceptedAnswers, cleanAnswer);
    const metaLine = formatQuestionMetaLine(q);

    lines.push(`### ${headingSafeTitle(q.question, number)}`);
    lines.push("");
    if (q.questionType === "modified_true_or_false" && q.modifiedTrueOrFalse?.underlinedTerm) {
      lines.push(`**Underlined term:** ${safeMarkdownBodyText(q.modifiedTrueOrFalse.underlinedTerm)}`);
      lines.push("");
    }
    lines.push(`**Answer:** ${cleanAnswer}`);

    if (cleanSequence && cleanSequence.items.length >= 2) {
      lines.push("");
      cleanSequence.items.forEach((step, stepIdx) => {
        lines.push(cleanSequence.ordered ? `${stepIdx + 1}. ${step}` : `- ${step}`);
      });
    }

    if (cleanVariants.length > 0) {
      lines.push("");
      lines.push(`**Accepted variants:** ${cleanVariants.join(" | ")}`);
    }

    if (cleanExplanation) {
      lines.push("");
      lines.push(`**Explanation:** ${cleanExplanation}`);
    }

    if (metaLine) {
      lines.push("");
      lines.push(`*${metaLine}*`);
    }

    lines.push("");
  });

  return lines.join("\n").trim();
}

function buildAppendedRichTextNodes(
  sectionTitle: string,
  questions: readonly NormalizedImportQuestion[]
): RichTextNode[] {
  const nodes: RichTextNode[] = [
    { type: "horizontalRule" },
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: sectionTitle }],
    },
  ];

  questions.forEach((q, idx) => {
    const cleanAnswer = cleanEducationalText(q.answer, "answer");
    const cleanExplanation = cleanEducationalText(q.explanation, "explanation");
    const cleanSequence = sanitizeImportSequenceData(q.sequence);
    const cleanVariants = sanitizeAcceptedAnswers(q.acceptedAnswers, cleanAnswer);
    const metaLine = formatQuestionMetaLine(q);

    const headingText = `${idx + 1}. ${safeMarkdownBodyText(q.question).replace(/\s*\n+\s*/g, " ").trim().slice(0, 180)}`;
    nodes.push({
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: headingText }],
    });
    nodes.push({
      type: "paragraph",
      content: [
        { type: "text", text: "Answer: ", marks: [{ type: "bold" }] },
        { type: "text", text: cleanAnswer },
      ],
    });
    if (cleanSequence && cleanSequence.items.length >= 2) {
      nodes.push({
        type: cleanSequence.ordered ? "orderedList" : "bulletList",
        content: cleanSequence.items.map((step) => ({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: step }],
            },
          ],
        })),
      });
    }
    if (cleanVariants.length > 0) {
      nodes.push({
        type: "paragraph",
        content: [
          { type: "text", text: "Accepted variants: ", marks: [{ type: "bold" }] },
          { type: "text", text: cleanVariants.join(" | ") },
        ],
      });
    }
    if (cleanExplanation) {
      nodes.push({
        type: "paragraph",
        content: [
          { type: "text", text: "Explanation: ", marks: [{ type: "bold" }] },
          { type: "text", text: cleanExplanation },
        ],
      });
    }
    if (metaLine) {
      nodes.push({
        type: "paragraph",
        content: [
          {
            type: "text",
            text: metaLine,
            marks: [{ type: "italic" }],
          },
        ],
      });
    }
  });

  return nodes;
}

/**
 * Safely appends newly imported study items to an existing reviewer's Markdown
 * and (if present) TipTap RichTextDoc without overwriting existing content or images.
 */
export function appendImportedContentToReviewer(params: {
  existingContent: string;
  existingContentJson: RichTextDoc | null;
  sectionTitle: string;
  questions: readonly NormalizedImportQuestion[];
}): { content: string; content_json: RichTextDoc | null } {
  const heading = safeMarkdownBodyText(params.sectionTitle) || "Imported Question Bank";
  const appendedMd = buildImportedReviewerMarkdown({
    title: heading,
    questions: params.questions,
  });

  const baseContent = params.existingContent.trimEnd();
  const nextContent = baseContent
    ? `${baseContent}\n\n---\n\n## ${heading}\n\n${appendedMd}`
    : `## ${heading}\n\n${appendedMd}`;

  let nextJson: RichTextDoc | null = params.existingContentJson;
  if (
    params.existingContentJson &&
    params.existingContentJson.type === "doc" &&
    Array.isArray(params.existingContentJson.content)
  ) {
    nextJson = {
      type: "doc",
      content: [
        ...params.existingContentJson.content,
        ...buildAppendedRichTextNodes(heading, params.questions),
      ],
    };
  }

  return {
    content: nextContent,
    content_json: nextJson,
  };
}
