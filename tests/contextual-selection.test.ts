import { describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { createFolioExtensions } from "@/lib/editor/extensions";
import {
  MAX_CLOZE_GROUP,
  computeFloatingToolbarPosition,
  computeNextClozeGroup,
  inspectClozeSelection,
  resolveContextualToolbarConfig,
  trimSelectionWhitespace,
} from "@/lib/editor/contextual-selection";
import {
  HIGHLIGHT_PRESETS,
  TEXT_COLOR_PRESETS,
  extractClozeGroupsFromDoc,
  extractPlainTextFromDoc,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import {
  flashcardInputSchema,
  questionInputSchema,
  reviewerInputSchema,
} from "@/lib/validation/schemas";
import type { RichTextDoc } from "@/types/database";

const clozeSchema = getSchema(
  createFolioExtensions({
    enableCloze: true,
    enableTables: false,
    enableImages: false,
  })
);

function buildProseMirrorDoc(json: RichTextDoc) {
  return clozeSchema.nodeFromJSON(json);
}

describe("instant Cloze group assignment & selection inspection", () => {
  it("auto-assigns sequential Cloze group numbers and fills gaps cleanly", () => {
    expect(computeNextClozeGroup(null)).toBe(1);
    expect(
      computeNextClozeGroup({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Plain text" }] }],
      })
    ).toBe(1);

    const withC1: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "A " },
            {
              type: "text",
              text: "computer network",
              marks: [{ type: "cloze", attrs: { group: 1, hint: null } }],
            },
            { type: "text", text: " connects devices." },
          ],
        },
      ],
    };
    expect(extractClozeGroupsFromDoc(withC1).map((g) => g.group)).toEqual([1]);
    expect(computeNextClozeGroup(withC1)).toBe(2);

    // Gap filling: c1 and c3 exist -> next auto group should be c2
    const withGap: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "TCP",
              marks: [{ type: "cloze", attrs: { group: 1, hint: null } }],
            },
            { type: "text", text: " and " },
            {
              type: "text",
              text: "UDP",
              marks: [{ type: "cloze", attrs: { group: 3, hint: null } }],
            },
          ],
        },
      ],
    };
    expect(computeNextClozeGroup(withGap)).toBe(2);

    // Saturated groups (1..20) clamp cleanly to MAX_CLOZE_GROUP
    const all20: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: Array.from({ length: MAX_CLOZE_GROUP }, (_, idx) => ({
            type: "text" as const,
            text: `t${idx + 1}`,
            marks: [{ type: "cloze", attrs: { group: idx + 1, hint: null } }],
          })),
        },
      ],
    };
    expect(computeNextClozeGroup(all20)).toBe(MAX_CLOZE_GROUP);
  });

  it("trims accidental leading/trailing spaces and rejects whitespace-only selections", () => {
    const doc = buildProseMirrorDoc({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "A computer network is interconnected." },
          ],
        },
      ],
    });

    // Positions inside paragraph start at 1: "A " = 1..3, "computer network" = 3..19, " " = 19..20
    const trimmed = trimSelectionWhitespace(doc, 2, 20);
    expect(trimmed).toEqual({ from: 3, to: 19 });
    expect(doc.textBetween(trimmed!.from, trimmed!.to)).toBe("computer network");

    // Whitespace-only range returns null (prevents malformed empty Cloze marks)
    expect(trimSelectionWhitespace(doc, 2, 3)).toBeNull();
    expect(trimSelectionWhitespace(doc, 5, 5)).toBeNull();
  });

  it("detects existing Cloze marks, partial overlaps, and contiguous Cloze span expansion", () => {
    const doc = buildProseMirrorDoc({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "The " },
            {
              type: "text",
              text: "mitochondria",
              marks: [
                { type: "bold" },
                { type: "cloze", attrs: { group: 2, hint: "organelle" } },
              ],
            },
            { type: "text", text: " produces ATP." },
          ],
        },
      ],
    });

    // "The " is positions 1..5; "mitochondria" is positions 5..17
    // Selecting only "chondria" (positions 9..17) should detect group 2, hint "organelle",
    // and expand the Cloze span cleanly to cover full "mitochondria" (5..17)
    const partial = inspectClozeSelection(doc, 9, 17);
    expect(partial.hasNonWhitespaceText).toBe(true);
    expect(partial.hasAnyCloze).toBe(true);
    expect(partial.isEntirelyCloze).toBe(true);
    expect(partial.groups).toEqual([2]);
    expect(partial.primaryGroup).toBe(2);
    expect(partial.primaryHint).toBe("organelle");
    expect(partial.expandedClozeRange).toEqual({ from: 5, to: 17 });
    expect(
      doc.textBetween(
        partial.expandedClozeRange!.from,
        partial.expandedClozeRange!.to
      )
    ).toBe("mitochondria");

    // Selecting plain text "ATP" (positions 27..30) reports non-Cloze text ready for instant Cloze
    const plain = inspectClozeSelection(doc, 27, 30);
    expect(plain.hasNonWhitespaceText).toBe(true);
    expect(plain.hasAnyCloze).toBe(false);
    expect(plain.isEntirelyCloze).toBe(false);
    expect(plain.primaryGroup).toBeNull();
    expect(plain.trimmedRange).toEqual({ from: 27, to: 30 });
  });

  it("handles multi-paragraph selections cleanly without crashing", () => {
    const doc = buildProseMirrorDoc({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "First paragraph" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Second paragraph" }],
        },
      ],
    });

    const multi = inspectClozeSelection(doc, 1, doc.content.size - 1);
    expect(multi.hasNonWhitespaceText).toBe(true);
    expect(multi.hasAnyCloze).toBe(false);
    expect(multi.trimmedRange).not.toBeNull();
  });
});

describe("contextual floating toolbar positioning & mobile native-menu compatibility", () => {
  it("positions above selected text on desktop with centered caret and flips below near top", () => {
    const above = computeFloatingToolbarPosition({
      selectionRect: { top: 260, bottom: 282, left: 420, right: 560 },
      scrollContainerRect: { top: 100, bottom: 600, left: 200, right: 1000 },
      viewportWidth: 1280,
      viewportHeight: 800,
      viewportOffsetTop: 0,
      toolbarWidth: 260,
      toolbarHeight: 42,
      isTouch: false,
    });
    expect(above.visible).toBe(true);
    expect(above.placement).toBe("above");
    expect(above.top).toBe(208); // 260 - 42 - 10
    expect(above.left).toBe(360); // center 490 - 130
    expect(above.caretLeftPx).toBe(130);

    // Near top of viewport -> flips cleanly below selection
    const flipped = computeFloatingToolbarPosition({
      selectionRect: { top: 24, bottom: 46, left: 420, right: 560 },
      scrollContainerRect: { top: 12, bottom: 600, left: 200, right: 1000 },
      viewportWidth: 1280,
      viewportHeight: 800,
      viewportOffsetTop: 0,
      toolbarWidth: 260,
      toolbarHeight: 42,
      isTouch: false,
    });
    expect(flipped.visible).toBe(true);
    expect(flipped.placement).toBe("below");
    expect(flipped.top).toBe(56); // 46 + 10
  });

  it("clamps horizontally within narrow mobile viewports without overflow", () => {
    const leftEdge = computeFloatingToolbarPosition({
      selectionRect: { top: 220, bottom: 242, left: 12, right: 54 },
      scrollContainerRect: { top: 64, bottom: 500, left: 10, right: 310 },
      viewportWidth: 320,
      viewportHeight: 568,
      viewportOffsetTop: 0,
      toolbarWidth: 264,
      toolbarHeight: 44,
      isTouch: false,
    });
    expect(leftEdge.visible).toBe(true);
    expect(leftEdge.left).toBe(10);
    expect(leftEdge.left + 264).toBeLessThanOrEqual(310);
    expect(leftEdge.caretLeftPx).toBeGreaterThanOrEqual(18);
  });

  it("avoids native OS selection callouts on touch devices (below handles, above OS bubble, or top-docked)", () => {
    // Plenty of space below selection -> clears drag handles below (selectionBottom + 34)
    const touchBelow = computeFloatingToolbarPosition({
      selectionRect: { top: 180, bottom: 204, left: 60, right: 220 },
      scrollContainerRect: { top: 64, bottom: 460, left: 12, right: 378 },
      viewportWidth: 390,
      viewportHeight: 520, // virtual keyboard open
      viewportOffsetTop: 0,
      toolbarWidth: 264,
      toolbarHeight: 46,
      isTouch: true,
    });
    expect(touchBelow.visible).toBe(true);
    expect(touchBelow.placement).toBe("below");
    expect(touchBelow.top).toBe(238); // 204 + 34 (clears teardrops & leaves OS menu unobstructed above)

    // Selection near bottom just above keyboard -> clears native OS callout above (top - height - 60)
    const touchAbove = computeFloatingToolbarPosition({
      selectionRect: { top: 410, bottom: 432, left: 60, right: 220 },
      scrollContainerRect: { top: 64, bottom: 460, left: 12, right: 378 },
      viewportWidth: 390,
      viewportHeight: 520,
      viewportOffsetTop: 0,
      toolbarWidth: 264,
      toolbarHeight: 46,
      isTouch: true,
    });
    expect(touchAbove.visible).toBe(true);
    expect(touchAbove.placement).toBe("above");
    expect(touchAbove.top).toBe(304); // 410 - 46 - 60 (well above native Android/iOS bubble)

    // Ultra-tight landscape viewport with iOS Safari offsetTop -> safe top-docked fallback
    // (selectionBottom + 34 + 44 = 220 > vpBottom 178, and selectionTop - 44 - 60 = 16 < vpTop 28)
    const tightLandscape = computeFloatingToolbarPosition({
      selectionRect: { top: 120, bottom: 142, left: 100, right: 260 },
      scrollContainerRect: { top: 60, bottom: 185, left: 12, right: 832 },
      viewportWidth: 844,
      viewportHeight: 170,
      viewportOffsetTop: 18,
      toolbarWidth: 264,
      toolbarHeight: 44,
      isTouch: true,
    });
    expect(tightLandscape.visible).toBe(true);
    expect(tightLandscape.placement).toBe("top-docked");
    expect(tightLandscape.top).toBeGreaterThanOrEqual(28);
    expect(tightLandscape.top + 44).toBeLessThanOrEqual(120);
    expect(tightLandscape.caretLeftPx).toBeNull();
  });

  it("hides automatically when selected text scrolls outside the visible editor viewport", () => {
    const scrolledAbove = computeFloatingToolbarPosition({
      selectionRect: { top: 20, bottom: 42, left: 100, right: 220 },
      scrollContainerRect: { top: 80, bottom: 480, left: 12, right: 378 },
      viewportWidth: 390,
      viewportHeight: 844,
      viewportOffsetTop: 0,
      toolbarWidth: 260,
      toolbarHeight: 44,
      isTouch: false,
    });
    expect(scrolledAbove.visible).toBe(false);

    const scrolledBelow = computeFloatingToolbarPosition({
      selectionRect: { top: 520, bottom: 544, left: 100, right: 220 },
      scrollContainerRect: { top: 80, bottom: 480, left: 12, right: 378 },
      viewportWidth: 390,
      viewportHeight: 844,
      viewportOffsetTop: 0,
      toolbarWidth: 260,
      toolbarHeight: 44,
      isTouch: false,
    });
    expect(scrolledBelow.visible).toBe(false);
  });
});

describe("centralized editor-specific contextual toolbar adapters", () => {
  const fullMarks = new Set([
    "bold",
    "italic",
    "underline",
    "strike",
    "highlight",
    "textStyle",
    "subscript",
    "superscript",
    "code",
    "link",
    "cloze",
  ]);

  it("configures Reviewer notes with Bold, Italic, Underline, Highlight, Link and zero Cloze", () => {
    const cfg = resolveContextualToolbarConfig({
      context: "reviewer",
      enableCloze: false,
      supportedMarks: fullMarks,
    });
    expect(cfg.profile).toBe("reviewer");
    expect(cfg.showCloze).toBe(false);
    expect(cfg.primaryActions).toEqual([
      "bold",
      "italic",
      "underline",
      "highlight",
      "link",
    ]);
    expect(cfg.moreActions).toContain("strike");
    expect(cfg.moreActions).toContain("textColor");
    expect(cfg.moreActions).toContain("subscript");
    expect(cfg.moreActions).toContain("superscript");
    expect(cfg.moreActions).toContain("clear");
  });

  it("prioritizes Cloze on Cloze flashcards while hiding Cloze on Basic flashcards and Questions", () => {
    const clozeCfg = resolveContextualToolbarConfig({
      context: "flashcard_front",
      enableCloze: true,
      supportedMarks: fullMarks,
    });
    expect(clozeCfg.profile).toBe("cloze");
    expect(clozeCfg.showCloze).toBe(true);
    expect(clozeCfg.primaryActions).toEqual(["bold", "italic", "underline"]);
    expect(clozeCfg.moreActions).toContain("link");
    expect(clozeCfg.moreActions).toContain("highlight");

    const basicCfg = resolveContextualToolbarConfig({
      context: "flashcard_back",
      enableCloze: false,
      supportedMarks: fullMarks,
    });
    expect(basicCfg.profile).toBe("flashcard");
    expect(basicCfg.showCloze).toBe(false);
    expect(basicCfg.primaryActions).toEqual([
      "bold",
      "italic",
      "underline",
      "highlight",
    ]);

    const questionCfg = resolveContextualToolbarConfig({
      context: "quiz_question",
      enableCloze: false,
      supportedMarks: fullMarks,
    });
    expect(questionCfg.profile).toBe("question");
    expect(questionCfg.showCloze).toBe(false);

    const explanationCfg = resolveContextualToolbarConfig({
      context: "explanation",
      enableCloze: false,
      supportedMarks: fullMarks,
    });
    expect(explanationCfg.profile).toBe("question");
    expect(explanationCfg.showCloze).toBe(false);
  });

  it("filters out any action whose underlying ProseMirror mark is unsupported", () => {
    const minimalMarks = new Set(["bold", "italic"]);
    const cfg = resolveContextualToolbarConfig({
      context: "reviewer",
      enableCloze: true,
      supportedMarks: minimalMarks,
    });
    expect(cfg.showCloze).toBe(false);
    expect(cfg.primaryActions).toEqual(["bold", "italic"]);
    expect(cfg.moreActions).toEqual(["clear"]);
  });

  it("retains every contextual toolbar mark across save/reopen validation with zero network egress", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const topicId = "11111111-2222-4333-8444-555555555555";
      const purpleText = TEXT_COLOR_PRESETS.find((p) => p.id === "purple")!.color!;
      const formattedDoc: RichTextDoc = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "TCP",
                marks: [
                  { type: "bold" },
                  { type: "italic" },
                  { type: "underline" },
                  { type: "highlight", attrs: { color: HIGHLIGHT_PRESETS.yellow.color } },
                  { type: "textStyle", attrs: { color: purpleText } },
                ],
              },
              { type: "text", text: " " },
              {
                type: "text",
                text: "deprecated",
                marks: [{ type: "strike" }, { type: "code" }],
              },
              { type: "text", text: " H" },
              { type: "text", text: "2", marks: [{ type: "subscript" }] },
              { type: "text", text: "O x" },
              { type: "text", text: "2", marks: [{ type: "superscript" }] },
              { type: "text", text: " " },
              {
                type: "text",
                text: "RFC",
                marks: [{ type: "link", attrs: { href: "https://example.com" } }],
              },
            ],
          },
        ],
      };

      const sanitized = sanitizeRichTextDoc(formattedDoc);
      expect(sanitized).not.toBeNull();

      // 1. Reviewer notes save & reopen round-trip
      const reviewerRes = reviewerInputSchema.safeParse({
        topic_id: topicId,
        title: "Networking Fundamentals",
        content: extractPlainTextFromDoc(sanitized),
        content_json: sanitized,
        tags: [],
      });
      expect(reviewerRes.success).toBe(true);
      if (reviewerRes.success) {
        const savedMarks =
          reviewerRes.data.content_json?.content?.[0]?.content?.[0]?.marks?.map(
            (m) => m.type
          ) ?? [];
        expect(savedMarks).toEqual([
          "bold",
          "italic",
          "underline",
          "highlight",
          "textStyle",
        ]);
      }

      // 2. Practice Quiz question + explanation save & reopen round-trip
      const questionRes = questionInputSchema.safeParse({
        topic_id: topicId,
        type: "true_or_false",
        question: extractPlainTextFromDoc(sanitized),
        question_json: sanitized,
        choices: null,
        answer: { correct: true },
        explanation: extractPlainTextFromDoc(sanitized),
        explanation_json: sanitized,
        tags: [],
      });
      expect(questionRes.success).toBe(true);

      // 3. Cloze flashcard save & reopen round-trip (with combined formatting + cloze)
      const clozeDoc: RichTextDoc = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "The " },
              {
                type: "text",
                text: "mitochondria",
                marks: [
                  { type: "bold" },
                  { type: "cloze", attrs: { group: 1, hint: "organelle" } },
                ],
              },
              { type: "text", text: " generates " },
              {
                type: "text",
                text: "ATP",
                marks: [{ type: "cloze", attrs: { group: 2, hint: null } }],
              },
              { type: "text", text: "." },
            ],
          },
        ],
      };
      const clozeGroups = extractClozeGroupsFromDoc(clozeDoc);
      expect(clozeGroups.map((g) => g.group)).toEqual([1, 2]);
      expect(computeNextClozeGroup(clozeDoc)).toBe(3);

      const flashcardRes = flashcardInputSchema.safeParse({
        topic_id: topicId,
        type: "flashcard_cloze",
        question: extractPlainTextFromDoc(clozeDoc),
        question_json: clozeDoc,
        choices: null,
        answer: { groups: clozeGroups },
        explanation: extractPlainTextFromDoc(sanitized),
        explanation_json: sanitized,
        tags: [],
      });
      expect(flashcardRes.success).toBe(true);

      // Confirm ZERO network requests were invoked across all client-side operations
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
