import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeMemorizeContentHash,
  extractKeywordsFromText,
  isProtectedToken,
  tokenizeMemorizeText,
} from "@/lib/memorize/tokenizer";
import {
  buildMemorizeItemFromSelection,
  extractMemorizeItemsFromReviewer,
} from "@/lib/memorize/extractor";
import {
  computeHiddenWordIndices,
  getNextProgressiveLevel,
  getPreviousProgressiveLevel,
} from "@/lib/memorize/progressive";
import {
  buildFirstLetterTokens,
  formatFirstLetterPlain,
} from "@/lib/memorize/first-letter";
import {
  evaluateExactWording,
  evaluateTypeFromMemory,
} from "@/lib/memorize/comparison";
import {
  buildShuffledSequenceOrder,
  evaluateSequenceOrder,
  evaluateUnorderedEnumerationRecall,
  reorderSequenceIndices,
} from "@/lib/memorize/sequence";
import {
  computeMemorizeProgressPercent,
  createInitialMemorizeProgress,
  isMemorizeItemDue,
  reconcileMemorizeProgressWithSource,
  recordMemorizeOutcome,
  resolveEffectiveHideLevel,
  selectMemorizeSessionItems,
} from "@/lib/memorize/scheduler";
import { DEFAULT_MEMORIZE_CONFIG } from "@/types/memorize";
import type { RichTextDoc } from "@/types/database";

describe("Memorize tokenizer & extractor", () => {
  it("protects numbers, scientific terms, CIDR notation, formulas, acronyms, and negations", () => {
    expect(isProtectedToken("192.168.1.0/26")).toBe(true);
    expect(isProtectedToken("H2O")).toBe(true);
    expect(isProtectedToken("mRNA")).toBe(true);
    expect(isProtectedToken("TCP")).toBe(true);
    expect(isProtectedToken("not")).toBe(true);
    expect(isProtectedToken("hindi")).toBe(true);
    expect(isProtectedToken("network")).toBe(false);
  });

  it("tokenizes English, Filipino, punctuation, and line breaks cleanly without losing characters", () => {
    const sample =
      "Ang Computer Network ay isang koleksyon ng interconnected devices.\nGumagamit ito ng /26 subnet at H₂O sensors!";
    const tokens = tokenizeMemorizeText(sample);
    expect(tokens.map((t) => t.raw).join("")).toBe(sample);
    const words = tokens.filter((t) => t.eligible && t.kind === "word");
    expect(words.length).toBeGreaterThanOrEqual(12);
    expect(words.some((w) => w.raw === "/26" && w.protectedTerm)).toBe(true);
    expect(words.some((w) => w.raw === "H₂O" && w.protectedTerm)).toBe(true);
    expect(tokens.some((t) => t.kind === "punctuation" && t.raw === ".")).toBe(true);
  });

  it("extracts ordered lists as sequences and bullet lists as unordered enumerations from RichTextDoc", () => {
    const doc: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "OSI Model Layers" }],
        },
        {
          type: "orderedList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Physical" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Data Link" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Network" }] }] },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Common Protocols" }],
        },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "HTTP" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "DNS" }] }] },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Definition" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "A computer network is a collection of interconnected devices that communicate and share resources.",
            },
          ],
        },
      ],
    };

    const items = extractMemorizeItemsFromReviewer({
      reviewerId: "rev-1",
      reviewerTitle: "Networking Basics",
      content: "",
      content_json: doc,
    });

    expect(items.length).toBe(3);
    expect(items[0]?.kind).toBe("sequence");
    expect(items[0]?.orderRequired).toBe(true);
    expect(items[0]?.sequenceItems).toEqual(["Physical", "Data Link", "Network"]);

    expect(items[1]?.kind).toBe("enumeration");
    expect(items[1]?.orderRequired).toBe(false);
    expect(items[1]?.sequenceItems).toEqual(["HTTP", "DNS"]);

    expect(items[2]?.kind).toBe("definition");
    expect(items[2]?.title).toBe("Definition");
  });

  it("excludes Tiptap tableHeader rows and Markdown table headers from sequence/data items", () => {
    const richTableDoc: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Subnetting Reference" }],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "CIDR" }] }] },
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Subnet Mask" }] }] },
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Usable Hosts" }] }] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "/24" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "255.255.255.0" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "254" }] }] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "/26" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "255.255.255.192" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "62" }] }] },
              ],
            },
          ],
        },
      ],
    };

    const richItems = extractMemorizeItemsFromReviewer({
      reviewerId: "rev-table",
      reviewerTitle: "Networking",
      content: "",
      content_json: richTableDoc,
    });

    expect(richItems).toHaveLength(1);
    expect(richItems[0]?.kind).toBe("passage");
    expect(richItems[0]?.sequenceItems).toBeUndefined();
    expect(richItems[0]?.tableHeaders).toEqual(["CIDR", "Subnet Mask", "Usable Hosts"]);
    expect(richItems[0]?.text).not.toContain("CIDR: Subnet Mask");
    expect(richItems[0]?.text).toContain("/24: 255.255.255.0 · 254");
    expect(richItems[0]?.text).toContain("/26: 255.255.255.192 · 62");

    const mdItems = extractMemorizeItemsFromReviewer({
      reviewerId: "rev-md-table",
      reviewerTitle: "Networking MD",
      content:
        "## Subnet Table\n\n| CIDR | Subnet Mask | Usable Hosts |\n| --- | --- | --- |\n| /24 | 255.255.255.0 | 254 |\n| /25 | 255.255.255.128 | 126 |",
    });

    expect(mdItems).toHaveLength(1);
    expect(mdItems[0]?.kind).toBe("passage");
    expect(mdItems[0]?.tableHeaders).toEqual(["CIDR", "Subnet Mask", "Usable Hosts"]);
    expect(mdItems[0]?.text).not.toContain("CIDR: Subnet Mask");
    expect(mdItems[0]?.text).not.toContain("---");
    expect(mdItems[0]?.text).toContain("/25: 255.255.255.128 · 126");
  });

  it("handles empty or trivially short selections gracefully", () => {
    expect(buildMemorizeItemFromSelection({ text: "   " })).toBeNull();
    expect(buildMemorizeItemFromSelection({ text: "hi" })).toBeNull();
    const valid = buildMemorizeItemFromSelection({
      text: "Photosynthesis converts light energy into chemical energy.",
    });
    expect(valid).not.toBeNull();
    expect(valid?.keywords.length).toBeGreaterThan(0);
  });
});

describe("Progressive Word Hiding", () => {
  it("preserves previously hidden words strictly as difficulty grows (25% ⊂ 50% ⊂ 75% ⊂ 100%)", () => {
    const text =
      "A computer network is a collection of interconnected devices that communicate and share resources through wired or wireless links.";
    const tokens = tokenizeMemorizeText(text);
    const seed = computeMemorizeContentHash(text);

    const h0 = computeHiddenWordIndices(tokens, 0, seed, true);
    const h25 = computeHiddenWordIndices(tokens, 25, seed, true);
    const h50 = computeHiddenWordIndices(tokens, 50, seed, true);
    const h75 = computeHiddenWordIndices(tokens, 75, seed, true);
    const h100 = computeHiddenWordIndices(tokens, 100, seed, true);

    expect(h0.size).toBe(0);
    expect(h25.size).toBeGreaterThan(0);
    expect(h25.size).toBeLessThan(h50.size);
    expect(h50.size).toBeLessThan(h75.size);
    expect(h75.size).toBeLessThan(h100.size);

    for (const idx of h25) expect(h50.has(idx)).toBe(true);
    for (const idx of h50) expect(h75.has(idx)).toBe(true);
    for (const idx of h75) expect(h100.has(idx)).toBe(true);

    // Deterministic across repeated calls
    const h50Again = computeHiddenWordIndices(tokens, 50, seed, true);
    expect(Array.from(h50Again)).toEqual(Array.from(h50));

    expect(getNextProgressiveLevel(25)).toBe(50);
    expect(getNextProgressiveLevel(100)).toBeNull();
    expect(getPreviousProgressiveLevel(50)).toBe(25);
    expect(getPreviousProgressiveLevel(0)).toBeNull();
  });

  it("prioritizes domain keywords & protected terms before filler stopwords when keywordPriority is enabled", () => {
    const text = "The mitochondria produces ATP in the cell and is vital for life.";
    const tokens = tokenizeMemorizeText(text);
    const seed = computeMemorizeContentHash(text);
    const h25 = computeHiddenWordIndices(tokens, 25, seed, true);
    const atpToken = tokens.find((t) => t.raw === "ATP");
    const theToken = tokens.find((t) => t.raw === "The");
    expect(atpToken && h25.has(atpToken.wordIndex)).toBe(true);
    expect(theToken && h25.has(theToken.wordIndex)).toBe(false);
  });
});

describe("First Letter Mode", () => {
  it("preserves punctuation, newlines, and supports progressive clue reduction", () => {
    const text = "A computer network is fast.\nIt uses TCP!";
    const tokens = tokenizeMemorizeText(text);

    const fullPlain = formatFirstLetterPlain(tokens, "full");
    expect(fullPlain).toContain("A c_______ n______ i_ f___.\nI_ u___ T__!");

    const keywordTokens = buildFirstLetterTokens(tokens, "keywords");
    const minimalTokens = buildFirstLetterTokens(tokens, "minimal");

    const hiddenInKeywords = keywordTokens.filter((t) => t.fullyHidden).length;
    const hiddenInMinimal = minimalTokens.filter((t) => t.fullyHidden).length;
    expect(hiddenInMinimal).toBeGreaterThanOrEqual(hiddenInKeywords);
  });

  it("handles CIDR, IP addresses, abbreviations, colons, and chemical formulas cleanly for inline completion", () => {
    const text = "CIDR : Subnet Mask\n/26 uses 192.168.1.0 and H₂O";
    const tokens = tokenizeMemorizeText(text);
    const fl = buildFirstLetterTokens(tokens, "full");

    const cidr = fl.find((e) => e.token.raw === "CIDR");
    const colon = fl.find((e) => e.token.raw === ":");
    const subnet = fl.find((e) => e.token.raw === "Subnet");
    const slash26 = fl.find((e) => e.token.raw === "/26");
    const ip = fl.find((e) => e.token.raw === "192.168.1.0");
    const water = fl.find((e) => e.token.raw === "H₂O");

    expect(cidr?.leading).toBe("C");
    expect(cidr?.hiddenTailLength).toBe(3);
    expect(colon?.interactive).toBe(false);
    expect(subnet?.leading).toBe("S");
    expect(subnet?.hiddenTailLength).toBe(5);
    expect(slash26?.leading).toBe("/2");
    expect(slash26?.hiddenTailLength).toBe(1);
    expect(ip?.leading).toBe("1");
    expect(ip?.interactive).toBe(true);
    expect(water?.leading).toBe("H");
    expect(water?.hiddenTailLength).toBe(2);
  });
});

describe("Type from Memory comparison & alignment", () => {
  const baseOpts = DEFAULT_MEMORIZE_CONFIG.checking;

  it("aligns omitted words without cascading errors to every subsequent word", () => {
    const original =
      "A computer network is a collection of interconnected devices that communicate and share resources.";
    // User omitted "collection"
    const typed =
      "A computer network is a of interconnected devices that communicate and share resources.";

    const res = evaluateExactWording(original, typed, baseOpts);
    expect(res.missingCount).toBe(1);
    expect(res.incorrectCount).toBe(0);
    expect(res.correctCount).toBe(13);
    expect(res.accuracy).toBeGreaterThanOrEqual(90);
    expect(
      res.segments.some(
        (s) => s.status === "missing" && s.expected === "collection"
      )
    ).toBe(true);
  });

  it("detects out-of-order words cleanly", () => {
    const original = "Alpha beta gamma delta";
    const typed = "Alpha gamma beta delta";
    const res = evaluateExactWording(original, typed, baseOpts);
    expect(res.outOfOrderCount).toBeGreaterThanOrEqual(1);
    expect(res.segments.some((s) => s.status === "out_of_order")).toBe(true);
  });

  it("strictly protects numbers, formulas, acronyms, and negations even when allowMinorSpelling is enabled", () => {
    const fuzzyOpts = { ...baseOpts, allowMinorSpelling: true };

    // Ordinary long word with 1-char typo is forgiven as minor_typo
    const typoRes = evaluateExactWording(
      "Interconnected devices communicate",
      "Interconected devices communicate",
      fuzzyOpts
    );
    expect(typoRes.segments.some((s) => s.status === "minor_typo")).toBe(true);
    expect(typoRes.accuracy).toBe(100);

    // Numbers / formulas / negations MUST NOT be fuzzy-forgiven
    const numRes = evaluateExactWording(
      "Subnet mask /26 requires 64 addresses",
      "Subnet mask /25 requires 65 addresses",
      fuzzyOpts
    );
    expect(numRes.incorrectCount).toBeGreaterThanOrEqual(2);
    expect(numRes.accuracy).toBeLessThan(80);

    const negRes = evaluateExactWording(
      "This process does not require oxygen",
      "This process does now require oxygen",
      fuzzyOpts
    );
    expect(negRes.incorrectCount).toBe(1);
  });

  it("evaluates Keywords-only mode with custom editable keywords and honest disclaimer", () => {
    const original =
      "Cellular respiration converts glucose and oxygen into ATP energy.";
    const res = evaluateTypeFromMemory(
      original,
      "It turns glucose with oxygen to make ATP.",
      {
        ...baseOpts,
        method: "keywords",
        customKeywords: ["glucose", "oxygen", "ATP", "mitochondria"],
      }
    );

    expect(res.method).toBe("keywords");
    expect(res.correctCount).toBe(3);
    expect(res.totalExpected).toBe(4);
    expect(res.accuracy).toBe(75);
    expect(res.disclaimer).toContain("does not evaluate");
    expect(extractKeywordsFromText(original).length).toBeGreaterThan(0);
  });
});

describe("Sequence Memorization", () => {
  it("never produces an already-solved shuffle for count >= 2", () => {
    const fixedRng = () => 0.999999; // worst case for Fisher-Yates (swaps with self)
    const shuffled = buildShuffledSequenceOrder(4, fixedRng);
    expect(shuffled).not.toEqual([0, 1, 2, 3]);
    expect([...shuffled].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
  });

  it("distinguishes ordered sequences from unordered enumerations", () => {
    const items = ["Physical", "Data Link", "Network"];
    const reversed = [2, 1, 0];

    const orderedEval = evaluateSequenceOrder(items, reversed, true);
    expect(orderedEval.passed).toBe(false);
    expect(orderedEval.correctCount).toBe(1); // middle item matches position 1

    const unorderedEval = evaluateSequenceOrder(items, reversed, false);
    expect(unorderedEval.passed).toBe(true);
    expect(unorderedEval.accuracy).toBe(100);
  });

  it("rejects duplicate, missing, and invalid indices in sequence evaluation", () => {
    const items = ["Physical", "Data Link", "Network", "Transport"];
    const res = evaluateSequenceOrder(items, [0, 0, -1, 99], true);

    expect(res.passed).toBe(false);
    expect(res.correctCount).toBe(1);
    expect(res.duplicateCount).toBe(1);
    expect(res.missingCount).toBe(1);
    expect(res.invalidCount).toBe(1);
    expect(res.slots[1]?.issue).toBe("duplicate");
    expect(res.slots[2]?.issue).toBe("missing");
    expect(res.slots[3]?.issue).toBe("invalid");
  });

  it("reorders indices immutably across rapid drags, boundary positions, and out-of-range moves", () => {
    const original = [2, 0, 3, 1];
    // Move last item to first position
    const step1 = reorderSequenceIndices(original, 3, 0);
    expect(step1).toEqual([1, 2, 0, 3]);
    // Original snapshot stays unmutated for safe cancel/restore
    expect(original).toEqual([2, 0, 3, 1]);

    // Move first item to last position
    const step2 = reorderSequenceIndices(step1, 0, 3);
    expect(step2).toEqual([2, 0, 3, 1]);

    // Rapid consecutive reorders preserve all unique indices
    let cur = [...original];
    cur = reorderSequenceIndices(cur, 0, 2);
    cur = reorderSequenceIndices(cur, 2, 1);
    cur = reorderSequenceIndices(cur, 1, 99); // clamped to last
    cur = reorderSequenceIndices(cur, 3, -5); // clamped to first
    expect([...cur].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
  });

  it("evaluates Any-order mode through genuine active recall (handling order independence, duplicates, missing & invalid entries)", () => {
    const canonical = ["HTTP", "DNS", "SMTP", "FTP"];

    // Recalling in completely different order passes
    const fullRecall = evaluateUnorderedEnumerationRecall(canonical, [
      "ftp",
      "SMTP",
      "dns",
      "HTTP",
    ]);
    expect(fullRecall.passed).toBe(true);
    expect(fullRecall.accuracy).toBe(100);
    expect(fullRecall.missingItems).toEqual([]);

    // Duplicates do not inflate score; missing & invalid entries are tracked accurately
    const partialWithDup = evaluateUnorderedEnumerationRecall(canonical, [
      "HTTP",
      "http",
      "DNS",
      "InvalidProtocol",
    ]);
    expect(partialWithDup.passed).toBe(false);
    expect(partialWithDup.matchedCount).toBe(2);
    expect(partialWithDup.duplicateCount).toBe(1);
    expect(partialWithDup.unmatchedCount).toBe(1);
    expect(partialWithDup.missingItems).toEqual(["SMTP", "FTP"]);
    expect(partialWithDup.accuracy).toBeLessThan(60);

    // Protected CIDR / numeric rows are never fuzzy-forgiven
    const cidrRecall = evaluateUnorderedEnumerationRecall(
      ["/24: 255.255.255.0 · 254", "/26: 255.255.255.192 · 62"],
      ["/25"],
      { allowMinorSpelling: true }
    );
    expect(cidrRecall.matchedCount).toBe(0);
    expect(cidrRecall.passed).toBe(false);
  });

  it("enforces inline First Letter completion, breathable Progressive masks, and Pointer-based Sequence DnD in UI source", () => {
    const root = path.resolve(__dirname, "..");
    const studioSrc = fs.readFileSync(
      path.join(root, "components/memorize/memorize-studio.tsx"),
      "utf8"
    );
    const cssSrc = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    const sortableSrc = fs.readFileSync(
      path.join(root, "components/memorize/sequence-sortable-list.tsx"),
      "utf8"
    );

    // First Letter mode uses continuous inline letter completion (folio-fl-lead + folio-fl-chars + folio-fl-underline)
    expect(studioSrc).toContain("folio-fl-word");
    expect(studioSrc).toContain("folio-fl-lead");
    expect(studioSrc).toContain("folio-fl-chars");
    expect(studioSrc).toContain("folio-fl-underline");
    expect(cssSrc).toContain("clip-path: inset(0 100% 0 0)");
    expect(cssSrc).toContain("clip-path: inset(0 0% 0 0)");

    // Progressive masks enforce compact line-height inside tall readable paragraphs so lines never collide
    expect(cssSrc).toContain(".folio-mem-mask");
    expect(cssSrc).toContain("line-height: 1.35;");

    // Sequence uses Pointer Events + FLIP (not legacy HTML5 draggable) with Escape cancel & touch long-press
    expect(sortableSrc).toContain("onPointerDown");
    expect(sortableSrc).toContain("pointercancel");
    expect(sortableSrc).toContain("Escape");
    expect(sortableSrc).toContain("touchAction: \"none\"");
    expect(sortableSrc).not.toContain("onDragStart");
  });
});

describe("Adaptive difficulty, spaced scheduling, honest mastery & source hash reconciliation", () => {
  const sampleItem = buildMemorizeItemFromSelection({
    text: "Mitosis is cell division resulting in two identical daughter cells.",
    title: "Mitosis",
  })!;

  it("never counts passive full reveal as independent recall or mastery", () => {
    const now = 1_700_000_000_000;
    const res = recordMemorizeOutcome(
      undefined,
      sampleItem,
      {
        mode: "progressive",
        accuracy: 100,
        hintsUsed: 0,
        wasIndependent: false,
        wasPassiveReveal: true,
        hideLevel: 75,
      },
      now
    );

    expect(res.record.independentRecalls).toBe(0);
    expect(res.record.state).not.toBe("mastered");
    expect(res.shouldRepeatInSession).toBe(true);
    expect(res.record.recommendedHideLevel).toBe(50);
  });

  it("requires delayed independent reinforcement before reaching Mastered status", () => {
    const t0 = 1_700_000_000_000;

    // First clean independent recall -> reviewing (3 days), NOT mastered yet
    const r1 = recordMemorizeOutcome(
      undefined,
      sampleItem,
      {
        mode: "type_memory",
        accuracy: 96,
        hintsUsed: 0,
        wasIndependent: true,
      },
      t0
    );
    expect(r1.record.state).toBe("reviewing");
    expect(r1.record.intervalDays).toBe(3);

    // Immediate second recall 1 minute later -> still reviewing (not yet delayed)
    const r2Immediate = recordMemorizeOutcome(
      r1.record,
      sampleItem,
      {
        mode: "type_memory",
        accuracy: 98,
        hintsUsed: 0,
        wasIndependent: true,
      },
      t0 + 60_000
    );
    expect(r2Immediate.record.state).toBe("reviewing");

    // Delayed second independent recall 24 hours later -> mastered (7 days)!
    const r2Delayed = recordMemorizeOutcome(
      r1.record,
      sampleItem,
      {
        mode: "type_memory",
        accuracy: 95,
        hintsUsed: 0,
        wasIndependent: true,
      },
      t0 + 24 * 60 * 60 * 1000
    );
    expect(r2Delayed.record.state).toBe("mastered");
    expect(r2Delayed.record.intervalDays).toBe(7);
    expect(computeMemorizeProgressPercent(r2Delayed.record)).toBe(100);
  });

  it("downgrades stale mastered status when underlying reviewer content is edited", () => {
    const now = 1_700_000_000_000;
    const base = createInitialMemorizeProgress(sampleItem, now);
    const masteredRec = {
      ...base,
      state: "mastered" as const,
      consecutiveIndependent: 3,
      nextReviewAt: now + 7 * 24 * 60 * 60 * 1000,
    };

    const editedItem = {
      ...sampleItem,
      text: "Mitosis is nuclear division producing two genetically identical diploid daughter cells.",
      contentHash: computeMemorizeContentHash(
        "Mitosis is nuclear division producing two genetically identical diploid daughter cells."
      ),
    };

    const reconciled = reconcileMemorizeProgressWithSource(
      masteredRec,
      editedItem
    );
    expect(reconciled?.contentChanged).toBe(true);
    expect(reconciled?.state).toBe("reviewing");
    expect(isMemorizeItemDue(reconciled, now)).toBe(true);
  });

  it("adapts difficulty downward on mistakes and prioritizes due/difficult items in smart selection", () => {
    const now = 1_700_000_000_000;
    const itemA = buildMemorizeItemFromSelection({
      text: "First networking item for testing due order.",
      title: "Item A",
    })!;
    const itemB = buildMemorizeItemFromSelection({
      text: "Second networking item that was missed.",
      title: "Item B",
    })!;

    const missedB = recordMemorizeOutcome(
      undefined,
      itemB,
      {
        mode: "progressive",
        accuracy: 35,
        hintsUsed: 2,
        wasIndependent: false,
        hideLevel: 75,
      },
      now
    );

    expect(missedB.record.recommendedHideLevel).toBe(50);
    expect(
      resolveEffectiveHideLevel(DEFAULT_MEMORIZE_CONFIG, missedB.record)
    ).toBe(50);
    expect(missedB.shouldRepeatInSession).toBe(true);

    const progressMap = {
      [itemB.id]: { ...missedB.record, nextReviewAt: now - 1000 },
    };

    const selected = selectMemorizeSessionItems(
      [itemA, itemB],
      progressMap,
      "due",
      2,
      now
    );
    expect(selected[0]?.id).toBe(itemB.id);
  });
});
