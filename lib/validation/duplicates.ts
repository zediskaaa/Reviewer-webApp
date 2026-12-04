import type { FlashcardOnlyType, RichTextNode } from "@/types/database";

/**
 * Canonical case-insensitive, whitespace-collapsed key for duplicate detection.
 * Catches variations like "Topic 1", "  topic   1 ", and "TOPIC 1".
 */
export function normalizeDuplicateKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function hasDuplicateByKey<T extends { id: string }>(
  candidateText: string,
  existingItems: readonly T[],
  getText: (item: T) => string,
  excludeId?: string
): boolean {
  const target = normalizeDuplicateKey(candidateText);
  if (!target) return false;
  return existingItems.some(
    (item) =>
      item.id !== excludeId && normalizeDuplicateKey(getText(item)) === target
  );
}

export function buildQuestionDuplicateSignature(input: {
  type: string;
  question: string;
}): string {
  return `${input.type}::${normalizeDuplicateKey(input.question)}`;
}

function collectImageIds(node: unknown, out: string[]): void {
  if (!node || typeof node !== "object") return;
  const record = node as Partial<RichTextNode>;
  if (
    record.type === "studyImage" &&
    record.attrs &&
    typeof record.attrs.imageId === "string"
  ) {
    out.push(record.attrs.imageId);
  }
  if (Array.isArray(record.content)) {
    for (const child of record.content) {
      collectImageIds(child, out);
    }
  }
}

export function buildFlashcardDuplicateSignature(input: {
  type: FlashcardOnlyType;
  question: string;
  question_json?: unknown;
  answer: unknown;
}): string {
  const normalizedQuestion = normalizeDuplicateKey(input.question);
  const answerObj =
    input.answer && typeof input.answer === "object"
      ? (input.answer as Record<string, unknown>)
      : {};

  if (input.type === "flashcard_basic") {
    const backText =
      typeof answerObj.backText === "string"
        ? normalizeDuplicateKey(answerObj.backText)
        : "";

    // For image-only fronts (`[Image front]`), compare embedded image IDs + back text
    // so two different diagram flashcards are not falsely treated as duplicates.
    if (normalizedQuestion === "[image front]") {
      const frontImages: string[] = [];
      const backImages: string[] = [];
      collectImageIds(input.question_json, frontImages);
      collectImageIds(answerObj.backJson, backImages);
      return `flashcard_basic::img::${frontImages.join(",")}::${backText}::${backImages.join(",")}`;
    }

    return `flashcard_basic::front::${normalizedQuestion}`;
  }

  if (input.type === "flashcard_cloze") {
    return `flashcard_cloze::${normalizedQuestion}`;
  }

  // flashcard_occlusion: same diagram image + same prompt text
  const imageId =
    typeof answerObj.imageId === "string" ? answerObj.imageId.trim() : "";
  return `flashcard_occlusion::${imageId}::${normalizedQuestion}`;
}

export function findDuplicateChoiceText(
  choices: readonly { text: string }[]
): string | null {
  const seen = new Set<string>();
  for (const choice of choices) {
    const key = normalizeDuplicateKey(choice.text);
    if (!key) continue;
    if (seen.has(key)) return choice.text.trim();
    seen.add(key);
  }
  return null;
}

export function buildUniqueCopyQuestionText(
  sourceQuestion: string,
  existingQuestions: readonly string[],
  maxLength = 2000
): string {
  const existingKeys = new Set(
    existingQuestions.map((q) => normalizeDuplicateKey(q))
  );
  const base = sourceQuestion.trim();

  for (let n = 1; n <= 99; n += 1) {
    const suffix = n === 1 ? " (Copy)" : ` (Copy ${n})`;
    const candidate = `${base.slice(0, Math.max(1, maxLength - suffix.length))}${suffix}`;
    if (!existingKeys.has(normalizeDuplicateKey(candidate))) {
      return candidate;
    }
  }

  const fallbackSuffix = ` (Copy ${Date.now().toString().slice(-4)})`;
  return `${base.slice(0, Math.max(1, maxLength - fallbackSuffix.length))}${fallbackSuffix}`;
}
