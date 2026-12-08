import type { RichTextDoc, RichTextNode } from "@/types/database";
import { normalizeDuplicateKey } from "@/lib/validation/duplicates";
import {
  MAX_EXPLANATION_TEXT_LEN,
  MAX_TAGS_COUNT,
  REQUIRED_MC_DISTRACTORS,
  sanitizeImportedTags,
  type ImportDifficulty,
} from "@/lib/import/schema";

export interface NormalizedImportQuestion {
  question: string;
  answer: string;
  distractors: string[];
  explanation: string;
  difficulty: ImportDifficulty | "";
  sourceReference: string;
  tags: string[];
}

export interface UnifiedQuestionDbRow {
  topic_id: string;
  type: "multiple_choice" | "flashcard_basic";
  question: string;
  question_json: null;
  choices:
    | Array<{ id: string; text: string }>
    | { reversible: boolean };
  answer:
    | { correctChoiceId: string }
    | { backText: string; backJson: null };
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
  sourceReference: string
): string | null {
  const parts: string[] = [];
  const cleanExp = explanation.trim();
  const cleanSource = sourceReference.trim();

  if (cleanExp) parts.push(cleanExp);
  if (cleanSource) parts.push(`Source: ${cleanSource}`);

  if (parts.length === 0) return null;
  return parts.join("\n\n").slice(0, MAX_EXPLANATION_TEXT_LEN + 300);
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

function escapeMarkdownText(text: string): string {
  return text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function headingSafeTitle(question: string, index: number): string {
  const singleLine = question.replace(/\s*\n+\s*/g, " ").trim();
  const safe = escapeMarkdownText(singleLine);
  return `${index}. ${safe.slice(0, 180)}`;
}

/**
 * Generates clean, XSS-safe Markdown study notes formatted with `###` question
 * headings so both the Reviewer Reader and Memorize (`extractMemorizeItemsFromReviewer`)
 * turn every imported Q&A item into an immediately study-ready section.
 */
export function buildImportedReviewerMarkdown(params: {
  title: string;
  description?: string;
  questions: readonly NormalizedImportQuestion[];
  startNumber?: number;
}): string {
  const lines: string[] = [];
  const cleanDesc = params.description?.trim() ?? "";

  if (cleanDesc) {
    lines.push(escapeMarkdownText(cleanDesc));
    lines.push("");
  }

  const startNum = params.startNumber ?? 1;

  params.questions.forEach((q, idx) => {
    const number = startNum + idx;
    lines.push(`### ${headingSafeTitle(q.question, number)}`);
    lines.push("");
    lines.push(`**Answer:** ${escapeMarkdownText(q.answer.trim())}`);

    if (q.explanation.trim()) {
      lines.push("");
      lines.push(escapeMarkdownText(q.explanation.trim()));
    }

    const metaParts: string[] = [];
    if (q.difficulty) {
      metaParts.push(
        `Difficulty: ${q.difficulty.charAt(0).toUpperCase()}${q.difficulty.slice(1)}`
      );
    }
    if (q.sourceReference.trim()) {
      metaParts.push(`Source: ${escapeMarkdownText(q.sourceReference.trim())}`);
    }
    if (metaParts.length > 0) {
      lines.push("");
      lines.push(`*${metaParts.join(" · ")}*`);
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
    const headingText = `${idx + 1}. ${q.question.replace(/\s*\n+\s*/g, " ").trim().slice(0, 180)}`;
    nodes.push({
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: headingText }],
    });
    nodes.push({
      type: "paragraph",
      content: [
        { type: "text", text: "Answer: ", marks: [{ type: "bold" }] },
        { type: "text", text: q.answer.trim() },
      ],
    });
    if (q.explanation.trim()) {
      nodes.push({
        type: "paragraph",
        content: [{ type: "text", text: q.explanation.trim() }],
      });
    }
    if (q.sourceReference.trim()) {
      nodes.push({
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Source: ${q.sourceReference.trim()}`,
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
  const heading = params.sectionTitle.trim() || "Imported Question Bank";
  const appendedMd = buildImportedReviewerMarkdown({
    title: heading,
    questions: params.questions,
  });

  const baseContent = params.existingContent.trimEnd();
  const nextContent = baseContent
    ? `${baseContent}\n\n---\n\n## ${escapeMarkdownText(heading)}\n\n${appendedMd}`
    : `## ${escapeMarkdownText(heading)}\n\n${appendedMd}`;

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
