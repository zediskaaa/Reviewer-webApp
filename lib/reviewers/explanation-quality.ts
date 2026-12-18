import type { RichTextDoc, RichTextNode } from "@/types/database";

/**
 * Imported reviewers sometimes carry an "explanation" that only rewords the
 * question and its answer ("Which malware secretly collects information about
 * users?" / "Spyware" / "Spyware secretly gathers information about users.").
 * It teaches nothing, so the reader hides it. The saved reviewer is untouched.
 *
 * The check is deliberately cautious: anything that adds a reason, a contrast,
 * a number, an acronym or more than one new word is kept.
 */
const FILLER = new Set(
  (
    "a an the this that these those it its they their them he she his her we our you your i " +
    "is are was were be been being am do does did has have had can could may might must will would shall should " +
    "of in on at to from by for with about into over under as and or so than then there here " +
    "which what who whom whose when where why how also very just used use uses using called known refers means " +
    "correct answer statement true false following " +
    "ang ng nang sa mga ay na at para ito iyon si ni kay o rin din"
  ).split(" ")
);

/** Words that signal a reason or contrast, which is worth reading. */
const SIGNAL =
  /\b(because|since|unlike|whereas|while|although|however|instead|not|never|without|rather|therefore|hence|e\.g|example|such as|kasi|dahil|hindi)\b|n['’]t\b/i;

const SUFFIXES = ["ations", "ation", "ions", "ion", "ing", "ers", "er", "ed", "es", "ly", "s", "e"];

function stem(word: string): string {
  for (const suffix of SUFFIXES) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 4) {
      return word.slice(0, -suffix.length);
    }
  }
  return word;
}

function contentWords(text: string): Array<{ raw: string; stem: string }> {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((raw) => !FILLER.has(raw.toLowerCase()))
    .map((raw) => ({ raw, stem: stem(raw.toLowerCase()) }));
}

/** True when the explanation only repeats the question and answer. */
export function isRedundantExplanation(
  question: string,
  answer: string,
  explanation: string
): boolean {
  if (!question.trim() || !answer.trim() || !explanation.trim()) return false;
  if (SIGNAL.test(explanation)) return false;

  const words = contentWords(explanation);
  if (words.length === 0) return false;
  const known = new Set(contentWords(`${question} ${answer}`).map((w) => w.stem));
  const added = words.filter((w) => !known.has(w.stem));

  if (added.length === 0) return true;
  // A single swapped word ("collects" -> "gathers") in a full sentence.
  const only = added[0]!.raw;
  const carriesFact = /\d/.test(only) || /^\p{Lu}{2,}s?$/u.test(only);
  return added.length === 1 && words.length >= 5 && !carriesFact;
}

const EXPLANATION_LABEL = /^\s*(?:\*\*)?Explanation:?(?:\*\*)?:?\s*/i;
const ANSWER_LABEL = /^\s*(?:\*\*)?Answer:?(?:\*\*)?:?\s*/i;
const MARKDOWN_HEADING = /^#{1,6}\s+/;

/** Removes repeated explanations from Markdown reviewer notes. */
export function stripRedundantExplanationsFromMarkdown(markdown: string): string {
  if (!/explanation/i.test(markdown)) return markdown;
  const out: string[] = [];
  let question = "";
  let answer: string[] = [];
  let inAnswer = false;
  const lines = markdown.split("\n");

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (MARKDOWN_HEADING.test(line)) {
      question = line.replace(MARKDOWN_HEADING, "");
      answer = [];
      inAnswer = false;
    } else if (/^\s*\*\*Explanation:/i.test(line)) {
      inAnswer = false;
      let end = i + 1;
      while (end < lines.length && lines[end]!.trim()) end += 1;
      const text = lines.slice(i, end).join(" ").replace(EXPLANATION_LABEL, "");
      if (isRedundantExplanation(question, answer.join(" "), text)) {
        i = end - 1;
        continue;
      }
    } else if (/^\s*\*\*Answer:/i.test(line)) {
      inAnswer = true;
      answer.push(line.replace(ANSWER_LABEL, ""));
    } else if (inAnswer) {
      answer.push(line);
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

function nodeText(node: RichTextNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  const separator = node.type === "paragraph" || node.type === "heading" ? "" : " ";
  return (node.content ?? []).map(nodeText).join(separator);
}

/** Removes repeated explanations from rich-text reviewer notes. */
export function stripRedundantExplanationsFromRichDoc<
  T extends RichTextDoc | null | undefined,
>(doc: T): T {
  if (!doc || !Array.isArray(doc.content)) return doc;
  let question = "";
  let answer = "";
  let inAnswer = false;

  const content = doc.content.filter((node) => {
    const text = nodeText(node);
    if (node.type === "heading") {
      question = text;
      answer = "";
      inAnswer = false;
    } else if (node.type === "paragraph" && /^\s*Explanation:/i.test(text)) {
      inAnswer = false;
      return !isRedundantExplanation(
        question,
        answer,
        text.replace(EXPLANATION_LABEL, "")
      );
    } else if (node.type === "paragraph" && /^\s*Answer:/i.test(text)) {
      inAnswer = true;
      answer = text.replace(ANSWER_LABEL, "");
    } else if (inAnswer) {
      answer += ` ${text}`;
    }
    return true;
  });
  return { ...doc, content } as T;
}
