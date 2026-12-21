import { z } from "zod";
import type {
  CalloutTone,
  FlashcardClozeGroup,
  HighlightPresetId,
  ImageAlignment,
  RichTextDoc,
  RichTextMark,
  RichTextNode,
} from "@/types/database";

// ============================================================================
// ALLOWLISTED VISUAL PRESETS (LIGHT & DARK MODE FRIENDLY)
// ============================================================================

export const HIGHLIGHT_PRESETS: Record<
  HighlightPresetId,
  { label: string; color: string; swatchClass: string }
> = {
  yellow: {
    label: "Yellow",
    color: "#FEF08A",
    swatchClass: "bg-[#FEF08A] border-[#EAB308]/50",
  },
  green: {
    label: "Green",
    color: "#BBF7D0",
    swatchClass: "bg-[#BBF7D0] border-[#22C55E]/50",
  },
  blue: {
    label: "Blue",
    color: "#BFDBFE",
    swatchClass: "bg-[#BFDBFE] border-[#3B82F6]/50",
  },
  pink: {
    label: "Pink",
    color: "#FBCFE8",
    swatchClass: "bg-[#FBCFE8] border-[#EC4899]/50",
  },
  purple: {
    label: "Purple",
    color: "#DDD6FE",
    swatchClass: "bg-[#DDD6FE] border-[#8B5CF6]/50",
  },
  orange: {
    label: "Orange",
    color: "#FED7AA",
    swatchClass: "bg-[#FED7AA] border-[#F97316]/50",
  },
};

export const HIGHLIGHT_COLOR_SET = new Set<string>(
  Object.values(HIGHLIGHT_PRESETS).map((p) => p.color.toLowerCase())
);

export const HIGHLIGHT_COLOR_TO_PRESET = new Map<string, HighlightPresetId>(
  (Object.entries(HIGHLIGHT_PRESETS) as [HighlightPresetId, { color: string }][]).map(
    ([id, preset]) => [preset.color.toLowerCase(), id]
  )
);

export const TEXT_COLOR_PRESETS = [
  { id: "default", label: "Default", color: null },
  { id: "slate", label: "Muted", color: "#52525B" },
  { id: "purple", label: "Purple", color: "#7054E8" },
  { id: "blue", label: "Blue", color: "#2563EB" },
  { id: "green", label: "Green", color: "#15803D" },
  { id: "amber", label: "Amber", color: "#B45309" },
  { id: "red", label: "Red", color: "#DC2626" },
] as const;

export const ALLOWED_TEXT_COLORS = new Set<string>(
  TEXT_COLOR_PRESETS.filter((p): p is typeof p & { color: string } => p.color !== null).map(
    (p) => p.color.toLowerCase()
  )
);

/**
 * Labels are the size in pixels. Values stay in rem, so text still follows the
 * browser's own text size and sizes saved in older notes keep working.
 */
export const FONT_SIZE_PRESETS = [
  { label: "12", value: "0.75rem" },
  { label: "14", value: "0.875rem" },
  { label: "16", value: "1rem" },
  { label: "18", value: "1.125rem" },
  { label: "20", value: "1.25rem" },
  { label: "24", value: "1.5rem" },
  { label: "28", value: "1.75rem" },
  { label: "32", value: "2rem" },
] as const;

/** Size of body text that has no size of its own. */
export const DEFAULT_FONT_SIZE = "1rem";

export const ALLOWED_FONT_SIZES = new Set<string>(
  FONT_SIZE_PRESETS.map((p) => p.value)
);

export const ALLOWED_TEXT_ALIGNS = new Set<string>([
  "left",
  "center",
  "right",
  "justify",
]);

export const CALLOUT_TONES: Record<
  CalloutTone,
  { label: string; description: string }
> = {
  info: { label: "Info", description: "Key concept or definition" },
  tip: { label: "Tip", description: "Exam strategy or mnemonic" },
  warning: { label: "Warning", description: "Common mistake or trap" },
  note: { label: "Note", description: "Additional context" },
};

const ALLOWED_CALLOUT_TONES = new Set<string>(Object.keys(CALLOUT_TONES));
const ALLOWED_IMAGE_ALIGNS = new Set<string>(["left", "center", "right"]);

const ALLOWED_NODE_TYPES = new Set<string>([
  "doc",
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "blockquote",
  "callout",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
  "horizontalRule",
  "codeBlock",
  "hardBreak",
  "text",
  "studyImage",
]);

const ALLOWED_MARK_TYPES = new Set<string>([
  "bold",
  "italic",
  "underline",
  "strike",
  "subscript",
  "superscript",
  "code",
  "textStyle",
  "highlight",
  "link",
  "cloze",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_DOC_DEPTH = 16;
const MAX_DOC_NODES = 5000;

export const EMPTY_RICH_TEXT_DOC: RichTextDoc = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

// ============================================================================
// SAFETY & SANITIZATION HELPERS
// ============================================================================

export function isSafeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  // Reject control characters or whitespace tricks
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}

function sanitizeMark(mark: unknown): RichTextMark | null {
  if (!mark || typeof mark !== "object") return null;
  const raw = mark as Record<string, unknown>;
  const type = typeof raw.type === "string" ? raw.type : "";
  if (!ALLOWED_MARK_TYPES.has(type)) return null;

  const rawAttrs =
    raw.attrs && typeof raw.attrs === "object"
      ? (raw.attrs as Record<string, unknown>)
      : undefined;

  if (type === "textStyle") {
    const clean: Record<string, unknown> = {};
    if (typeof rawAttrs?.color === "string") {
      const normalized = rawAttrs.color.trim().toLowerCase();
      if (ALLOWED_TEXT_COLORS.has(normalized)) {
        clean.color = normalized;
      }
    }
    if (typeof rawAttrs?.fontSize === "string") {
      const normalized = rawAttrs.fontSize.trim();
      if (ALLOWED_FONT_SIZES.has(normalized)) {
        clean.fontSize = normalized;
      }
    }
    if (Object.keys(clean).length === 0) return null;
    return { type, attrs: clean };
  }

  if (type === "highlight") {
    const color =
      typeof rawAttrs?.color === "string"
        ? rawAttrs.color.trim().toLowerCase()
        : "";
    if (!HIGHLIGHT_COLOR_SET.has(color)) {
      return { type, attrs: { color: HIGHLIGHT_PRESETS.yellow.color } };
    }
    const preset = HIGHLIGHT_COLOR_TO_PRESET.get(color) ?? "yellow";
    return { type, attrs: { color: HIGHLIGHT_PRESETS[preset].color } };
  }

  if (type === "link") {
    const href = typeof rawAttrs?.href === "string" ? rawAttrs.href.trim() : "";
    if (!isSafeUrl(href)) return null;
    return {
      type,
      attrs: {
        href,
        target: "_blank",
        rel: "noopener noreferrer nofollow",
      },
    };
  }

  if (type === "cloze") {
    const groupRaw = Number(rawAttrs?.group ?? 1);
    const group = Number.isInteger(groupRaw)
      ? Math.min(20, Math.max(1, groupRaw))
      : 1;
    const hint =
      typeof rawAttrs?.hint === "string" && rawAttrs.hint.trim().length > 0
        ? rawAttrs.hint.trim().slice(0, 120)
        : null;
    return { type, attrs: { group, hint } };
  }

  return { type };
}

function sanitizeNodeAttrs(
  type: string,
  rawAttrs: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!rawAttrs) return undefined;

  if (type === "heading") {
    const levelRaw = Number(rawAttrs.level ?? 2);
    const level = levelRaw === 1 || levelRaw === 2 || levelRaw === 3 ? levelRaw : 2;
    const attrs: Record<string, unknown> = { level };
    if (
      typeof rawAttrs.textAlign === "string" &&
      ALLOWED_TEXT_ALIGNS.has(rawAttrs.textAlign)
    ) {
      attrs.textAlign = rawAttrs.textAlign;
    }
    if (typeof rawAttrs.indent === "number" && Number.isInteger(rawAttrs.indent)) {
      const indent = Math.min(4, Math.max(0, rawAttrs.indent));
      if (indent > 0) attrs.indent = indent;
    }
    return attrs;
  }

  if (type === "paragraph") {
    const attrs: Record<string, unknown> = {};
    if (
      typeof rawAttrs.textAlign === "string" &&
      ALLOWED_TEXT_ALIGNS.has(rawAttrs.textAlign) &&
      rawAttrs.textAlign !== "left"
    ) {
      attrs.textAlign = rawAttrs.textAlign;
    }
    if (typeof rawAttrs.indent === "number" && Number.isInteger(rawAttrs.indent)) {
      const indent = Math.min(4, Math.max(0, rawAttrs.indent));
      if (indent > 0) attrs.indent = indent;
    }
    return Object.keys(attrs).length > 0 ? attrs : undefined;
  }

  if (type === "orderedList") {
    const start = Number(rawAttrs.start ?? 1);
    if (Number.isInteger(start) && start > 1 && start <= 999) {
      return { start };
    }
    return undefined;
  }

  if (type === "taskItem") {
    return { checked: Boolean(rawAttrs.checked) };
  }

  if (type === "callout") {
    const tone =
      typeof rawAttrs.tone === "string" && ALLOWED_CALLOUT_TONES.has(rawAttrs.tone)
        ? (rawAttrs.tone as CalloutTone)
        : "info";
    return { tone };
  }

  if (type === "tableCell" || type === "tableHeader") {
    const attrs: Record<string, unknown> = {};
    const colspan = Number(rawAttrs.colspan ?? 1);
    const rowspan = Number(rawAttrs.rowspan ?? 1);
    if (Number.isInteger(colspan) && colspan >= 1 && colspan <= 12) {
      attrs.colspan = colspan;
    }
    if (Number.isInteger(rowspan) && rowspan >= 1 && rowspan <= 20) {
      attrs.rowspan = rowspan;
    }
    return Object.keys(attrs).length > 0 ? attrs : undefined;
  }

  if (type === "studyImage") {
    const imageId =
      typeof rawAttrs.imageId === "string" ? rawAttrs.imageId.trim() : "";
    if (!UUID_REGEX.test(imageId)) return undefined;
    const widthRaw = Number(rawAttrs.widthPercent ?? 100);
    const widthPercent = Number.isFinite(widthRaw)
      ? Math.round(Math.min(100, Math.max(20, widthRaw)))
      : 100;
    const align =
      typeof rawAttrs.align === "string" && ALLOWED_IMAGE_ALIGNS.has(rawAttrs.align)
        ? (rawAttrs.align as ImageAlignment)
        : "center";
    const caption =
      typeof rawAttrs.caption === "string"
        ? rawAttrs.caption.trim().slice(0, 300)
        : "";
    const alt =
      typeof rawAttrs.alt === "string" ? rawAttrs.alt.trim().slice(0, 300) : "";

    // Saved only when on, so notes without it stay exactly as they were.
    const wrap = rawAttrs.wrap === true && align !== "center";

    return {
      imageId,
      widthPercent,
      align,
      caption,
      alt,
      ...(wrap ? { wrap } : {}),
      ...(wrap && rawAttrs.breakBefore === true ? { breakBefore: true } : {}),
      ...(Number.isFinite(rawAttrs.offsetX) && rawAttrs.offsetX !== 0
        ? { offsetX: Math.max(-1, Math.min(1, Number(rawAttrs.offsetX))) } : {}),
      ...(Number.isFinite(rawAttrs.offsetY) && rawAttrs.offsetY !== 0
        ? { offsetY: Math.max(-100000, Math.min(100000, Number(rawAttrs.offsetY))) } : {}),
    };
  }

  if (type === "codeBlock") {
    const language =
      typeof rawAttrs.language === "string"
        ? rawAttrs.language.replace(/[^a-zA-Z0-9_+-]/g, "").slice(0, 32)
        : null;
    return language ? { language } : undefined;
  }

  return undefined;
}

function sanitizeNode(
  input: unknown,
  depth: number,
  counter: { count: number }
): RichTextNode | null {
  if (depth > MAX_DOC_DEPTH || counter.count >= MAX_DOC_NODES) return null;
  if (!input || typeof input !== "object") return null;

  const raw = input as Record<string, unknown>;
  const type = typeof raw.type === "string" ? raw.type : "";
  if (!ALLOWED_NODE_TYPES.has(type) || type === "doc") return null;

  counter.count += 1;

  if (type === "text") {
    const text = typeof raw.text === "string" ? raw.text : "";
    if (text.length === 0) return null;
    const node: RichTextNode = { type: "text", text };
    if (Array.isArray(raw.marks)) {
      const marks = raw.marks
        .map((m) => sanitizeMark(m))
        .filter((m): m is RichTextMark => m !== null);
      if (marks.length > 0) node.marks = marks;
    }
    return node;
  }

  const rawAttrs =
    raw.attrs && typeof raw.attrs === "object"
      ? (raw.attrs as Record<string, unknown>)
      : undefined;

  const attrs = sanitizeNodeAttrs(type, rawAttrs);

  if (type === "studyImage") {
    // Reject studyImage without a valid allowlisted UUID imageId (never allow arbitrary URLs or base64)
    if (!attrs) return null;
    return { type: "studyImage", attrs };
  }

  if (type === "horizontalRule" || type === "hardBreak") {
    return { type };
  }

  const node: RichTextNode = { type };
  if (attrs) node.attrs = attrs;

  if (Array.isArray(raw.content)) {
    const children: RichTextNode[] = [];
    for (const child of raw.content) {
      const sanitized = sanitizeNode(child, depth + 1, counter);
      if (sanitized) children.push(sanitized);
    }
    if (children.length > 0) {
      node.content = children;
    }
  }

  return node;
}

export function sanitizeRichTextDoc(input: unknown): RichTextDoc | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (raw.type !== "doc") return null;

  const counter = { count: 0 };
  const rawContent = Array.isArray(raw.content) ? raw.content : [];
  const content: RichTextNode[] = [];

  for (const child of rawContent) {
    const sanitized = sanitizeNode(child, 1, counter);
    if (sanitized) content.push(sanitized);
  }

  return {
    type: "doc",
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

export const richTextDocSchema = z
  .unknown()
  .transform((val, ctx) => {
    const sanitized = sanitizeRichTextDoc(val);
    if (!sanitized) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid rich-text document structure",
      });
      return z.NEVER;
    }
    return sanitized;
  });

// ============================================================================
// CONTENT EXTRACTION UTILITIES (SEPARATING DISPLAY FROM LOGIC/SEARCH)
// ============================================================================

function walkNodes(
  nodes: RichTextNode[] | undefined,
  visit: (node: RichTextNode) => void
): void {
  if (!nodes) return;
  for (const node of nodes) {
    visit(node);
    if (node.content) {
      walkNodes(node.content, visit);
    }
  }
}

export function extractPlainTextFromDoc(doc: RichTextDoc | null | undefined): string {
  if (!doc || !Array.isArray(doc.content)) return "";

  const lines: string[] = [];

  const renderInline = (nodes: RichTextNode[] | undefined): string => {
    if (!nodes) return "";
    let acc = "";
    for (const n of nodes) {
      if (n.type === "text" && typeof n.text === "string") {
        acc += n.text;
      } else if (n.type === "hardBreak") {
        acc += "\n";
      } else if (n.content) {
        acc += renderInline(n.content);
      }
    }
    return acc;
  };

  const renderBlock = (node: RichTextNode) => {
    switch (node.type) {
      case "paragraph":
      case "heading": {
        const text = renderInline(node.content).trim();
        if (text) lines.push(text);
        break;
      }
      case "codeBlock": {
        const text = renderInline(node.content).trim();
        if (text) lines.push(text);
        break;
      }
      case "listItem":
      case "taskItem":
      case "blockquote":
      case "callout":
      case "bulletList":
      case "orderedList":
      case "taskList":
      case "table": {
        for (const child of node.content ?? []) {
          renderBlock(child);
        }
        break;
      }
      case "tableRow": {
        const cells = (node.content ?? [])
          .map((cell) => renderInline(cell.content).trim())
          .filter(Boolean);
        if (cells.length > 0) {
          lines.push(cells.join(" | "));
        }
        break;
      }
      case "studyImage": {
        const caption =
          typeof node.attrs?.caption === "string" ? node.attrs.caption.trim() : "";
        const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt.trim() : "";
        if (caption) lines.push(caption);
        else if (alt) lines.push(alt);
        break;
      }
      default: {
        if (node.content) {
          for (const child of node.content) renderBlock(child);
        }
      }
    }
  };

  for (const node of doc.content) {
    renderBlock(node);
  }

  return lines.join("\n").trim();
}

export function extractImageIdsFromDoc(
  doc: RichTextDoc | null | undefined
): string[] {
  if (!doc) return [];
  const ids = new Set<string>();
  walkNodes(doc.content, (node) => {
    if (node.type === "studyImage" && typeof node.attrs?.imageId === "string") {
      ids.add(node.attrs.imageId);
    }
  });
  return Array.from(ids);
}

export function countImagesInDoc(doc: RichTextDoc | null | undefined): number {
  if (!doc) return 0;
  let count = 0;
  walkNodes(doc.content, (node) => {
    if (node.type === "studyImage") count += 1;
  });
  return count;
}

export function isRichTextDocEmpty(doc: RichTextDoc | null | undefined): boolean {
  if (!doc) return true;
  if (countImagesInDoc(doc) > 0) return false;
  return extractPlainTextFromDoc(doc).length === 0;
}

export function extractClozeGroupsFromDoc(
  doc: RichTextDoc | null | undefined
): FlashcardClozeGroup[] {
  if (!doc) return [];

  const groupMap = new Map<number, { hint: string | null; answers: string[] }>();

  // Combine adjacent text nodes sharing the same cloze group inside a block
  const visitInlineList = (nodes: RichTextNode[] | undefined) => {
    if (!nodes) return;
    let activeGroup: number | null = null;
    let activeHint: string | null = null;
    let buffer = "";

    const flush = () => {
      if (activeGroup !== null) {
        const cleaned = buffer.trim();
        if (cleaned.length > 0) {
          const entry = groupMap.get(activeGroup) ?? {
            hint: activeHint,
            answers: [],
          };
          if (!entry.hint && activeHint) entry.hint = activeHint;
          entry.answers.push(cleaned);
          groupMap.set(activeGroup, entry);
        }
      }
      activeGroup = null;
      activeHint = null;
      buffer = "";
    };

    for (const node of nodes) {
      if (node.type === "text" && typeof node.text === "string") {
        const clozeMark = node.marks?.find((m) => m.type === "cloze");
        if (clozeMark) {
          const group = Number(clozeMark.attrs?.group ?? 1);
          const hint =
            typeof clozeMark.attrs?.hint === "string" &&
            clozeMark.attrs.hint.trim().length > 0
              ? clozeMark.attrs.hint.trim()
              : null;
          if (activeGroup === group) {
            buffer += node.text;
            if (!activeHint && hint) activeHint = hint;
          } else {
            flush();
            activeGroup = group;
            activeHint = hint;
            buffer = node.text;
          }
          continue;
        }
      }
      flush();
      if (node.content) {
        visitInlineList(node.content);
      }
    }
    flush();
  };

  visitInlineList(doc.content);

  return Array.from(groupMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([group, data]) => ({
      group,
      hint: data.hint,
      answers: data.answers,
    }));
}

export interface RichDocHeadingItem {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

export function slugifyHeadingText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 64);
}

export function extractHeadingsFromRichDoc(
  doc: RichTextDoc | null | undefined
): RichDocHeadingItem[] {
  if (!doc) return [];
  const items: RichDocHeadingItem[] = [];
  const usedIds = new Map<string, number>();

  walkNodes(doc.content, (node) => {
    if (node.type !== "heading") return;
    const rawLevel = Number(node.attrs?.level ?? 2);
    const level: 1 | 2 | 3 =
      rawLevel === 1 || rawLevel === 2 || rawLevel === 3 ? rawLevel : 2;
    const text = (node.content ?? [])
      .map((n) => (n.type === "text" ? n.text ?? "" : ""))
      .join("")
      .trim();
    if (!text) return;

    const base = slugifyHeadingText(text) || `section-${items.length + 1}`;
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count + 1}`;
    items.push({ id, level, text });
  });

  return items;
}

// ============================================================================
// BACKWARD-COMPATIBLE PLAIN TEXT & MARKDOWN -> TIPTAP JSON CONVERTERS
// ============================================================================

export function plainTextToRichTextDoc(text: string): RichTextDoc {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return EMPTY_RICH_TEXT_DOC;

  const paragraphs = normalized.split(/\n{2,}/);
  const content: RichTextNode[] = paragraphs.map((block) => {
    const lines = block.split("\n");
    const inline: RichTextNode[] = [];
    lines.forEach((line, idx) => {
      if (idx > 0) inline.push({ type: "hardBreak" });
      if (line.length > 0) inline.push({ type: "text", text: line });
    });
    return {
      type: "paragraph",
      content: inline.length > 0 ? inline : undefined,
    };
  });

  return { type: "doc", content };
}

function parseInlineMarkdown(text: string): RichTextNode[] {
  const nodes: RichTextNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*]+\*|\[([^\]]+)\]\(([^)]+)\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: "text", text: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push({
        type: "text",
        text: token.slice(2, -2),
        marks: [{ type: "bold" }],
      });
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push({
        type: "text",
        text: token.slice(2, -2),
        marks: [{ type: "strike" }],
      });
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push({
        type: "text",
        text: token.slice(1, -1),
        marks: [{ type: "code" }],
      });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push({
        type: "text",
        text: token.slice(1, -1),
        marks: [{ type: "italic" }],
      });
    } else if (match[2] && match[3]) {
      const label = match[2];
      const href = match[3].trim();
      if (isSafeUrl(href)) {
        nodes.push({
          type: "text",
          text: label,
          marks: [
            {
              type: "link",
              attrs: {
                href,
                target: "_blank",
                rel: "noopener noreferrer nofollow",
              },
            },
          ],
        });
      } else {
        nodes.push({ type: "text", text: label });
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: "text", text: text.slice(lastIndex) });
  }

  return nodes.length > 0 ? nodes : [{ type: "text", text }];
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

/**
 * Lossless backward-compatible converter turning existing Markdown reviewers
 * (headings, lists, checklists, blockquotes, fenced code, GFM tables, horizontal rules,
 * bold/italic/strike/code/safe links) into validated Tiptap JSON.
 */
export function markdownToRichTextDoc(markdown: string): RichTextDoc {
  const normalized = markdown.replace(/\r\n/g, "\n").trim();
  if (!normalized) return EMPTY_RICH_TEXT_DOC;

  const lines = normalized.split("\n");
  const content: RichTextNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([a-zA-Z0-9_+-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || undefined;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test((lines[i] ?? "").trim())) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      const codeText = codeLines.join("\n");
      content.push({
        type: "codeBlock",
        attrs: language ? { language } : undefined,
        content: codeText ? [{ type: "text", text: codeText }] : undefined,
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      content.push({ type: "horizontalRule" });
      i += 1;
      continue;
    }

    // Headings H1-H3 (H4-H6 mapped safely to H3)
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      content.push({
        type: "heading",
        attrs: { level },
        content: parseInlineMarkdown(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(lines[i + 1] ?? "")
    ) {
      const headerCells = splitTableRow(line);
      const rows: RichTextNode[] = [
        {
          type: "tableRow",
          content: headerCells.map((cell) => ({
            type: "tableHeader",
            content: [
              {
                type: "paragraph",
                content: cell ? parseInlineMarkdown(cell) : undefined,
              },
            ],
          })),
        },
      ];
      i += 2;
      while (i < lines.length) {
        const rowLine = (lines[i] ?? "").trim();
        if (!rowLine || !rowLine.includes("|")) break;
        const cells = splitTableRow(rowLine);
        while (cells.length < headerCells.length) cells.push("");
        rows.push({
          type: "tableRow",
          content: cells.slice(0, headerCells.length).map((cell) => ({
            type: "tableCell",
            content: [
              {
                type: "paragraph",
                content: cell ? parseInlineMarkdown(cell) : undefined,
              },
            ],
          })),
        });
        i += 1;
      }
      content.push({ type: "table", content: rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
        quoteLines.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const quoteText = quoteLines.join("\n").trim();
      content.push({
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: quoteText ? parseInlineMarkdown(quoteText) : undefined,
          },
        ],
      });
      continue;
    }

    // Task list (- [ ] or - [x])
    if (/^[-*+]\s+\[([ xX])\]\s+/.test(trimmed)) {
      const items: RichTextNode[] = [];
      while (i < lines.length) {
        const m = /^[-*+]\s+\[([ xX])\]\s+(.*)$/.exec((lines[i] ?? "").trim());
        if (!m) break;
        const checkedChar = m[1] ?? "";
        const itemText = (m[2] ?? "").trim();
        items.push({
          type: "taskItem",
          attrs: { checked: checkedChar.toLowerCase() === "x" },
          content: [
            {
              type: "paragraph",
              content: itemText ? parseInlineMarkdown(itemText) : undefined,
            },
          ],
        });
        i += 1;
      }
      content.push({ type: "taskList", content: items });
      continue;
    }

    // Bullet list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: RichTextNode[] = [];
      while (i < lines.length) {
        const m = /^[-*+]\s+(.*)$/.exec((lines[i] ?? "").trim());
        if (!m) break;
        const itemText = (m[1] ?? "").trim();
        items.push({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: itemText ? parseInlineMarkdown(itemText) : undefined,
            },
          ],
        });
        i += 1;
      }
      content.push({ type: "bulletList", content: items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: RichTextNode[] = [];
      while (i < lines.length) {
        const m = /^\d+\.\s+(.*)$/.exec((lines[i] ?? "").trim());
        if (!m) break;
        const itemText = (m[1] ?? "").trim();
        items.push({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: itemText ? parseInlineMarkdown(itemText) : undefined,
            },
          ],
        });
        i += 1;
      }
      content.push({ type: "orderedList", content: items });
      continue;
    }

    // Regular paragraph (group consecutive non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? "").trim();
      if (
        !cur ||
        cur.startsWith("#") ||
        cur.startsWith(">") ||
        cur.startsWith("```") ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    const inline: RichTextNode[] = [];
    paraLines.forEach((pLine, idx) => {
      if (idx > 0) inline.push({ type: "hardBreak" });
      inline.push(...parseInlineMarkdown(pLine));
    });
    content.push({
      type: "paragraph",
      content: inline.length > 0 ? inline : undefined,
    });
  }

  return (
    sanitizeRichTextDoc({
      type: "doc",
      content: content.length > 0 ? content : [{ type: "paragraph" }],
    }) ?? EMPTY_RICH_TEXT_DOC
  );
}
