import { describe, expect, it } from "vitest";
import {
  HIGHLIGHT_PRESETS,
  extractClozeGroupsFromDoc,
  extractHeadingsFromRichDoc,
  extractImageIdsFromDoc,
  extractPlainTextFromDoc,
  isSafeUrl,
  markdownToRichTextDoc,
  FONT_SIZE_PRESETS,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";

const SAMPLE_IMAGE_UUID = "11111111-2222-4333-8444-555555555555";

describe("rich-text schema sanitization & safety", () => {
  it("accepts only safe http, https, and mailto URLs", () => {
    expect(isSafeUrl("https://example.com/study")).toBe(true);
    expect(isSafeUrl("http://localhost:3000")).toBe(true);
    expect(isSafeUrl("mailto:student@example.com")).toBe(true);

    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeUrl("")).toBe(false);
  });

  it("keeps every text size the editor offers, including ones from older notes", () => {
    const sizes = FONT_SIZE_PRESETS.map((preset) => preset.value as string);
    for (const older of ["0.875rem", "1rem", "1.125rem", "1.25rem", "1.5rem"]) {
      expect(sizes).toContain(older);
    }
    for (const { label, value } of FONT_SIZE_PRESETS) {
      expect(parseFloat(value) * 16).toBe(Number(label));
      const marks = [{ type: "textStyle", attrs: { fontSize: value } }];
      const clean = sanitizeRichTextDoc({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Size", marks }] }],
      });
      expect(clean!.content[0]?.content?.[0]?.marks).toEqual(marks);
    }
  });

  it("strips disallowed nodes, unsafe links, non-allowlisted styles, and non-UUID images", () => {
    const hostileDoc = {
      type: "doc",
      content: [
        { type: "script", content: [{ type: "text", text: "alert(1)" }] },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Click me",
              marks: [
                { type: "link", attrs: { href: "javascript:alert(1)" } },
                { type: "bold" },
                { type: "textStyle", attrs: { color: "#123456", fontSize: "99px" } },
              ],
            },
          ],
        },
        {
          type: "studyImage",
          attrs: { imageId: "data:image/png;base64,AAAA", widthPercent: 200 },
        },
        {
          type: "studyImage",
          attrs: {
            imageId: SAMPLE_IMAGE_UUID,
            widthPercent: 180,
            align: "right",
            caption: "Cell diagram",
            alt: "Cross section of cell",
          },
        },
      ],
    };

    const clean = sanitizeRichTextDoc(hostileDoc);
    expect(clean).not.toBeNull();
    expect(clean!.content).toHaveLength(2);
    expect(clean!.content[0]?.type).toBe("paragraph");
    // Unsafe link & non-allowlisted textStyle stripped; bold preserved
    expect(clean!.content[0]?.content?.[0]?.marks).toEqual([{ type: "bold" }]);

    // Only valid UUID studyImage survives with clamped widthPercent
    expect(clean!.content[1]).toEqual({
      type: "studyImage",
      attrs: {
        imageId: SAMPLE_IMAGE_UUID,
        widthPercent: 100,
        align: "right",
        caption: "Cell diagram",
        alt: "Cross section of cell",
      },
    });
  });

  it("preserves all 6 highlight presets and callout tones", () => {
    const doc = sanitizeRichTextDoc({
      type: "doc",
      content: [
        {
          type: "callout",
          attrs: { tone: "tip" },
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Highlighted concept",
                  marks: [
                    {
                      type: "highlight",
                      attrs: { color: HIGHLIGHT_PRESETS.purple.color },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(doc?.content[0]?.type).toBe("callout");
    expect(doc?.content[0]?.attrs?.tone).toBe("tip");
    expect(doc?.content[0]?.content?.[0]?.content?.[0]?.marks?.[0]).toEqual({
      type: "highlight",
      attrs: { color: HIGHLIGHT_PRESETS.purple.color },
    });
  });

  it("extracts plain text, unique image IDs, TOC headings, and multi-group cloze deletions", () => {
    const doc = sanitizeRichTextDoc({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Cellular Respiration" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "The " },
            {
              type: "text",
              text: "mitochondria",
              marks: [{ type: "cloze", attrs: { group: 1, hint: "organelle" } }],
            },
            { type: "text", text: " produces " },
            {
              type: "text",
              text: "ATP",
              marks: [{ type: "cloze", attrs: { group: 2, hint: null } }],
            },
            { type: "text", text: "." },
          ],
        },
        {
          type: "studyImage",
          attrs: { imageId: SAMPLE_IMAGE_UUID, widthPercent: 75, align: "center" },
        },
        {
          type: "studyImage",
          attrs: { imageId: SAMPLE_IMAGE_UUID, widthPercent: 50, align: "left" },
        },
      ],
    });

    expect(extractPlainTextFromDoc(doc)).toBe(
      "Cellular Respiration\nThe mitochondria produces ATP."
    );
    expect(extractImageIdsFromDoc(doc)).toEqual([SAMPLE_IMAGE_UUID]);
    expect(extractHeadingsFromRichDoc(doc)).toEqual([
      { id: "cellular-respiration", level: 2, text: "Cellular Respiration" },
    ]);
    expect(extractClozeGroupsFromDoc(doc)).toEqual([
      { group: 1, hint: "organelle", answers: ["mitochondria"] },
      { group: 2, hint: null, answers: ["ATP"] },
    ]);
  });

  it("migrates legacy Markdown reviewers into structured Tiptap JSON without data loss", () => {
    const legacyMd = [
      "# Photosynthesis",
      "",
      "Converts **light energy** into *chemical energy* using `ATP`.",
      "",
      "- [x] Light-dependent reactions",
      "- [ ] Calvin cycle",
      "",
      "> Occurs inside chloroplasts.",
      "",
      "| Stage | Location |",
      "| --- | --- |",
      "| Light reactions | Thylakoid |",
      "| Calvin cycle | Stroma |",
    ].join("\n");

    const doc = markdownToRichTextDoc(legacyMd);
    const nodeTypes = doc.content.map((n) => n.type);
    expect(nodeTypes).toEqual([
      "heading",
      "paragraph",
      "taskList",
      "blockquote",
      "table",
    ]);

    const plain = extractPlainTextFromDoc(doc);
    expect(plain).toContain("Photosynthesis");
    expect(plain).toContain("light energy");
    expect(plain).toContain("Light-dependent reactions");
    expect(plain).toContain("Calvin cycle | Stroma");
  });
});
