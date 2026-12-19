import { createElement, StrictMode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import {
  extractMarkdownHeadings,
  MarkdownReader,
} from "@/components/reviewers/markdown-reader";
import { extractHeadingsFromRichDoc } from "@/lib/rich-text/schema";
import type { RichTextDoc } from "@/types/database";

const headingIds = (html: string) =>
  [...html.matchAll(/<h[1-3][^>]*?\sid="([^"]*)"/g)].map((m) => m[1]);

describe("table of contents targets", () => {
  it("points every entry at its heading in imported Markdown notes", () => {
    const content = [
      "## Network defense",
      "### 1. What is the primary purpose of network defense?",
      "**Answer:** Protect networks.",
      "### 2. What does `TCP/IP` use? See [the notes](https://example.com)",
      "### Review",
      "### Review",
      "### Ano ang **OSI** at _TCP_?",
      "### ???",
    ].join("\n\n");
    const ids = extractMarkdownHeadings(content).map((h) => h.id);
    const html = renderToStaticMarkup(
      createElement(StrictMode, null, createElement(MarkdownReader, { content }))
    );

    expect(ids).toHaveLength(7);
    expect(new Set(ids).size).toBe(7);
    expect(headingIds(html)).toEqual(ids);
  });

  it("points every entry at its heading in notes written in the editor", () => {
    const heading = (text: string) => ({
      type: "heading",
      attrs: { level: 2 },
      content: text ? [{ type: "text", text }] : [],
    });
    const doc = {
      type: "doc",
      content: [heading("Review"), heading(""), heading("???"), heading("Review")],
    } as RichTextDoc;
    const rendered = headingIds(
      renderToStaticMarkup(createElement(RichTextViewer, { doc }))
    );

    const ids = extractHeadingsFromRichDoc(doc).map((h) => h.id);
    expect(ids).toHaveLength(3);
    for (const id of ids) {
      expect(rendered.filter((r) => r === id)).toHaveLength(1);
    }
  });
});
