import type { RichTextDoc, RichTextNode } from "@/types/database";
import {
  extractImageIdsFromDoc,
  markdownToRichTextDoc,
} from "@/lib/rich-text/schema";
import {
  cleanEducationalText,
  decodeSafeTextEntities,
  normalizeDifficulty,
  normalizeImportAnswerType,
  sanitizeAcceptedAnswers,
  separateEmbeddedQuestionMetadata,
  stripDecorativeMarkdown,
  type ImportAnswerType,
  type ImportDifficulty,
} from "@/lib/import/schema";

export type ReviewerRepairIssueKind =
  | "description_as_question"
  | "metadata_in_answer"
  | "duplicate_label"
  | "explanation_in_answer"
  | "invalid_sequence_items"
  | "markdown_artifacts";

export const REPAIR_ISSUE_LABELS: Record<ReviewerRepairIssueKind, string> = {
  description_as_question: "Description separated",
  metadata_in_answer: "Metadata separated",
  duplicate_label: "Duplicate label removed",
  explanation_in_answer: "Explanation labeled",
  invalid_sequence_items: "List items cleaned",
  markdown_artifacts: "Formatting cleaned",
};

export interface ReviewerRepairChange {
  id: string;
  sectionHeading: string;
  issueKinds: ReviewerRepairIssueKind[];
  summary: string;
  /** True when heuristic separation (such as labeling an unmarked explanation paragraph) merits user review. */
  ambiguous: boolean;
  before: string;
  after: string;
}

export interface ReviewerRepairPlan {
  hasIssues: boolean;
  isQaReviewer: boolean;
  changes: ReviewerRepairChange[];
  issueCounts: Record<ReviewerRepairIssueKind, number>;
  applySelected: (selectedChangeIds: ReadonlySet<string>) => {
    content: string;
    content_json: RichTextDoc | null;
    appliedCount: number;
  };
}

const QA_ANSWER_LINE_RE =
  /^(?:\*{0,2})(?:correct\s+answer|answer|ans|key)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const QA_EXPLANATION_LINE_RE =
  /^(?:\*{0,2})(?:explanation|rationale|why)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const QA_VARIANTS_LINE_RE =
  /^(?:\*{0,2})(?:accepted\s+(?:answers?|variants?)|variants?)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const QA_META_LINE_RE =
  /^(?:\*{0,2})(?:type|answer\s+type|difficulty|level|source(?:\s+reference)?|reference|ref)(?:\*{0,2})\s*:\*{0,2}/i;

const ANSWER_TYPE_LABELS: Record<ImportAnswerType, string> = {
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

function hasRawEntityArtifacts(text: string): boolean {
  return /&(?:lt|gt|amp|quot|#39|nbsp);/i.test(text);
}

function hasStrayMarkdownInValue(text: string): boolean {
  return /\*\*[^*]+\*\*|__[^_]+__|^\*[^*]+\*$/m.test(text);
}

function parseMetaLine(line: string): {
  matched: boolean;
  difficulty?: ImportDifficulty;
  sourceReference?: string;
  answerType?: ImportAnswerType;
} {
  const cleaned = stripDecorativeMarkdown(line).trim();
  if (!cleaned || !QA_META_LINE_RE.test(cleaned)) return { matched: false };

  let difficulty: ImportDifficulty | undefined;
  let sourceReference: string | undefined;
  let answerType: ImportAnswerType | undefined;
  let matched = false;

  for (const seg of cleaned.split(/\s*(?:·|\||•)\s*/)) {
    const s = seg.trim();
    const diffM = s.match(/^(?:difficulty|level)\s*:\s*(.+)$/i);
    if (diffM?.[1]) {
      const norm = normalizeDifficulty(diffM[1]);
      if (norm) {
        difficulty = norm;
        matched = true;
        continue;
      }
    }
    const srcM = s.match(/^(?:source(?:\s+reference)?|reference|ref)\s*:\s*(.+)$/i);
    if (srcM?.[1]) {
      sourceReference = srcM[1].trim();
      matched = true;
      continue;
    }
    const typeM = s.match(/^(?:answer\s+type|type)\s*:\s*(.+)$/i);
    if (typeM?.[1]) {
      const normType = normalizeImportAnswerType(typeM[1]);
      if (normType) {
        answerType = normType;
        matched = true;
        continue;
      }
    }
  }
  return { matched, difficulty, sourceReference, answerType };
}

function formatMetaParts(meta: {
  answerType?: ImportAnswerType | "";
  difficulty?: ImportDifficulty | "";
  sourceReference?: string;
}): string {
  const parts: string[] = [];
  if (meta.answerType && ANSWER_TYPE_LABELS[meta.answerType]) {
    parts.push(`Type: ${ANSWER_TYPE_LABELS[meta.answerType]}`);
  }
  if (meta.difficulty) {
    parts.push(
      `Difficulty: ${meta.difficulty.charAt(0).toUpperCase()}${meta.difficulty.slice(1)}`
    );
  }
  if (meta.sourceReference?.trim()) {
    parts.push(`Source: ${cleanEducationalText(meta.sourceReference)}`);
  }
  return parts.join(" · ");
}

interface MarkdownSectionSegment {
  id: string;
  isPreHeading: boolean;
  headingLine: string;
  headingText: string;
  bodyBlocks: string[];
  rawSection: string;
}

function splitMarkdownIntoSections(markdown: string): MarkdownSectionSegment[] {
  const normalized = markdown.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const segments: MarkdownSectionSegment[] = [];
  let current: {
    isPreHeading: boolean;
    headingLine: string;
    headingText: string;
    bodyBlocks: string[];
  } = {
    isPreHeading: true,
    headingLine: "",
    headingText: "Reviewer overview",
    bodyBlocks: [],
  };

  let segIndex = 0;
  const flush = () => {
    if (!current.headingLine && current.bodyBlocks.length === 0) return;
    const rawParts = current.headingLine
      ? [current.headingLine, ...current.bodyBlocks]
      : [...current.bodyBlocks];
    segments.push({
      id: `sec_${segIndex++}`,
      isPreHeading: current.isPreHeading,
      headingLine: current.headingLine,
      headingText: current.headingText,
      bodyBlocks: [...current.bodyBlocks],
      rawSection: rawParts.join("\n\n"),
    });
  };

  for (const block of blocks) {
    const headingMatch = block.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch?.[2]) {
      flush();
      current = {
        isPreHeading: false,
        headingLine: block,
        headingText: stripDecorativeMarkdown(headingMatch[2]).trim(),
        bodyBlocks: [],
      };
      continue;
    }
    current.bodyBlocks.push(block);
  }
  flush();

  return segments;
}

function repairQaSectionSegment(
  seg: MarkdownSectionSegment
): ReviewerRepairChange | null {
  if (seg.isPreHeading || seg.bodyBlocks.length === 0) return null;

  const firstBlock = seg.bodyBlocks[0]!;
  const firstLine = firstBlock.split("\n")[0] ?? "";
  if (!QA_ANSWER_LINE_RE.test(stripDecorativeMarkdown(firstLine))) {
    return null;
  }

  const issueSet = new Set<ReviewerRepairIssueKind>();
  let ambiguous = false;

  // Clean heading if legacy HTML entity escaping corrupted math/inequalities
  let repairedHeadingLine = seg.headingLine;
  if (hasRawEntityArtifacts(seg.headingLine)) {
    issueSet.add("markdown_artifacts");
    repairedHeadingLine = decodeSafeTextEntities(seg.headingLine);
  }

  let answerText = "";
  let sequenceItems: string[] = [];
  let sequenceOrdered = true;
  let acceptedVariants: string[] = [];
  const explanationParts: string[] = [];
  let difficulty: ImportDifficulty | "" = "";
  let sourceReference = "";
  let answerType: ImportAnswerType | "" = "";
  let seenExplanation = false;

  const absorbMeta = (line: string): boolean => {
    const parsed = parseMetaLine(line);
    if (!parsed.matched) return false;
    if (parsed.difficulty && !difficulty) difficulty = parsed.difficulty;
    if (parsed.sourceReference && !sourceReference) {
      sourceReference = parsed.sourceReference;
    }
    if (parsed.answerType && !answerType) answerType = parsed.answerType;
    return true;
  };

  for (let idx = 0; idx < seg.bodyBlocks.length; idx += 1) {
    const block = seg.bodyBlocks[idx]!;
    if (/^[-=*_]{3,}$/.test(block)) continue;

    // Check pure metadata block
    const blockLines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (blockLines.length > 0 && blockLines.every((l) => parseMetaLine(l).matched)) {
      if (hasRawEntityArtifacts(block)) {
        issueSet.add("markdown_artifacts");
      }
      for (const line of blockLines) absorbMeta(line);
      continue;
    }

    // Check Accepted variants block
    const varMatch = stripDecorativeMarkdown(block).match(QA_VARIANTS_LINE_RE);
    if (varMatch?.[1]) {
      acceptedVariants = sanitizeAcceptedAnswers(varMatch[1]);
      continue;
    }

    // Check explicit Explanation block
    const expMatch = stripDecorativeMarkdown(block).match(QA_EXPLANATION_LINE_RE);
    if (expMatch) {
      seenExplanation = true;
      const afterLabel = block.replace(QA_EXPLANATION_LINE_RE, "$1").trim();
      if (/^(?:\*{0,2})(?:explanation|rationale)\s*:/i.test(stripDecorativeMarkdown(afterLabel))) {
        issueSet.add("duplicate_label");
      }
      if (hasRawEntityArtifacts(afterLabel) || hasStrayMarkdownInValue(afterLabel)) {
        issueSet.add("markdown_artifacts");
      }
      const sep = separateEmbeddedQuestionMetadata({
        answer: "",
        explanation: afterLabel,
      });
      if (sep.difficulty || sep.sourceReference || sep.answerType) {
        issueSet.add("metadata_in_answer");
        if (sep.difficulty && !difficulty) difficulty = sep.difficulty;
        if (sep.sourceReference && !sourceReference) sourceReference = sep.sourceReference;
        if (sep.answerType && !answerType) answerType = sep.answerType;
      }
      if (sep.explanation) explanationParts.push(sep.explanation);
      continue;
    }

    // First block is the Answer block
    if (idx === 0) {
      const afterFirstLabel = block.replace(QA_ANSWER_LINE_RE, "$1").trim();
      if (/^(?:\*{0,2})(?:correct\s+answer|answer|ans|key)\s*:/i.test(stripDecorativeMarkdown(afterFirstLabel))) {
        issueSet.add("duplicate_label");
      }
      if (
        hasRawEntityArtifacts(afterFirstLabel) ||
        hasStrayMarkdownInValue(afterFirstLabel)
      ) {
        issueSet.add("markdown_artifacts");
      }
      const sep = separateEmbeddedQuestionMetadata({
        answer: afterFirstLabel,
      });
      if (sep.explanation) {
        issueSet.add("explanation_in_answer");
        seenExplanation = true;
        explanationParts.push(sep.explanation);
      }
      if (sep.difficulty || sep.sourceReference || sep.answerType) {
        issueSet.add("metadata_in_answer");
        if (sep.difficulty && !difficulty) difficulty = sep.difficulty;
        if (sep.sourceReference && !sourceReference) sourceReference = sep.sourceReference;
        if (sep.answerType && !answerType) answerType = sep.answerType;
      }
      answerText = sep.answer;
      continue;
    }

    // Check explicit list block before explanation
    const numberedLines = blockLines.filter((l) =>
      /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+)/i.test(l)
    );
    const bulletLines = blockLines.filter((l) => /^[-*•▪▸]\s+/.test(l));
    if (
      !seenExplanation &&
      sequenceItems.length === 0 &&
      blockLines.length >= 2 &&
      (numberedLines.length >= Math.ceil(blockLines.length * 0.7) ||
        bulletLines.length >= Math.ceil(blockLines.length * 0.7))
    ) {
      const isOrdered = numberedLines.length >= bulletLines.length;
      const cleanedItems: string[] = [];
      for (const rawItemLine of blockLines) {
        const stripped = rawItemLine
          .replace(/^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[-*•▪▸]\s+)/i, "")
          .trim();
        if (absorbMeta(stripped)) {
          issueSet.add("invalid_sequence_items");
          continue;
        }
        if (hasRawEntityArtifacts(stripped) || hasStrayMarkdownInValue(stripped)) {
          issueSet.add("markdown_artifacts");
        }
        const cleanedItem = cleanEducationalText(stripped);
        if (cleanedItem) cleanedItems.push(cleanedItem);
      }
      if (cleanedItems.length >= 2) {
        sequenceItems = cleanedItems;
        sequenceOrdered = isOrdered;
        continue;
      }
    }

    // Legacy unlabeled explanation paragraph directly under **Answer:**
    issueSet.add("explanation_in_answer");
    ambiguous = true;
    if (hasRawEntityArtifacts(block) || hasStrayMarkdownInValue(block)) {
      issueSet.add("markdown_artifacts");
    }
    const sep = separateEmbeddedQuestionMetadata({
      answer: "",
      explanation: block,
    });
    if (sep.difficulty || sep.sourceReference || sep.answerType) {
      issueSet.add("metadata_in_answer");
      if (sep.difficulty && !difficulty) difficulty = sep.difficulty;
      if (sep.sourceReference && !sourceReference) sourceReference = sep.sourceReference;
      if (sep.answerType && !answerType) answerType = sep.answerType;
    }
    if (sep.explanation) {
      seenExplanation = true;
      explanationParts.push(sep.explanation);
    }
  }

  if (issueSet.size === 0) return null;

  const rebuilt: string[] = [repairedHeadingLine];
  if (answerText) {
    rebuilt.push(`**Answer:** ${answerText}`);
  }
  if (sequenceItems.length >= 2) {
    rebuilt.push(
      sequenceItems
        .map((s, i) => (sequenceOrdered ? `${i + 1}. ${s}` : `- ${s}`))
        .join("\n")
    );
  }
  if (acceptedVariants.length > 0) {
    rebuilt.push(`**Accepted variants:** ${acceptedVariants.join(" | ")}`);
  }
  const combinedExp = explanationParts.join("\n\n").trim();
  if (combinedExp) {
    rebuilt.push(`**Explanation:** ${combinedExp}`);
  }
  const metaLine = formatMetaParts({ answerType, difficulty, sourceReference });
  if (metaLine) {
    rebuilt.push(`*${metaLine}*`);
  }

  const afterText = rebuilt.join("\n\n").trim();
  if (afterText === seg.rawSection.trim()) return null;

  const issueKinds = Array.from(issueSet);
  return {
    id: seg.id,
    sectionHeading: seg.headingText,
    issueKinds,
    summary: issueKinds.map((k) => REPAIR_ISSUE_LABELS[k]).join(" · "),
    ambiguous,
    before: seg.rawSection,
    after: afterText,
  };
}

/**
 * Safely analyzes a stored reviewer for legacy/malformed import formatting issues
 * (unmarked reviewer description treated as question, metadata inside answers,
 * duplicate structural labels, unlabeled explanations, invalid list items, and
 * raw Markdown/entity artifacts) and produces an explicit, confirmable, idempotent
 * repair plan that never deletes legitimate content.
 */
export function analyzeReviewerForRepair(params: {
  content: string;
  content_json?: RichTextDoc | null;
}): ReviewerRepairPlan {
  const emptyCounts: Record<ReviewerRepairIssueKind, number> = {
    description_as_question: 0,
    metadata_in_answer: 0,
    duplicate_label: 0,
    explanation_in_answer: 0,
    invalid_sequence_items: 0,
    markdown_artifacts: 0,
  };

  const segments = splitMarkdownIntoSections(params.content ?? "");
  if (segments.length === 0) {
    return {
      hasIssues: false,
      isQaReviewer: false,
      changes: [],
      issueCounts: emptyCounts,
      applySelected: () => ({
        content: params.content,
        content_json: params.content_json ?? null,
        appliedCount: 0,
      }),
    };
  }

  const firstQaIndex = segments.findIndex((seg) => {
    if (seg.isPreHeading || seg.bodyBlocks.length === 0) return false;
    const firstLine = seg.bodyBlocks[0]!.split("\n")[0] ?? "";
    return QA_ANSWER_LINE_RE.test(stripDecorativeMarkdown(firstLine));
  });

  if (firstQaIndex === -1) {
    return {
      hasIssues: false,
      isQaReviewer: false,
      changes: [],
      issueCounts: emptyCounts,
      applySelected: () => ({
        content: params.content,
        content_json: params.content_json ?? null,
        appliedCount: 0,
      }),
    };
  }

  const changes: ReviewerRepairChange[] = [];
  const changeBySegmentId = new Map<string, ReviewerRepairChange>();

  for (let segIdx = 0; segIdx < segments.length; segIdx += 1) {
    const seg = segments[segIdx]!;
    // 1. Detect legacy unmarked reviewer description paragraphs BEFORE the first Q&A heading
    //    (covers both bare top paragraphs and `# Reviewer Title\n\nDescription...` preambles)
    if (segIdx < firstQaIndex) {
      const nonDividerBlocks = seg.bodyBlocks.filter((b) => !/^[-=*_]{3,}$/.test(b));
      const alreadyQuotedWithRule =
        nonDividerBlocks.length > 0 &&
        nonDividerBlocks.every((b) =>
          b.split("\n").every((line) => !line.trim() || line.trim().startsWith(">"))
        ) &&
        seg.bodyBlocks.some((b) => /^[-=*_]{3,}$/.test(b)) &&
        !hasRawEntityArtifacts(seg.rawSection);

      if (nonDividerBlocks.length > 0 && !alreadyQuotedWithRule) {
        const cleanDesc = nonDividerBlocks
          .map((b) => cleanEducationalText(b))
          .filter(Boolean)
          .join("\n\n");
        if (cleanDesc) {
          const quoted = cleanDesc
            .split("\n")
            .map((l) => (l.trim() ? `> ${l}` : ">"))
            .join("\n");
          const cleanHeading = seg.headingLine
            ? decodeSafeTextEntities(seg.headingLine)
            : "";
          const after = cleanHeading
            ? `${cleanHeading}\n\n${quoted}\n\n---`
            : `${quoted}\n\n---`;
          const issueKinds: ReviewerRepairIssueKind[] = ["description_as_question"];
          if (hasRawEntityArtifacts(seg.rawSection)) {
            issueKinds.push("markdown_artifacts");
          }
          const change: ReviewerRepairChange = {
            id: seg.id,
            sectionHeading: seg.headingLine
              ? `${seg.headingText} (description preamble)`
              : "Reviewer description preamble",
            issueKinds,
            summary:
              "Mark top description as reviewer preamble so Memorize never turns it into a question.",
            ambiguous: false,
            before: seg.rawSection,
            after,
          };
          changes.push(change);
          changeBySegmentId.set(seg.id, change);
        }
      }
      continue;
    }

    const qaChange = repairQaSectionSegment(seg);
    if (qaChange) {
      changes.push(qaChange);
      changeBySegmentId.set(seg.id, qaChange);
    }
  }

  const issueCounts = { ...emptyCounts };
  for (const ch of changes) {
    for (const kind of ch.issueKinds) {
      issueCounts[kind] += 1;
    }
  }

  return {
    hasIssues: changes.length > 0,
    isQaReviewer: true,
    changes,
    issueCounts,
    applySelected: (selectedChangeIds: ReadonlySet<string>) => {
      let appliedCount = 0;
      const nextSections = segments.map((seg) => {
        const ch = changeBySegmentId.get(seg.id);
        if (ch && selectedChangeIds.has(ch.id)) {
          appliedCount += 1;
          return ch.after;
        }
        return seg.rawSection;
      });
      if (appliedCount === 0) {
        return {
          content: params.content,
          content_json: params.content_json ?? null,
          appliedCount: 0,
        };
      }
      const nextContent = nextSections.join("\n\n").trim();
      let nextContentJson: RichTextDoc | null = null;
      if (params.content_json) {
        const rebuilt = markdownToRichTextDoc(nextContent);
        const existingImageIds = extractImageIdsFromDoc(params.content_json);
        if (existingImageIds.length > 0) {
          // Preserve any embedded studyImage blocks so repair never drops user images
          const preservedImages: RichTextNode[] = [];
          const collectImages = (node: RichTextNode) => {
            if (node.type === "studyImage") {
              preservedImages.push(node);
              return;
            }
            if (Array.isArray(node.content)) {
              for (const child of node.content) collectImages(child);
            }
          };
          for (const child of params.content_json.content ?? []) {
            collectImages(child);
          }
          nextContentJson = {
            ...rebuilt,
            content: [...(rebuilt.content ?? []), ...preservedImages],
          };
        } else {
          nextContentJson = rebuilt;
        }
      }
      return {
        content: nextContent,
        content_json: nextContentJson,
        appliedCount,
      };
    },
  };
}
