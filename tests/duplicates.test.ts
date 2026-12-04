import { describe, expect, it } from "vitest";
import {
  buildFlashcardDuplicateSignature,
  buildQuestionDuplicateSignature,
  buildUniqueCopyQuestionText,
  findDuplicateChoiceText,
  hasDuplicateByKey,
  normalizeDuplicateKey,
} from "@/lib/validation/duplicates";
import {
  validateBulkCsvImport,
  validateBulkJsonImport,
} from "@/lib/validation/bulk-import";

const TOPIC_ID = "22222222-2222-4222-8222-222222222101";

describe("Duplicate normalization and entity detection", () => {
  it("normalizes case, surrounding spaces, and repeated inner whitespace", () => {
    expect(normalizeDuplicateKey("  Introduction   to Networking ")).toBe(
      "introduction to networking"
    );
    expect(normalizeDuplicateKey("ITSP4B")).toBe("itsp4b");
  });

  it("detects duplicate subjects, topics, and reviewers while excluding self on edit", () => {
    const existing = [
      { id: "1", name: "Introduction to Networking" },
      { id: "2", name: "OSI Model" },
    ];

    expect(
      hasDuplicateByKey("  introduction  to networking ", existing, (i) => i.name)
    ).toBe(true);
    expect(
      hasDuplicateByKey("Introduction to Networking", existing, (i) => i.name, "1")
    ).toBe(false);
    expect(
      hasDuplicateByKey("OSI MODEL", existing, (i) => i.name, "1")
    ).toBe(true);
    expect(
      hasDuplicateByKey("TCP/IP Suite", existing, (i) => i.name)
    ).toBe(false);
  });

  it("matches duplicate quiz questions by type + normalized prompt", () => {
    const a = buildQuestionDuplicateSignature({
      type: "identification",
      question: "What layer handles routing?",
    });
    const b = buildQuestionDuplicateSignature({
      type: "identification",
      question: "  what   layer handles routing? ",
    });
    const differentType = buildQuestionDuplicateSignature({
      type: "multiple_choice",
      question: "What layer handles routing?",
    });

    expect(a).toBe(b);
    expect(a).not.toBe(differentType);
  });

  it("detects duplicate multiple-choice options case-insensitively", () => {
    expect(
      findDuplicateChoiceText([
        { text: "TCP" },
        { text: "UDP" },
        { text: "  tcp " },
      ])
    ).toBe("tcp");

    expect(
      findDuplicateChoiceText([{ text: "TCP" }, { text: "UDP" }, { text: "ICMP" }])
    ).toBeNull();
  });

  it("builds accurate signatures for basic, image-only, cloze, and occlusion flashcards", () => {
    const basicA = buildFlashcardDuplicateSignature({
      type: "flashcard_basic",
      question: "Define DNS",
      answer: { backText: "Domain Name System" },
    });
    const basicB = buildFlashcardDuplicateSignature({
      type: "flashcard_basic",
      question: "  define   dns ",
      answer: { backText: "Resolves domains to IPs" },
    });
    expect(basicA).toBe(basicB);

    // Distinct image-only front cards must NOT falsely collide
    const imgCardA = buildFlashcardDuplicateSignature({
      type: "flashcard_basic",
      question: "[Image front]",
      question_json: {
        type: "doc",
        content: [{ type: "studyImage", attrs: { imageId: "img-1" } }],
      },
      answer: { backText: "Diagram A", backJson: null },
    });
    const imgCardB = buildFlashcardDuplicateSignature({
      type: "flashcard_basic",
      question: "[Image front]",
      question_json: {
        type: "doc",
        content: [{ type: "studyImage", attrs: { imageId: "img-2" } }],
      },
      answer: { backText: "Diagram B", backJson: null },
    });
    expect(imgCardA).not.toBe(imgCardB);

    const occA = buildFlashcardDuplicateSignature({
      type: "flashcard_occlusion",
      question: "Label the heart",
      answer: { imageId: "img-heart", masks: [], mode: "hide_all_guess_one" },
    });
    const occB = buildFlashcardDuplicateSignature({
      type: "flashcard_occlusion",
      question: "  LABEL   THE HEART ",
      answer: { imageId: "img-heart", masks: [], mode: "hide_all_guess_one" },
    });
    expect(occA).toBe(occB);
  });

  it("generates unique question copy suffixes without colliding", () => {
    expect(
      buildUniqueCopyQuestionText("What is HTTP?", ["What is HTTP?"])
    ).toBe("What is HTTP? (Copy)");
    expect(
      buildUniqueCopyQuestionText("What is HTTP?", [
        "What is HTTP?",
        "What is HTTP? (Copy)",
        "What is HTTP? (Copy 2)",
      ])
    ).toBe("What is HTTP? (Copy 3)");
  });

  it("flags duplicate rows within JSON and CSV bulk imports", () => {
    const json = JSON.stringify([
      {
        type: "true_or_false",
        question: "TCP is connection-oriented.",
        choices: null,
        answer: { correct: true },
      },
      {
        type: "true_or_false",
        question: "  tcp is   connection-oriented. ",
        choices: null,
        answer: { correct: true },
      },
    ]);

    const jsonRes = validateBulkJsonImport(json, TOPIC_ID);
    expect(jsonRes.rows).toHaveLength(2);
    expect(jsonRes.rows[0]?.valid).toBe(true);
    expect(jsonRes.rows[1]?.valid).toBe(false);
    expect(jsonRes.rows[1]?.errors.join(" ")).toContain("Duplicate of row #1");

    const csv = [
      "type,question,choices_json,answer_json,explanation",
      'true_or_false,"UDP is connectionless.",,"{""correct"":true}",""',
      'true_or_false,"udp is connectionless.",,"{""correct"":true}",""',
    ].join("\n");

    const csvRes = validateBulkCsvImport(csv, TOPIC_ID);
    expect(csvRes.rows[0]?.valid).toBe(true);
    expect(csvRes.rows[1]?.valid).toBe(false);
    expect(csvRes.rows[1]?.errors.join(" ")).toContain("Duplicate of row #1");
  });
});
