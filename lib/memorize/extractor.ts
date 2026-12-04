import type { RichTextDoc, RichTextNode } from "@/types/database";
import type {
  MemorizeCustomItem,
  MemorizeItem,
  MemorizeItemKind,
  MemorizeSourceKind,
} from "@/types/memorize";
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
      const txt = cleanLine(nodeToPlainText(child));
      if (txt) parts.push(txt);
    }
    const merged = parts.join(" — ").trim();
    if (merged.length >= 2) {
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
      .map((cell) => cleanLine(nodeToPlainText(cell)))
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
      .map((c) => cleanLine(c))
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

function inferTextKind(text: string): {
  kind: MemorizeItemKind;
  sequenceItems?: string[];
  orderRequired?: boolean;
} {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Detect explicitly numbered/ordered lines (1. ..., 2) ..., Step 1: ...)
  const numberedMatches = lines.filter((line) =>
    /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[ivxlcdm]+[.)]\s+)/i.test(line)
  );
  if (lines.length >= 2 && numberedMatches.length >= Math.ceil(lines.length * 0.7)) {
    const cleaned = lines
      .map((line) =>
        line.replace(/^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[ivxlcdm]+[.)]\s+)/i, "").trim()
      )
      .filter(Boolean);
    if (cleaned.length >= 2) {
      return { kind: "sequence", sequenceItems: cleaned, orderRequired: true };
    }
  }

  // Detect bulleted / dashed enumerations (- ..., * ..., • ...)
  const bulletMatches = lines.filter((line) => /^[-*•▪▸]\s+/.test(line));
  if (lines.length >= 2 && bulletMatches.length >= Math.ceil(lines.length * 0.7)) {
    const cleaned = lines
      .map((line) => line.replace(/^[-*•▪▸]\s+/, "").trim())
      .filter(Boolean);
    if (cleaned.length >= 2) {
      return { kind: "enumeration", sequenceItems: cleaned, orderRequired: false };
    }
  }

  // Detect concise definition pattern ("Term — definition" or "Term: definition" or "X is ...")
  if (lines.length === 1 && countWords(text) <= 42) {
    if (/^[^:]{2,55}:\s+\S+/.test(text) || /\s+(?:is|are|refers to|means|ay)\s+/i.test(text)) {
      return { kind: "definition" };
    }
  }

  return { kind: "passage" };
}

function deriveTitleFromText(text: string, fallback: string): string {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim() ?? "";
  if (!firstLine) return fallback;

  // Prefer term before colon/dash for definitions (e.g., "Computer Network: ...")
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
      }
    : inferTextKind(trimmed);

  const hashSource =
    inferred.sequenceItems && inferred.sequenceItems.length > 0
      ? `${inferred.kind}|${inferred.sequenceItems.join("\n")}`
      : trimmed;

  return {
    id: baseId,
    title: title.trim() || deriveTitleFromText(trimmed, "Memorize item"),
    text: trimmed,
    contentHash: computeMemorizeContentHash(hashSource),
    kind: inferred.kind,
    sequenceItems: inferred.sequenceItems,
    orderRequired: inferred.orderRequired,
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
  const trimmed = params.text.trim();
  const explicitSeq = params.explicitSequenceItems
    ?.map((s) => s.trim())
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
      params.title?.trim() || deriveTitleFromText(explicitSeq[0] ?? "", "Sequence"),
      joined,
      params.sourceKind ?? "manual",
      {
        kind: params.orderRequired !== false ? "sequence" : "enumeration",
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

  if (trimmed.length < MIN_ITEM_CHARS) return null;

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
 * into meaningful, manageable memorization items:
 * - Preserves headings as section titles
 * - Groups short adjacent paragraphs up to ~95 words without ever splitting sentences
 * - Extracts ordered lists (<ol>) as ordered sequences and bullet lists (<ul>) as enumerations
 * - Extracts tables as structured key-value lines
 * - Safely skips empty or image-only blocks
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

function extractFromRichTextDoc(
  doc: RichTextDoc,
  reviewer: ReviewerSourceContext
): MemorizeItem[] {
  const results: MemorizeItem[] = [];
  let currentHeading = reviewer.reviewerTitle;
  let paragraphBuffer: string[] = [];
  let sectionIndex = 0;

  const flushParagraphBuffer = () => {
    if (paragraphBuffer.length === 0) return;
    const text = paragraphBuffer.join("\n\n").trim();
    paragraphBuffer = [];
    if (text.length < MIN_ITEM_CHARS) return;
    const idx = sectionIndex++;
    results.push(
      buildItem(
        `rev:${reviewer.reviewerId}:s${idx}`,
        currentHeading,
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

  for (const node of doc.content ?? []) {
    if (node.type === "heading") {
      flushParagraphBuffer();
      const headingText = cleanLine(nodeToPlainText(node));
      if (headingText) {
        currentHeading = headingText;
      }
      continue;
    }

    if (node.type === "orderedList" || node.type === "bulletList" || node.type === "taskList") {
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
            currentHeading,
            formattedText,
            "section",
            {
              kind: orderRequired ? "sequence" : "enumeration",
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
      } else if (listItems.length === 1 && listItems[0] && listItems[0].length >= MIN_ITEM_CHARS) {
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
            currentHeading,
            tableData.rows.join("\n"),
            "section",
            {
              // Structured tables are study passages by default; table headers are
              // preserved as column context and NEVER injected as sequence items.
              kind: "passage",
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
          : cleanLine(nodeToPlainText(node));
      if (!text || text.length < MIN_ITEM_CHARS) continue;

      const bufferedWords = countWords(paragraphBuffer.join(" "));
      const nextWords = countWords(text);

      // Flush before exceeding manageable chunk size without ever slicing mid-paragraph
      if (paragraphBuffer.length > 0 && bufferedWords + nextWords > MAX_CHUNK_WORDS) {
        flushParagraphBuffer();
      }
      paragraphBuffer.push(text);
      if (countWords(paragraphBuffer.join(" ")) >= MAX_CHUNK_WORDS) {
        flushParagraphBuffer();
      }
    }
  }

  flushParagraphBuffer();
  return results;
}

function extractFromMarkdown(
  markdown: string,
  reviewer: ReviewerSourceContext
): MemorizeItem[] {
  const results: MemorizeItem[] = [];
  const blocks = markdown
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  let currentHeading = reviewer.reviewerTitle;
  let paragraphBuffer: string[] = [];
  let sectionIndex = 0;

  const flushBuffer = () => {
    if (paragraphBuffer.length === 0) return;
    const text = paragraphBuffer.join("\n\n").trim();
    paragraphBuffer = [];
    if (text.length < MIN_ITEM_CHARS) return;
    const idx = sectionIndex++;
    results.push(
      buildItem(
        `rev:${reviewer.reviewerId}:s${idx}`,
        currentHeading,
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

  for (const block of blocks) {
    // Strip markdown heading markers
    const headingMatch = block.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch && headingMatch[1]) {
      flushBuffer();
      currentHeading = headingMatch[1].replace(/[*_`~]/g, "").trim();
      continue;
    }

    // Strip basic markdown emphasis while keeping scientific symbols & punctuation intact
    const cleanedBlock = block
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/^>\s?/gm, "")
      .trim();

    if (cleanedBlock.length < MIN_ITEM_CHARS) continue;

    // Parse Markdown pipe tables cleanly, stripping header & separator lines from data rows
    const mdTable = parseMarkdownPipeTable(cleanedBlock);
    if (mdTable) {
      flushBuffer();
      const idx = sectionIndex++;
      results.push(
        buildItem(
          `rev:${reviewer.reviewerId}:s${idx}`,
          currentHeading,
          mdTable.rows.join("\n"),
          "section",
          {
            kind: "passage",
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
          currentHeading,
          cleanedBlock,
          "section",
          {
            kind: inferred.kind,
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
    if (paragraphBuffer.length > 0 && bufferedWords + nextWords > MAX_CHUNK_WORDS) {
      flushBuffer();
    }
    paragraphBuffer.push(cleanedBlock);
    if (countWords(paragraphBuffer.join(" ")) >= MAX_CHUNK_WORDS) {
      flushBuffer();
    }
  }

  flushBuffer();
  return results;
}
