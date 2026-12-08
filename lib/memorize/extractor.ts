import type { RichTextDoc, RichTextNode } from "@/types/database";
import type {
  MemorizeAnswerType,
  MemorizeCustomItem,
  MemorizeDifficultyBadge,
  MemorizeItem,
  MemorizeItemKind,
  MemorizeSourceKind,
} from "@/types/memorize";
import {
  cleanEducationalText,
  normalizeDifficulty,
  normalizeImportAnswerType,
  sanitizeAcceptedAnswers,
  sanitizeImportSequenceData,
  separateEmbeddedQuestionMetadata,
  stripDecorativeMarkdown,
  stripLeadingStructuralLabel,
} from "@/lib/import/schema";
import {
  computeMemorizeContentHash,
  extractKeywordsFromText,
} from "@/lib/memorize/tokenizer";

const MAX_CHUNK_WORDS = 95;
const MIN_ITEM_CHARS = 8;

export interface ReviewerSourceContext {
  reviewerId: string;
  reviewerTitle: string;
  topicId?: string;
  topicName?: string;
  subjectId?: string;
  subjectName?: string;
  content: string;
  content_json?: RichTextDoc | null;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function cleanLine(text: string): string {
  return text.replace(/[ \t]+/g, " ").trim();
}

function nodeToPlainText(node: RichTextNode | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "studyImage") return "";
  if (!Array.isArray(node.content)) return "";
  return node.content.map((child) => nodeToPlainText(child)).join("");
}

function extractListItemLines(listNode: RichTextNode): string[] {
  if (!Array.isArray(listNode.content)) return [];
  const items: string[] = [];
  for (const li of listNode.content) {
    if (li.type !== "listItem" && li.type !== "taskItem") continue;
    const parts: string[] = [];
    for (const child of li.content ?? []) {
      const txt = cleanLine(stripDecorativeMarkdown(nodeToPlainText(child)));
      if (txt) parts.push(txt);
    }
    const merged = parts.join(" — ").trim();
    if (merged.length >= 1) {
      items.push(merged);
    }
  }
  return items;
}

interface ExtractedTableData {
  headers: string[];
  rows: string[];
}

function isTableHeaderRow(row: RichTextNode): boolean {
  if (!Array.isArray(row.content) || row.content.length === 0) return false;
  const headerCells = row.content.filter((c) => c.type === "tableHeader").length;
  return headerCells > 0 && headerCells >= Math.ceil(row.content.length / 2);
}

function extractTableData(tableNode: RichTextNode): ExtractedTableData {
  if (!Array.isArray(tableNode.content)) return { headers: [], rows: [] };
  const headers: string[] = [];
  const rows: string[] = [];

  for (let rowIdx = 0; rowIdx < tableNode.content.length; rowIdx += 1) {
    const row = tableNode.content[rowIdx];
    if (!row || row.type !== "tableRow" || !Array.isArray(row.content)) continue;
    const cells = row.content
      .map((cell) => cleanLine(stripDecorativeMarkdown(nodeToPlainText(cell))))
      .filter(Boolean);
    if (cells.length === 0) continue;

    // Exclude table header rows (<th>) from memorizable data/sequence rows
    if (isTableHeaderRow(row)) {
      if (headers.length === 0) {
        headers.push(...cells);
      }
      continue;
    }

    if (cells.length >= 2) {
      rows.push(`${cells[0]}: ${cells.slice(1).join(" · ")}`);
    } else if (cells[0]) {
      rows.push(cells[0]);
    }
  }

  return { headers, rows };
}

function parseMarkdownPipeTable(block: string): ExtractedTableData | null {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return null;

  const isSeparatorLine = (line: string) =>
    /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(line);

  if (!lines[1] || !isSeparatorLine(lines[1])) return null;

  const splitCells = (line: string) =>
    line
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => cleanLine(stripDecorativeMarkdown(c)))
      .filter(Boolean);

  const headers = splitCells(lines[0] ?? "");
  const rows: string[] = [];
  for (let i = 2; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || isSeparatorLine(line)) continue;
    const cells = splitCells(line);
    if (cells.length >= 2) {
      rows.push(`${cells[0]}: ${cells.slice(1).join(" · ")}`);
    } else if (cells[0]) {
      rows.push(cells[0]);
    }
  }

  if (rows.length === 0) return null;
  return { headers, rows };
}

// ============================================================================
// STRUCTURED Q&A & METADATA SEPARATION HELPERS
// ============================================================================

const QA_ANSWER_PREFIX_RE =
  /^(?:\*{0,2})(?:correct\s+answer|answer|ans|key)(?:\*{0,2})\s*:\s*(.*)$/i;
const QA_EXPLANATION_PREFIX_RE =
  /^(?:\*{0,2})(?:explanation|rationale|why)(?:\*{0,2})\s*:\s*(.*)$/i;
const QA_VARIANTS_PREFIX_RE =
  /^(?:\*{0,2})(?:accepted\s+(?:answers?|variants?)|variants?)(?:\*{0,2})\s*:\s*(.*)$/i;
const QA_METADATA_LINE_RE =
  /^(?:\*{0,2})(?:type|answer\s+type|difficulty|level|source(?:\s+reference)?|reference|ref)(?:\*{0,2})\s*:/i;
const DOC_METADATA_LINE_RE =
  /^(?:\*{0,2})(?:reviewer\s+title|title|subject|course|category|topic|description|summary|overview|tags?)(?:\*{0,2})\s*:/i;

function isDocumentMetadataBlock(rawBlock: string): boolean {
  const lines = rawBlock
    .split(/\r?\n/)
    .map((l) => stripDecorativeMarkdown(l).trim())
    .filter(Boolean);
  if (lines.length === 0) return true;
  if (lines.every((l) => /^[-=*_]{3,}$/.test(l))) return true;
  return lines.every((l) => DOC_METADATA_LINE_RE.test(l));
}

function parseMetadataLine(rawLine: string): {
  matched: boolean;
  difficulty?: MemorizeDifficultyBadge;
  sourceReference?: string;
  answerType?: MemorizeAnswerType;
} {
  const cleaned = stripDecorativeMarkdown(rawLine).trim();
  if (!cleaned || !QA_METADATA_LINE_RE.test(cleaned)) {
    return { matched: false };
  }

  let difficulty: MemorizeDifficultyBadge | undefined;
  let sourceReference: string | undefined;
  let answerType: MemorizeAnswerType | undefined;
  let matchedAny = false;

  const segments = cleaned.split(/\s*(?:·|\||•)\s*/);
  for (const seg of segments) {
    const s = seg.trim();
    const diffM = s.match(/^(?:difficulty|level)\s*:\s*(.+)$/i);
    if (diffM?.[1]) {
      const norm = normalizeDifficulty(diffM[1]);
      if (norm) {
        difficulty = norm;
        matchedAny = true;
        continue;
      }
    }
    const srcM = s.match(/^(?:source(?:\s+reference)?|reference|ref)\s*:\s*(.+)$/i);
    if (srcM?.[1]) {
      sourceReference = srcM[1].trim();
      matchedAny = true;
      continue;
    }
    const typeM = s.match(/^(?:answer\s+type|type)\s*:\s*(.+)$/i);
    if (typeM?.[1]) {
      const normType = normalizeImportAnswerType(typeM[1]);
      if (normType) {
        answerType = normType;
        matchedAny = true;
        continue;
      }
    }
  }

  return { matched: matchedAny, difficulty, sourceReference, answerType };
}

function isPureMetadataBlock(rawBlock: string): boolean {
  const lines = rawBlock
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return true;
  return lines.every((line) => parseMetadataLine(line).matched);
}

function cleanQuestionHeadingTitle(rawHeading: string): string {
  const cleaned = stripDecorativeMarkdown(rawHeading).trim();
  // Strip redundant numbering prefix ("1. What is..." -> "What is...") for clean card headings
  const strippedNum = cleaned.replace(/^(?:\d+\s*[.):]\s+|(?:question|q)\s*\d*\s*[:.)-]\s+)/i, "").trim();
  return strippedNum || cleaned;
}

interface ParsedQaSection {
  answer: string;
  explanation?: string;
  difficulty?: MemorizeDifficultyBadge;
  sourceReference?: string;
  answerType?: MemorizeAnswerType;
  acceptedAnswers?: string[];
  sequenceItems?: string[];
  orderRequired?: boolean;
}

interface QaBodyChunk {
  kind: "text" | "orderedList" | "bulletList";
  text: string;
  listItems?: string[];
}

function parseStructuredQaSection(chunks: readonly QaBodyChunk[]): ParsedQaSection | null {
  if (chunks.length === 0) return null;

  // Verify this section actually begins with an explicit Answer: block
  const firstTextChunk = chunks[0];
  if (!firstTextChunk || firstTextChunk.kind !== "text") return null;

  const firstLines = firstTextChunk.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (firstLines.length === 0) return null;

  const firstCleaned = stripDecorativeMarkdown(firstLines[0]!);
  if (!QA_ANSWER_PREFIX_RE.test(firstCleaned)) return null;

  const answerParts: string[] = [];
  const explanationParts: string[] = [];
  let difficulty: MemorizeDifficultyBadge | undefined;
  let sourceReference: string | undefined;
  let answerType: MemorizeAnswerType | undefined;
  let acceptedAnswers: string[] = [];
  let sequenceItems: string[] | undefined;
  let orderRequired: boolean | undefined;
  let seenExplanation = false;

  const absorbMeta = (rawLine: string): boolean => {
    const parsed = parseMetadataLine(rawLine);
    if (!parsed.matched) return false;
    if (parsed.difficulty && !difficulty) difficulty = parsed.difficulty;
    if (parsed.sourceReference && !sourceReference) {
      sourceReference = parsed.sourceReference;
    }
    if (parsed.answerType && !answerType) answerType = parsed.answerType;
    return true;
  };

  for (let idx = 0; idx < chunks.length; idx += 1) {
    const chunk = chunks[idx]!;

    if (chunk.kind === "orderedList" || chunk.kind === "bulletList") {
      const cleanList = (chunk.listItems ?? [])
        .map((s) => cleanEducationalText(s))
        .filter((s) => s.length > 0 && !parseMetadataLine(s).matched);
      if (!seenExplanation && cleanList.length >= 2 && !sequenceItems) {
        sequenceItems = cleanList;
        orderRequired = chunk.kind === "orderedList";
      } else if (seenExplanation && cleanList.length > 0) {
        explanationParts.push(
          cleanList
            .map((s, i) => (chunk.kind === "orderedList" ? `${i + 1}. ${s}` : `• ${s}`))
            .join("\n")
        );
      }
      continue;
    }

    const rawText = chunk.text.trim();
    if (!rawText) continue;

    // Check if the entire text chunk is a pure metadata line (Difficulty / Source / Type)
    if (isPureMetadataBlock(rawText)) {
      for (const line of rawText.split(/\r?\n/)) {
        absorbMeta(line);
      }
      continue;
    }

    // Check Accepted variants line
    const variantsMatch = stripDecorativeMarkdown(rawText).match(QA_VARIANTS_PREFIX_RE);
    if (variantsMatch?.[1]) {
      acceptedAnswers = sanitizeAcceptedAnswers(variantsMatch[1]);
      continue;
    }

    // Check explicit Explanation: block
    const expMatch = stripDecorativeMarkdown(rawText).match(QA_EXPLANATION_PREFIX_RE);
    if (expMatch) {
      seenExplanation = true;
      const body = stripLeadingStructuralLabel(
        stripDecorativeMarkdown(rawText),
        "explanation"
      );
      if (body) explanationParts.push(body);
      continue;
    }

    // First chunk is the Answer block (may contain single or multiline answer or legacy embedded metadata)
    if (idx === 0) {
      const strippedFirst = stripLeadingStructuralLabel(
        stripDecorativeMarkdown(rawText),
        "answer"
      );
      const separated = separateEmbeddedQuestionMetadata({
        answer: strippedFirst,
      });
      if (separated.answer) answerParts.push(separated.answer);
      if (separated.explanation) {
        seenExplanation = true;
        explanationParts.push(separated.explanation);
      }
      if (separated.difficulty) difficulty = separated.difficulty;
      if (separated.sourceReference) sourceReference = separated.sourceReference;
      if (separated.answerType) answerType = separated.answerType;

      // Detect if the answer block itself contains an explicit list
      if (!sequenceItems && separated.answer) {
        const listCheck = inferExplicitListFromText(separated.answer);
        if (listCheck) {
          sequenceItems = listCheck.items;
          orderRequired = listCheck.ordered;
        }
      }
      continue;
    }

    // Check if a subsequent chunk is an inline Markdown list belonging to the answer (before Explanation)
    if (!seenExplanation && !sequenceItems) {
      const listCheck = inferExplicitListFromText(stripDecorativeMarkdown(rawText));
      if (listCheck) {
        sequenceItems = listCheck.items;
        orderRequired = listCheck.ordered;
        continue;
      }
    }

    // Legacy imported reviewers placed the explanation directly below `**Answer:**`
    // without an explicit `**Explanation:**` prefix. Separate it cleanly into `explanation`!
    const separatedExtra = separateEmbeddedQuestionMetadata({
      answer: "",
      explanation: stripDecorativeMarkdown(rawText),
    });
    if (separatedExtra.difficulty && !difficulty) difficulty = separatedExtra.difficulty;
    if (separatedExtra.sourceReference && !sourceReference) {
      sourceReference = separatedExtra.sourceReference;
    }
    if (separatedExtra.answerType && !answerType) answerType = separatedExtra.answerType;
    if (separatedExtra.explanation) {
      seenExplanation = true;
      explanationParts.push(separatedExtra.explanation);
    }
  }

  const finalAnswer =
    answerParts.join("\n\n").trim() ||
    (sequenceItems && sequenceItems.length >= 2
      ? sequenceItems
          .map((item, i) => (orderRequired ? `${i + 1}. ${item}` : `• ${item}`))
          .join("\n")
      : "");

  if (!finalAnswer) return null;

  const finalExplanation = explanationParts.join("\n\n").trim() || undefined;
  const cleanSequence = sequenceItems
    ? sanitizeImportSequenceData({
        items: sequenceItems,
        ordered: orderRequired ?? true,
      })
    : null;

  return {
    answer: finalAnswer,
    explanation: finalExplanation,
    difficulty,
    sourceReference,
    answerType,
    acceptedAnswers:
      acceptedAnswers.length > 0
        ? sanitizeAcceptedAnswers(acceptedAnswers, finalAnswer)
        : undefined,
    sequenceItems: cleanSequence?.items,
    orderRequired: cleanSequence?.ordered,
  };
}

function inferExplicitListFromText(text: string): {
  items: string[];
  ordered: boolean;
} | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) return null;

  // Reject lines that are pure metadata (Difficulty/Source)
  if (lines.some((line) => parseMetadataLine(line).matched)) {
    return null;
  }

  // Detect explicitly numbered/ordered lines (1. ..., 2) ..., Step 1: ...)
  const numberedMatches = lines.filter((line) =>
    /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[ivxlcdm]+[.)]\s+)/i.test(line)
  );
  if (numberedMatches.length >= Math.ceil(lines.length * 0.7)) {
    const cleaned = lines
      .map((line) =>
        cleanEducationalText(
          line.replace(
            /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[ivxlcdm]+[.)]\s+)/i,
            ""
          )
        )
      )
      .filter((s) => s.length > 0 && !parseMetadataLine(s).matched);
    if (cleaned.length >= 2) {
      return { items: cleaned, ordered: true };
    }
  }

  // Detect bulleted / dashed enumerations (- ..., * ..., • ...)
  const bulletMatches = lines.filter((line) => /^[-*•▪▸]\s+/.test(line));
  if (bulletMatches.length >= Math.ceil(lines.length * 0.7)) {
    const cleaned = lines
      .map((line) => cleanEducationalText(line.replace(/^[-*•▪▸]\s+/, "")))
      .filter((s) => s.length > 0 && !parseMetadataLine(s).matched);
    if (cleaned.length >= 2) {
      return { items: cleaned, ordered: false };
    }
  }

  return null;
}

function inferTextKind(text: string): {
  kind: MemorizeItemKind;
  sequenceItems?: string[];
  orderRequired?: boolean;
  hasExplicitSequence?: boolean;
} {
  const explicitList = inferExplicitListFromText(text);
  if (explicitList) {
    return {
      kind: explicitList.ordered ? "sequence" : "enumeration",
      sequenceItems: explicitList.items,
      orderRequired: explicitList.ordered,
      hasExplicitSequence: true,
    };
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Detect concise definition pattern ("Term — definition" or "Term: definition" or "X is ...")
  if (lines.length === 1 && countWords(text) <= 42) {
    if (
      /^[^:]{2,55}:\s+\S+/.test(text) ||
      /\s+(?:is|are|refers to|means|ay)\s+/i.test(text)
    ) {
      return { kind: "definition" };
    }
  }

  return { kind: "passage" };
}

function deriveTitleFromText(text: string, fallback: string): string {
  const firstLine =
    text
      .split(/\r?\n/)
      .find((l) => l.trim().length > 0)
      ?.trim() ?? "";
  if (!firstLine) return fallback;

  const colonIdx = firstLine.indexOf(":");
  if (colonIdx > 2 && colonIdx <= 48) {
    return firstLine.slice(0, colonIdx).trim();
  }
  const dashIdx = firstLine.indexOf(" — ");
  if (dashIdx > 2 && dashIdx <= 48) {
    return firstLine.slice(0, dashIdx).trim();
  }

  const words = firstLine.split(/\s+/).slice(0, 7).join(" ");
  return words.length < firstLine.length ? `${words}…` : words;
}

function buildItem(
  baseId: string,
  title: string,
  text: string,
  sourceKind: MemorizeSourceKind,
  opts: {
    kind?: MemorizeItemKind;
    isQuestionItem?: boolean;
    answer?: string;
    acceptedAnswers?: string[];
    explanation?: string;
    difficulty?: MemorizeDifficultyBadge;
    sourceReference?: string;
    answerType?: MemorizeAnswerType;
    hasExplicitSequence?: boolean;
    sequenceItems?: string[];
    orderRequired?: boolean;
    tableHeaders?: string[];
    keywords?: string[];
    reviewerId?: string;
    reviewerTitle?: string;
    topicId?: string;
    topicName?: string;
    subjectId?: string;
    subjectName?: string;
    sectionIndex?: number;
  } = {}
): MemorizeItem {
  const trimmed = text.trim();
  const inferred = opts.kind
    ? {
        kind: opts.kind,
        sequenceItems: opts.sequenceItems,
        orderRequired: opts.orderRequired,
        hasExplicitSequence:
          opts.hasExplicitSequence ??
          Boolean(opts.sequenceItems && opts.sequenceItems.length >= 2),
      }
    : inferTextKind(trimmed);

  const sequenceItems = opts.sequenceItems ?? inferred.sequenceItems;
  const orderRequired = opts.orderRequired ?? inferred.orderRequired;
  const hasExplicitSequence =
    opts.hasExplicitSequence ??
    inferred.hasExplicitSequence ??
    Boolean(sequenceItems && sequenceItems.length >= 2);

  const hashSource =
    sequenceItems && sequenceItems.length > 0
      ? `${inferred.kind}|${sequenceItems.join("\n")}`
      : trimmed;

  return {
    id: baseId,
    title: title.trim() || deriveTitleFromText(trimmed, "Memorize item"),
    text: trimmed,
    contentHash: computeMemorizeContentHash(hashSource),
    kind: inferred.kind,
    isQuestionItem: opts.isQuestionItem,
    answer: opts.answer ?? (opts.isQuestionItem ? trimmed : undefined),
    acceptedAnswers:
      opts.acceptedAnswers && opts.acceptedAnswers.length > 0
        ? opts.acceptedAnswers
        : undefined,
    explanation: opts.explanation?.trim() || undefined,
    difficulty: opts.difficulty,
    sourceReference: opts.sourceReference?.trim() || undefined,
    answerType: opts.answerType,
    hasExplicitSequence: hasExplicitSequence || undefined,
    sequenceItems:
      sequenceItems && sequenceItems.length >= 2 ? sequenceItems : undefined,
    orderRequired:
      sequenceItems && sequenceItems.length >= 2 ? orderRequired : undefined,
    tableHeaders:
      opts.tableHeaders && opts.tableHeaders.length > 0
        ? opts.tableHeaders
        : undefined,
    keywords:
      opts.keywords && opts.keywords.length > 0
        ? opts.keywords
        : extractKeywordsFromText(trimmed),
    sourceKind,
    reviewerId: opts.reviewerId,
    reviewerTitle: opts.reviewerTitle,
    topicId: opts.topicId,
    topicName: opts.topicName,
    subjectId: opts.subjectId,
    subjectName: opts.subjectName,
    sectionIndex: opts.sectionIndex,
  };
}

/**
 * Creates a MemorizeItem from a contextual text selection or manually pasted text.
 * Preserves line breaks, enumerations, formulas, and scientific terminology.
 */
export function buildMemorizeItemFromSelection(params: {
  text: string;
  title?: string;
  sourceKind?: MemorizeSourceKind;
  reviewerId?: string;
  reviewerTitle?: string;
  topicId?: string;
  topicName?: string;
  subjectId?: string;
  subjectName?: string;
  explicitSequenceItems?: string[];
  orderRequired?: boolean;
}): MemorizeItem | null {
  const trimmed = stripDecorativeMarkdown(params.text).trim();
  const explicitSeq = params.explicitSequenceItems
    ?.map((s) => cleanEducationalText(s))
    .filter(Boolean);

  if (explicitSeq && explicitSeq.length >= 2) {
    const joined = explicitSeq
      .map((item, idx) =>
        params.orderRequired !== false ? `${idx + 1}. ${item}` : `• ${item}`
      )
      .join("\n");
    const hash = computeMemorizeContentHash(joined);
    return buildItem(
      `${params.sourceKind ?? "manual"}:${hash}`,
      params.title?.trim() ||
        deriveTitleFromText(explicitSeq[0] ?? "", "Sequence"),
      joined,
      params.sourceKind ?? "manual",
      {
        kind: params.orderRequired !== false ? "sequence" : "enumeration",
        hasExplicitSequence: true,
        sequenceItems: explicitSeq,
        orderRequired: params.orderRequired !== false,
        reviewerId: params.reviewerId,
        reviewerTitle: params.reviewerTitle,
        topicId: params.topicId,
        topicName: params.topicName,
        subjectId: params.subjectId,
        subjectName: params.subjectName,
      }
    );
  }

  const minSelectionChars =
    (params.sourceKind ?? "selection") === "selection" ? MIN_ITEM_CHARS : 2;
  if (trimmed.length < minSelectionChars) return null;

  const hash = computeMemorizeContentHash(trimmed);
  const scopePrefix = params.reviewerId
    ? `sel:${params.reviewerId}:${hash}`
    : `${params.sourceKind ?? "manual"}:${hash}`;

  return buildItem(
    scopePrefix,
    params.title?.trim() ||
      deriveTitleFromText(trimmed, params.reviewerTitle ?? "Selected note"),
    trimmed,
    params.sourceKind ?? "selection",
    {
      orderRequired: params.orderRequired,
      reviewerId: params.reviewerId,
      reviewerTitle: params.reviewerTitle,
      topicId: params.topicId,
      topicName: params.topicName,
      subjectId: params.subjectId,
      subjectName: params.subjectName,
    }
  );
}

/**
 * Converts a saved custom manual item into a live MemorizeItem.
 */
export function customItemToMemorizeItem(
  custom: MemorizeCustomItem,
  context?: { subjectName?: string; topicName?: string }
): MemorizeItem {
  return buildItem(custom.id, custom.title, custom.text, "manual", {
    kind: custom.kind,
    hasExplicitSequence: Boolean(
      custom.sequenceItems && custom.sequenceItems.length >= 2
    ),
    sequenceItems: custom.sequenceItems,
    orderRequired: custom.orderRequired,
    keywords: custom.keywords,
    subjectId: custom.subjectId,
    subjectName: context?.subjectName,
    topicId: custom.topicId,
    topicName: context?.topicName,
  });
}

/**
 * Intelligently segments a Folionz reviewer (Tiptap RichTextDoc or Markdown)
 * into clean, strictly separated memorization items:
 * - Recognizes imported/AI-generated Q&A reviewers and separates Question, Clean Answer,
 *   Optional Structured Sequence, Explanation, Difficulty, and Source Reference.
 * - Never turns reviewer titles, descriptions, introductory preambles, or metadata
 *   into independent study questions.
 * - Preserves standard user-authored notes (headings, paragraphs, ordered/bullet lists,
 *   and tables) cleanly without breaking short scientific/numerical answers.
 */
export function extractMemorizeItemsFromReviewer(
  reviewer: ReviewerSourceContext
): MemorizeItem[] {
  if (reviewer.content_json?.content && reviewer.content_json.content.length > 0) {
    const items = extractFromRichTextDoc(reviewer.content_json, reviewer);
    if (items.length > 0) return items;
  }

  return extractFromMarkdown(reviewer.content ?? "", reviewer);
}

function detectRichTextHasQaSections(nodes: readonly RichTextNode[]): boolean {
  let seenHeading = false;
  for (const node of nodes) {
    if (node.type === "heading") {
      seenHeading = true;
      continue;
    }
    if (seenHeading && node.type === "paragraph") {
      const txt = stripDecorativeMarkdown(cleanLine(nodeToPlainText(node)));
      if (QA_ANSWER_PREFIX_RE.test(txt)) return true;
    }
  }
  return false;
}

function extractFromRichTextDoc(
  doc: RichTextDoc,
  reviewer: ReviewerSourceContext
): MemorizeItem[] {
  const nodes = doc.content ?? [];
  const hasQaSections = detectRichTextHasQaSections(nodes);

  // Segment nodes by headings so Q&A sections are parsed atomically without bleeding metadata/explanations
  interface RichSection {
    heading: string;
    headingLevel: number;
    isPreHeading: boolean;
    nodes: RichTextNode[];
  }

  const sections: RichSection[] = [];
  let current: RichSection = {
    heading: reviewer.reviewerTitle,
    headingLevel: 0,
    isPreHeading: true,
    nodes: [],
  };

  for (const node of nodes) {
    if (node.type === "heading") {
      if (current.nodes.length > 0) {
        sections.push(current);
      }
      const headingText = cleanLine(nodeToPlainText(node));
      const rawLvl = Number(node.attrs?.level ?? 2);
      current = {
        heading: headingText || reviewer.reviewerTitle,
        headingLevel: Number.isFinite(rawLvl) ? rawLvl : 2,
        isPreHeading: false,
        nodes: [],
      };
      continue;
    }
    if (node.type === "horizontalRule") continue;
    current.nodes.push(node);
  }
  if (current.nodes.length > 0) {
    sections.push(current);
  }

  const firstQaSectionIdx = sections.findIndex((sec) => {
    if (sec.isPreHeading || sec.nodes.length === 0) return false;
    const firstNode = sec.nodes[0];
    if (!firstNode || firstNode.type !== "paragraph") return false;
    const firstLine = cleanLine(nodeToPlainText(firstNode)).split("\n")[0] ?? "";
    return QA_ANSWER_PREFIX_RE.test(stripDecorativeMarkdown(firstLine));
  });

  const results: MemorizeItem[] = [];
  let sectionIndex = 0;

  for (let secIdx = 0; secIdx < sections.length; secIdx += 1) {
    const section = sections[secIdx]!;
    // Never turn pre-heading descriptions or document H1/H2 title preambles before Q1 into study items!
    if (
      hasQaSections &&
      firstQaSectionIdx >= 0 &&
      secIdx < firstQaSectionIdx &&
      (section.isPreHeading || section.headingLevel <= 2)
    ) {
      continue;
    }

    // Attempt structured Q&A section parsing first
    const qaChunks: QaBodyChunk[] = [];
    for (const node of section.nodes) {
      if (node.type === "orderedList" || node.type === "bulletList" || node.type === "taskList") {
        const listItems = extractListItemLines(node);
        if (listItems.length > 0) {
          qaChunks.push({
            kind: node.type === "orderedList" ? "orderedList" : "bulletList",
            text: listItems.join("\n"),
            listItems,
          });
        }
      } else if (
        node.type === "paragraph" ||
        node.type === "blockquote" ||
        node.type === "callout" ||
        node.type === "codeBlock"
      ) {
        const txt =
          node.type === "codeBlock"
            ? nodeToPlainText(node).trim()
            : cleanLine(nodeToPlainText(node));
        if (txt) {
          qaChunks.push({ kind: "text", text: txt });
        }
      }
    }

    const parsedQa = !section.isPreHeading
      ? parseStructuredQaSection(qaChunks)
      : null;

    if (parsedQa) {
      const idx = sectionIndex++;
      const hasSeq = Boolean(
        parsedQa.sequenceItems && parsedQa.sequenceItems.length >= 2
      );
      const kind: MemorizeItemKind = hasSeq
        ? parsedQa.orderRequired !== false
          ? "sequence"
          : "enumeration"
        : inferTextKind(parsedQa.answer).kind;
      results.push(
        buildItem(
          `rev:${reviewer.reviewerId}:s${idx}`,
          cleanQuestionHeadingTitle(section.heading),
          parsedQa.answer,
          "section",
          {
            kind,
            isQuestionItem: true,
            answer: parsedQa.answer,
            acceptedAnswers: parsedQa.acceptedAnswers,
            explanation: parsedQa.explanation,
            difficulty: parsedQa.difficulty,
            sourceReference: parsedQa.sourceReference,
            answerType: parsedQa.answerType,
            hasExplicitSequence: hasSeq,
            sequenceItems: parsedQa.sequenceItems,
            orderRequired: parsedQa.orderRequired,
            reviewerId: reviewer.reviewerId,
            reviewerTitle: reviewer.reviewerTitle,
            topicId: reviewer.topicId,
            topicName: reviewer.topicName,
            subjectId: reviewer.subjectId,
            subjectName: reviewer.subjectName,
            sectionIndex: idx,
          }
        )
      );
      continue;
    }

    // Standard non-Q&A RichText section extraction (paragraphs, lists, tables)
    let paragraphBuffer: string[] = [];

    const flushParagraphBuffer = () => {
      if (paragraphBuffer.length === 0) return;
      const text = paragraphBuffer.join("\n\n").trim();
      paragraphBuffer = [];
      if (text.length < MIN_ITEM_CHARS) return;
      if (isDocumentMetadataBlock(text) || isPureMetadataBlock(text)) return;
      const idx = sectionIndex++;
      results.push(
        buildItem(
          `rev:${reviewer.reviewerId}:s${idx}`,
          section.heading,
          text,
          "section",
          {
            reviewerId: reviewer.reviewerId,
            reviewerTitle: reviewer.reviewerTitle,
            topicId: reviewer.topicId,
            topicName: reviewer.topicName,
            subjectId: reviewer.subjectId,
            subjectName: reviewer.subjectName,
            sectionIndex: idx,
          }
        )
      );
    };

    for (const node of section.nodes) {
      if (
        node.type === "orderedList" ||
        node.type === "bulletList" ||
        node.type === "taskList"
      ) {
        flushParagraphBuffer();
        const listItems = extractListItemLines(node);
        if (listItems.length >= 2) {
          const orderRequired = node.type === "orderedList";
          const idx = sectionIndex++;
          const formattedText = listItems
            .map((item, i) => (orderRequired ? `${i + 1}. ${item}` : `• ${item}`))
            .join("\n");
          results.push(
            buildItem(
              `rev:${reviewer.reviewerId}:s${idx}`,
              section.heading,
              formattedText,
              "section",
              {
                kind: orderRequired ? "sequence" : "enumeration",
                hasExplicitSequence: true,
                sequenceItems: listItems,
                orderRequired,
                reviewerId: reviewer.reviewerId,
                reviewerTitle: reviewer.reviewerTitle,
                topicId: reviewer.topicId,
                topicName: reviewer.topicName,
                subjectId: reviewer.subjectId,
                subjectName: reviewer.subjectName,
                sectionIndex: idx,
              }
            )
          );
        } else if (
          listItems.length === 1 &&
          listItems[0] &&
          listItems[0].length >= MIN_ITEM_CHARS
        ) {
          paragraphBuffer.push(listItems[0]);
        }
        continue;
      }

      if (node.type === "table") {
        flushParagraphBuffer();
        const tableData = extractTableData(node);
        if (tableData.rows.length >= 1) {
          const idx = sectionIndex++;
          results.push(
            buildItem(
              `rev:${reviewer.reviewerId}:s${idx}`,
              section.heading,
              tableData.rows.join("\n"),
              "section",
              {
                kind: "passage",
                hasExplicitSequence: false,
                tableHeaders: tableData.headers,
                reviewerId: reviewer.reviewerId,
                reviewerTitle: reviewer.reviewerTitle,
                topicId: reviewer.topicId,
                topicName: reviewer.topicName,
                subjectId: reviewer.subjectId,
                subjectName: reviewer.subjectName,
                sectionIndex: idx,
              }
            )
          );
        }
        continue;
      }

      if (
        node.type === "paragraph" ||
        node.type === "blockquote" ||
        node.type === "callout" ||
        node.type === "codeBlock"
      ) {
        const text =
          node.type === "codeBlock"
            ? nodeToPlainText(node).trim()
            : cleanLine(stripDecorativeMarkdown(nodeToPlainText(node)));
        if (!text || text.length < MIN_ITEM_CHARS) continue;
        if (isDocumentMetadataBlock(text) || isPureMetadataBlock(text)) continue;

        const bufferedWords = countWords(paragraphBuffer.join(" "));
        const nextWords = countWords(text);
        if (
          paragraphBuffer.length > 0 &&
          bufferedWords + nextWords > MAX_CHUNK_WORDS
        ) {
          flushParagraphBuffer();
        }
        paragraphBuffer.push(text);
        if (countWords(paragraphBuffer.join(" ")) >= MAX_CHUNK_WORDS) {
          flushParagraphBuffer();
        }
      }
    }

    flushParagraphBuffer();
  }

  return results;
}

function extractFromMarkdown(
  markdown: string,
  reviewer: ReviewerSourceContext
): MemorizeItem[] {
  const blocks = markdown
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  interface MarkdownSection {
    heading: string;
    headingLevel: number;
    isPreHeading: boolean;
    blocks: string[];
  }

  const sections: MarkdownSection[] = [];
  let current: MarkdownSection = {
    heading: reviewer.reviewerTitle,
    headingLevel: 0,
    isPreHeading: true,
    blocks: [],
  };

  for (const block of blocks) {
    if (/^[-=*_]{3,}$/.test(block)) continue;
    const headingMatch = block.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      if (current.blocks.length > 0) {
        sections.push(current);
      }
      current = {
        heading: stripDecorativeMarkdown(headingMatch[2]).trim(),
        headingLevel: headingMatch[1].length,
        isPreHeading: false,
        blocks: [],
      };
      continue;
    }
    current.blocks.push(block);
  }
  if (current.blocks.length > 0) {
    sections.push(current);
  }

  // Detect whether this reviewer contains structured Q&A sections
  const firstQaSectionIdx = sections.findIndex((sec) => {
    if (sec.isPreHeading || sec.blocks.length === 0) return false;
    const firstLine = sec.blocks[0]!.split(/\r?\n/)[0] ?? "";
    return QA_ANSWER_PREFIX_RE.test(stripDecorativeMarkdown(firstLine));
  });
  const hasQaSections = firstQaSectionIdx >= 0;

  const results: MemorizeItem[] = [];
  let sectionIndex = 0;

  for (let secIdx = 0; secIdx < sections.length; secIdx += 1) {
    const section = sections[secIdx]!;
    // Reviewer titles, descriptions, and intro paragraphs before Q&A sections
    // must NEVER become independent study questions or memorization cards!
    if (
      hasQaSections &&
      secIdx < firstQaSectionIdx &&
      (section.isPreHeading || section.headingLevel <= 2)
    ) {
      continue;
    }

    // Attempt structured Q&A section parsing first
    const qaChunks: QaBodyChunk[] = section.blocks.map((rawBlock) => ({
      kind: "text",
      text: rawBlock,
    }));
    const parsedQa = !section.isPreHeading
      ? parseStructuredQaSection(qaChunks)
      : null;

    if (parsedQa) {
      const idx = sectionIndex++;
      const hasSeq = Boolean(
        parsedQa.sequenceItems && parsedQa.sequenceItems.length >= 2
      );
      const kind: MemorizeItemKind = hasSeq
        ? parsedQa.orderRequired !== false
          ? "sequence"
          : "enumeration"
        : inferTextKind(parsedQa.answer).kind;
      results.push(
        buildItem(
          `rev:${reviewer.reviewerId}:s${idx}`,
          cleanQuestionHeadingTitle(section.heading),
          parsedQa.answer,
          "section",
          {
            kind,
            isQuestionItem: true,
            answer: parsedQa.answer,
            acceptedAnswers: parsedQa.acceptedAnswers,
            explanation: parsedQa.explanation,
            difficulty: parsedQa.difficulty,
            sourceReference: parsedQa.sourceReference,
            answerType: parsedQa.answerType,
            hasExplicitSequence: hasSeq,
            sequenceItems: parsedQa.sequenceItems,
            orderRequired: parsedQa.orderRequired,
            reviewerId: reviewer.reviewerId,
            reviewerTitle: reviewer.reviewerTitle,
            topicId: reviewer.topicId,
            topicName: reviewer.topicName,
            subjectId: reviewer.subjectId,
            subjectName: reviewer.subjectName,
            sectionIndex: idx,
          }
        )
      );
      continue;
    }

    // Standard non-Q&A Markdown section extraction
    let paragraphBuffer: string[] = [];

    const flushBuffer = () => {
      if (paragraphBuffer.length === 0) return;
      const text = paragraphBuffer.join("\n\n").trim();
      paragraphBuffer = [];
      if (text.length < MIN_ITEM_CHARS) return;
      if (isDocumentMetadataBlock(text) || isPureMetadataBlock(text)) return;
      const idx = sectionIndex++;
      results.push(
        buildItem(
          `rev:${reviewer.reviewerId}:s${idx}`,
          section.heading,
          text,
          "section",
          {
            reviewerId: reviewer.reviewerId,
            reviewerTitle: reviewer.reviewerTitle,
            topicId: reviewer.topicId,
            topicName: reviewer.topicName,
            subjectId: reviewer.subjectId,
            subjectName: reviewer.subjectName,
            sectionIndex: idx,
          }
        )
      );
    };

    for (const block of section.blocks) {
      if (isDocumentMetadataBlock(block) || isPureMetadataBlock(block)) continue;

      const cleanedBlock = stripDecorativeMarkdown(block);
      if (cleanedBlock.length < MIN_ITEM_CHARS) continue;

      const mdTable = parseMarkdownPipeTable(cleanedBlock);
      if (mdTable) {
        flushBuffer();
        const idx = sectionIndex++;
        results.push(
          buildItem(
            `rev:${reviewer.reviewerId}:s${idx}`,
            section.heading,
            mdTable.rows.join("\n"),
            "section",
            {
              kind: "passage",
              hasExplicitSequence: false,
              tableHeaders: mdTable.headers,
              reviewerId: reviewer.reviewerId,
              reviewerTitle: reviewer.reviewerTitle,
              topicId: reviewer.topicId,
              topicName: reviewer.topicName,
              subjectId: reviewer.subjectId,
              subjectName: reviewer.subjectName,
              sectionIndex: idx,
            }
          )
        );
        continue;
      }

      const inferred = inferTextKind(cleanedBlock);
      if (inferred.kind === "sequence" || inferred.kind === "enumeration") {
        flushBuffer();
        const idx = sectionIndex++;
        results.push(
          buildItem(
            `rev:${reviewer.reviewerId}:s${idx}`,
            section.heading,
            cleanedBlock,
            "section",
            {
              kind: inferred.kind,
              hasExplicitSequence: true,
              sequenceItems: inferred.sequenceItems,
              orderRequired: inferred.orderRequired,
              reviewerId: reviewer.reviewerId,
              reviewerTitle: reviewer.reviewerTitle,
              topicId: reviewer.topicId,
              topicName: reviewer.topicName,
              subjectId: reviewer.subjectId,
              subjectName: reviewer.subjectName,
              sectionIndex: idx,
            }
          )
        );
        continue;
      }

      const bufferedWords = countWords(paragraphBuffer.join(" "));
      const nextWords = countWords(cleanedBlock);
      if (
        paragraphBuffer.length > 0 &&
        bufferedWords + nextWords > MAX_CHUNK_WORDS
      ) {
        flushBuffer();
      }
      paragraphBuffer.push(cleanedBlock);
      if (countWords(paragraphBuffer.join(" ")) >= MAX_CHUNK_WORDS) {
        flushBuffer();
      }
    }

    flushBuffer();
  }

  return results;
}
