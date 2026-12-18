import { describe, expect, it } from "vitest";
import {
  isRedundantExplanation,
  stripRedundantExplanationsFromMarkdown,
  stripRedundantExplanationsFromRichDoc,
} from "@/lib/reviewers/explanation-quality";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  SAMPLE_UNIVERSAL_REVIEWER_OBJECT,
  generateExternalAiPrompt,
} from "@/lib/import/prompt-generator";
import type { RichTextDoc } from "@/types/database";

const SPYWARE_Q = "9. Which malware secretly collects information about users?";
const SPYWARE_E = "Spyware secretly gathers information about users.";

describe("isRedundantExplanation", () => {
  it("catches an explanation that only rewords the question and answer", () => {
    expect(isRedundantExplanation(SPYWARE_Q, "Spyware", SPYWARE_E)).toBe(true);
    expect(
      isRedundantExplanation(
        "What is the primary purpose of network defense?",
        "Protect networks",
        "Network defense protects networks."
      )
    ).toBe(true);
  });

  it("catches an acronym question whose explanation repeats the meaning", () => {
    expect(
      isRedundantExplanation(
        "22. What does IDS stand for?",
        "Intrusion Detection System",
        "IDS stands for Intrusion Detection System."
      )
    ).toBe(true);
  });

  it("keeps explanations that add a reason, contrast, number or new detail", () => {
    const keeps = (e: string) =>
      expect(isRedundantExplanation(SPYWARE_Q, "Spyware", e)).toBe(false);
    keeps("Spyware runs in the background and sends keystrokes to an attacker.");
    keeps("Unlike spyware, users collect information.");
    keeps("Spyware secretly collects information about 500 users.");
    expect(
      isRedundantExplanation(
        "Which port does secure web traffic use?",
        "Port 443",
        "Secure web traffic uses port 443 with TLS."
      )
    ).toBe(false);
  });

  it("keeps every explanation in the built-in sample", () => {
    for (const q of SAMPLE_UNIVERSAL_REVIEWER_OBJECT.questions) {
      expect(isRedundantExplanation(q.question, q.answer, q.explanation)).toBe(false);
    }
  });
});

describe("hiding repeated explanations in a reviewer", () => {
  it("removes only the repeated one from Markdown", () => {
    const out = stripRedundantExplanationsFromMarkdown(
      [
        `### ${SPYWARE_Q}`,
        "",
        "**Answer:** Spyware",
        "",
        `**Explanation:** ${SPYWARE_E}`,
        "",
        "### 10. Which malware copies itself across a network?",
        "",
        "**Answer:** Worm",
        "",
        "**Explanation:** It needs no host file, so one infected computer can reach the rest.",
      ].join("\n")
    );
    expect(out).not.toContain("gathers");
    expect(out).toContain("**Answer:** Spyware\n\n### 10.");
    expect(out).toContain("It needs no host file");
  });

  it("removes only the repeated one from rich text", () => {
    const p = (label: string, text: string) => ({
      type: "paragraph",
      content: [
        { type: "text", text: `${label}: `, marks: [{ type: "bold" }] },
        { type: "text", text },
      ],
    });
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: SPYWARE_Q }] },
        p("Answer", "Spyware"),
        p("Explanation", SPYWARE_E),
        p("Explanation", "Keyloggers are a common kind."),
      ],
    } as unknown as RichTextDoc;
    const out = JSON.stringify(stripRedundantExplanationsFromRichDoc(doc));
    expect(out).not.toContain("gathers");
    expect(out).toContain("Keyloggers");
    expect(doc.content).toHaveLength(4);
  });
});

describe("AI prompt explanation rules", () => {
  it("bans repeated explanations and allows leaving them blank", () => {
    const prompt = generateExternalAiPrompt(DEFAULT_AI_PROMPT_CONFIG);
    expect(prompt).toContain("NEVER restate or reword the question and answer");
    expect(prompt).toContain("leave the explanation blank");
  });

  it("leaves the rules out when explanations are off", () => {
    const prompt = generateExternalAiPrompt({
      ...DEFAULT_AI_PROMPT_CONFIG,
      includeExplanations: false,
    });
    expect(prompt).not.toContain("NEVER restate");
    expect(prompt).toContain("Omit explanations completely");
  });
});
