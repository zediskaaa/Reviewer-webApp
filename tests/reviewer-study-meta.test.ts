import { describe, expect, it } from "vitest";
import {
  isStudyMetaMarkdownLine,
  stripStudyMetaFromMarkdown,
  stripStudyMetaFromRichDoc,
} from "@/lib/reviewers/study-meta";
import type { RichTextDoc } from "@/types/database";

describe("reviewer study-meta hiding", () => {
  it("matches only italic Type/Difficulty/Source lines", () => {
    expect(
      isStudyMetaMarkdownLine("*Type: Short phrase · Difficulty: Easy · Source: Module 1, slide 3*")
    ).toBe(true);
    expect(isStudyMetaMarkdownLine("_Difficulty: Medium_")).toBe(true);
    expect(isStudyMetaMarkdownLine("Source: Wikipedia")).toBe(false);
    expect(isStudyMetaMarkdownLine("**Answer:** Network security")).toBe(false);
    expect(isStudyMetaMarkdownLine("*Note: review this again*")).toBe(false);
  });

  it("strips meta lines from Markdown and keeps question, answer, explanation", () => {
    const md = [
      "### 1. What is the primary purpose of network defense?",
      "",
      "**Answer:** Protect networks",
      "",
      "**Explanation:** Network defense protects networks.",
      "",
      "*Type: Short phrase · Difficulty: Easy · Source: Module 1, slide 3*",
      "",
      "### 2. Next question",
    ].join("\n");
    const out = stripStudyMetaFromMarkdown(md);
    expect(out).not.toContain("Difficulty");
    expect(out).toContain("**Answer:** Protect networks");
    expect(out).toContain("**Explanation:** Network defense protects networks.");
    expect(out).not.toMatch(/\n{3,}/);
  });

  it("strips italic meta paragraphs from rich docs only", () => {
    const doc: RichTextDoc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Answer: Confidentiality" }] },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Type: Single word · Difficulty: Easy · Source: Module 1, slide 6",
              marks: [{ type: "italic" }],
            },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "Source: my own notes" }] },
      ],
    };
    const out = stripStudyMetaFromRichDoc(doc);
    expect(out.content).toHaveLength(2);
    expect(JSON.stringify(out)).not.toContain("Difficulty");
    expect(JSON.stringify(out)).toContain("Source: my own notes");
  });
});
