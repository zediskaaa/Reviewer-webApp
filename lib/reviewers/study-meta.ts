import type { RichTextDoc, RichTextNode } from "@/types/database";

/**
 * Smart Import appends an italic line such as
 * `*Type: Short phrase · Difficulty: Easy · Source: Module 1, slide 3*`
 * under every question in generated reviewer notes. Memorize still reads it
 * (the answer type), but readers only want the question, answer and
 * explanation, so the line is hidden when the reviewer is shown.
 *
 * Only fully italic lines made of `Type:` / `Difficulty:` / `Source:` parts
 * match, so ordinary notes such as a plain "Source: ..." line stay visible.
 */
const META_PART = /^(type|difficulty|source)\s*:\s*\S/i;

function isMetaText(core: string): boolean {
  const text = core.trim();
  if (!text) return false;
  return text
    .split(/\s+[·•|]\s+/)
    .every((part) => META_PART.test(part.trim()));
}

/** True for a Markdown line like `*Type: … · Difficulty: … · Source: …*`. */
export function isStudyMetaMarkdownLine(line: string): boolean {
  const match = /^\s*([*_])(?!\1)(.+?)\1\s*$/.exec(line);
  return match ? isMetaText(match[2] ?? "") : false;
}

/** Removes study-meta lines from Markdown reviewer notes. */
export function stripStudyMetaFromMarkdown(markdown: string): string {
  if (!/(type|difficulty|source)\s*:/i.test(markdown)) return markdown;
  return markdown
    .split("\n")
    .filter((line) => !isStudyMetaMarkdownLine(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** True for a rich-text paragraph that is entirely such a line, in italics. */
export function isStudyMetaParagraph(node: RichTextNode): boolean {
  if (node.type !== "paragraph" || !node.content?.length) return false;
  const texts = node.content.filter((child) => child.type === "text");
  if (texts.length !== node.content.length) return false;
  const allItalic = texts.every((child) =>
    child.marks?.some((mark) => mark.type === "italic")
  );
  return allItalic && isMetaText(texts.map((child) => child.text ?? "").join(""));
}

function stripNodes(nodes: RichTextNode[]): RichTextNode[] {
  const out: RichTextNode[] = [];
  for (const node of nodes) {
    if (isStudyMetaParagraph(node)) continue;
    out.push(
      node.content ? { ...node, content: stripNodes(node.content) } : node
    );
  }
  return out;
}

/** Removes study-meta paragraphs from rich-text reviewer notes. */
export function stripStudyMetaFromRichDoc<T extends RichTextDoc | null | undefined>(
  doc: T
): T {
  if (!doc || !Array.isArray(doc.content)) return doc;
  return { ...doc, content: stripNodes(doc.content) } as T;
}
