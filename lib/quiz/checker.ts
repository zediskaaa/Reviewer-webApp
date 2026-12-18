import type { QuestionRecord } from "@/types/database";
import type { QuestionCheckResult, QuizUserAnswer } from "@/types/quiz";

/**
 * Normalizes whitespace deterministically while preserving meaningful scientific casing
 * whenever `caseSensitive` is enabled (e.g., HCO3-, pH, mL vs ML).
 */
export function normalizeAnswerText(raw: string, caseSensitive = false): string {
  const collapsed = raw.trim().replace(/\s+/g, " ");
  return caseSensitive ? collapsed : collapsed.toLowerCase();
}

export function formatCorrectAnswer(question: QuestionRecord): string {
  switch (question.type) {
    case "multiple_choice": {
      const choice = question.choices.find(
        (c) => c.id === question.answer.correctChoiceId
      );
      return choice ? choice.text : question.answer.correctChoiceId;
    }
    case "identification": {
      return question.answer.acceptedAnswers[0] ?? "";
    }
    case "true_or_false": {
      return question.answer.correct ? "True" : "False";
    }
    case "modified_true_or_false": {
      if (question.answer.isTrue) return "True";
      const correction = question.answer.acceptedCorrections?.[0] ?? "";
      return correction ? `False — ${correction}` : "False";
    }
    case "enumeration": {
      return question.answer.items
        .map((item, idx) =>
          question.answer.ordered
            ? `${idx + 1}. ${item.accepted[0] ?? ""}`
            : item.accepted[0] ?? ""
        )
        .join(question.answer.ordered ? "; " : ", ");
    }
    case "matching": {
      const optionMap = new Map(question.choices.options.map((o) => [o.id, o.text]));
      return question.choices.prompts
        .map((prompt) => {
          const optId = question.answer.pairs[prompt.id];
          const optText = optId ? optionMap.get(optId) ?? optId : "—";
          return `${prompt.text} → ${optText}`;
        })
        .join("; ");
    }
  }
}

export function formatUserAnswer(
  question: QuestionRecord,
  answer: QuizUserAnswer | undefined
): string {
  if (!answer) return "Unanswered";

  switch (question.type) {
    case "multiple_choice": {
      if (answer.type !== "multiple_choice" || !answer.choiceId) return "Unanswered";
      const choice = question.choices.find((c) => c.id === answer.choiceId);
      return choice ? choice.text : answer.choiceId;
    }
    case "identification": {
      if (answer.type !== "identification" || !answer.text.trim()) return "Unanswered";
      return answer.text.trim();
    }
    case "true_or_false": {
      if (answer.type !== "true_or_false") return "Unanswered";
      return answer.value ? "True" : "False";
    }
    case "modified_true_or_false": {
      if (answer.type !== "modified_true_or_false") return "Unanswered";
      if (answer.isTrue) return "True";
      const corr = answer.correction.trim();
      return corr ? `False — ${corr}` : "False (no correction entered)";
    }
    case "enumeration": {
      if (answer.type !== "enumeration") return "Unanswered";
      const nonEmpty = answer.entries.map((e) => e.trim()).filter(Boolean);
      if (nonEmpty.length === 0) return "Unanswered";
      return question.answer.ordered
        ? answer.entries.map((e, i) => `${i + 1}. ${e.trim() || "—"}`).join("; ")
        : nonEmpty.join(", ");
    }
    case "matching": {
      if (answer.type !== "matching") return "Unanswered";
      const keys = Object.keys(answer.pairs).filter((k) => Boolean(answer.pairs[k]));
      if (keys.length === 0) return "Unanswered";
      const optionMap = new Map(question.choices.options.map((o) => [o.id, o.text]));
      return question.choices.prompts
        .map((prompt) => {
          const optId = answer.pairs[prompt.id];
          const optText = optId ? optionMap.get(optId) ?? optId : "—";
          return `${prompt.text} → ${optText}`;
        })
        .join("; ");
    }
  }
}

export function isQuestionAnswered(
  question: QuestionRecord,
  answer: QuizUserAnswer | undefined
): boolean {
  if (!answer || answer.type !== question.type) return false;
  switch (answer.type) {
    case "multiple_choice":
      return answer.choiceId.trim().length > 0;
    case "identification":
      return answer.text.trim().length > 0;
    case "true_or_false":
      return typeof answer.value === "boolean";
    case "modified_true_or_false":
      return answer.isTrue || answer.correction.trim().length > 0;
    case "enumeration":
      return answer.entries.some((entry) => entry.trim().length > 0);
    case "matching":
      return (
        question.type === "matching" &&
        question.choices.prompts.some((p) => Boolean(answer.pairs[p.id]))
      );
  }
}

/**
 * Exact maximum bipartite matching for unordered enumeration so that each student entry
 * matches at most one required slot even when accepted aliases overlap.
 */
function matchUnorderedEnumeration(
  entries: string[],
  slots: Array<{ accepted: string[] }>,
  caseSensitive: boolean
): { allCorrect: boolean; itemResults: boolean[]; missedItems: number[] } {
  const normalizedSlots = slots.map(
    (slot) => new Set(slot.accepted.map((a) => normalizeAnswerText(a, caseSensitive)))
  );
  const normalizedEntries = entries.map((e) => normalizeAnswerText(e, caseSensitive));

  // Build adjacency list: entry index -> matching slot indices
  const adj: number[][] = normalizedEntries.map((entry) => {
    if (!entry) return [];
    const matches: number[] = [];
    for (let s = 0; s < normalizedSlots.length; s++) {
      if (normalizedSlots[s]?.has(entry)) {
        matches.push(s);
      }
    }
    return matches;
  });

  // Match slots to entries via augmenting paths (Kuhn's algorithm)
  const slotToEntry = new Array<number>(normalizedSlots.length).fill(-1);
  const entryToSlot = new Array<number>(normalizedEntries.length).fill(-1);

  function tryAugment(entryIdx: number, visitedSlots: boolean[]): boolean {
    const candidates = adj[entryIdx] ?? [];
    for (const slotIdx of candidates) {
      if (visitedSlots[slotIdx]) continue;
      visitedSlots[slotIdx] = true;
      const currentOwner = slotToEntry[slotIdx] ?? -1;
      if (currentOwner === -1 || tryAugment(currentOwner, visitedSlots)) {
        slotToEntry[slotIdx] = entryIdx;
        entryToSlot[entryIdx] = slotIdx;
        return true;
      }
    }
    return false;
  }

  let matchedCount = 0;
  for (let e = 0; e < normalizedEntries.length; e++) {
    const visited = new Array<boolean>(normalizedSlots.length).fill(false);
    if (tryAugment(e, visited)) {
      matchedCount++;
    }
  }

  const itemResults = entryToSlot.map((slot) => slot !== -1);
  const allCorrect = matchedCount === normalizedSlots.length;
  const missedItems = slotToEntry.flatMap((entry, slot) => (entry === -1 ? [slot] : []));
  return { allCorrect, itemResults, missedItems };
}

export function checkQuestionAnswer(
  question: QuestionRecord,
  answer: QuizUserAnswer | undefined
): QuestionCheckResult {
  const answered = isQuestionAnswered(question, answer);
  const correctSummary = formatCorrectAnswer(question);
  const userSummary = formatUserAnswer(question, answer);

  if (!answered || !answer || answer.type !== question.type) {
    return {
      questionId: question.id,
      isAnswered: false,
      isCorrect: false,
      correctSummary,
      userSummary,
    };
  }

  switch (question.type) {
    case "multiple_choice": {
      const userAnswer = answer as Extract<QuizUserAnswer, { type: "multiple_choice" }>;
      return {
        questionId: question.id,
        isAnswered: true,
        isCorrect: userAnswer.choiceId === question.answer.correctChoiceId,
        correctSummary,
        userSummary,
      };
    }

    case "identification": {
      const userAnswer = answer as Extract<QuizUserAnswer, { type: "identification" }>;
      const caseSensitive = Boolean(question.answer.caseSensitive);
      const normalized = normalizeAnswerText(userAnswer.text, caseSensitive);
      const acceptedSet = new Set(
        question.answer.acceptedAnswers.map((a) =>
          normalizeAnswerText(a, caseSensitive)
        )
      );
      return {
        questionId: question.id,
        isAnswered: true,
        isCorrect: acceptedSet.has(normalized),
        correctSummary,
        userSummary,
      };
    }

    case "true_or_false": {
      const userAnswer = answer as Extract<QuizUserAnswer, { type: "true_or_false" }>;
      return {
        questionId: question.id,
        isAnswered: true,
        isCorrect: userAnswer.value === question.answer.correct,
        correctSummary,
        userSummary,
      };
    }

    case "modified_true_or_false": {
      const userAnswer = answer as Extract<
        QuizUserAnswer,
        { type: "modified_true_or_false" }
      >;
      if (question.answer.isTrue) {
        return {
          questionId: question.id,
          isAnswered: true,
          isCorrect: userAnswer.isTrue === true,
          correctSummary,
          userSummary,
        };
      }
      if (userAnswer.isTrue !== false) {
        return {
          questionId: question.id,
          isAnswered: true,
          isCorrect: false,
          correctSummary,
          userSummary,
        };
      }
      const caseSensitive = Boolean(question.answer.caseSensitive);
      const normalizedCorrection = normalizeAnswerText(
        userAnswer.correction,
        caseSensitive
      );
      const accepted = new Set(
        (question.answer.acceptedCorrections ?? []).map((c) =>
          normalizeAnswerText(c, caseSensitive)
        )
      );
      return {
        questionId: question.id,
        isAnswered: true,
        isCorrect: accepted.has(normalizedCorrection),
        correctSummary,
        userSummary,
      };
    }

    case "enumeration": {
      const userAnswer = answer as Extract<QuizUserAnswer, { type: "enumeration" }>;
      const caseSensitive = Boolean(question.answer.caseSensitive);
      const requiredCount = question.answer.items.length;
      const paddedEntries = Array.from(
        { length: requiredCount },
        (_, i) => userAnswer.entries[i] ?? ""
      );

      if (question.answer.ordered) {
        const itemResults = question.answer.items.map((slot, index) => {
          const normalized = normalizeAnswerText(
            paddedEntries[index] ?? "",
            caseSensitive
          );
          if (!normalized) return false;
          const accepted = new Set(
            slot.accepted.map((a) => normalizeAnswerText(a, caseSensitive))
          );
          return accepted.has(normalized);
        });
        return {
          questionId: question.id,
          isAnswered: true,
          isCorrect: itemResults.every(Boolean),
          correctSummary,
          userSummary,
          itemResults,
          missedItems: itemResults.flatMap((ok, index) => (ok ? [] : [index])),
        };
      }

      const { allCorrect, itemResults, missedItems } = matchUnorderedEnumeration(
        paddedEntries,
        question.answer.items,
        caseSensitive
      );
      return {
        questionId: question.id,
        isAnswered: true,
        isCorrect: allCorrect,
        correctSummary,
        userSummary,
        itemResults,
        missedItems,
      };
    }

    case "matching": {
      const userAnswer = answer as Extract<QuizUserAnswer, { type: "matching" }>;
      const pairResults: Record<string, boolean> = {};
      let allCorrect = true;
      for (const prompt of question.choices.prompts) {
        const expected = question.answer.pairs[prompt.id];
        const actual = userAnswer.pairs[prompt.id];
        const match = Boolean(expected) && actual === expected;
        pairResults[prompt.id] = match;
        if (!match) allCorrect = false;
      }
      return {
        questionId: question.id,
        isAnswered: true,
        isCorrect: allCorrect,
        correctSummary,
        userSummary,
        pairResults,
      };
    }
  }
}

export interface AnswerRow {
  key: string;
  /** What the text belongs to: a matching prompt or the position in a sequence. */
  label?: string;
  text: string;
}

/**
 * The correct answers the learner still needs to see, one per row: parts they
 * already got right are left out. Null for questions with a single answer.
 */
export function listMissedAnswers(
  question: QuestionRecord,
  answer: QuizUserAnswer | undefined
): AnswerRow[] | null {
  if (question.type === "matching") {
    const { pairResults } = checkQuestionAnswer(question, answer);
    const optionMap = new Map(question.choices.options.map((o) => [o.id, o.text]));
    return question.choices.prompts
      .filter((prompt) => !pairResults?.[prompt.id])
      .map((prompt) => {
        const optId = question.answer.pairs[prompt.id];
        return {
          key: prompt.id,
          label: prompt.text,
          text: optId ? optionMap.get(optId) ?? optId : "—",
        };
      });
  }
  if (question.type === "enumeration") {
    const { missedItems } = checkQuestionAnswer(question, answer);
    const { items, ordered } = question.answer;
    return items.flatMap((item, index) =>
      missedItems && !missedItems.includes(index)
        ? []
        : [
            {
              key: String(index),
              label: ordered ? `Item ${index + 1}` : undefined,
              text: item.accepted[0] ?? "",
            },
          ]
    );
  }
  return null;
}

/** The learner's own multi-part answer, one part per row; null otherwise. */
export function listUserAnswers(
  question: QuestionRecord,
  answer: QuizUserAnswer | undefined
): AnswerRow[] | null {
  if (!isQuestionAnswered(question, answer)) return null;
  if (question.type === "matching" && answer?.type === "matching") {
    const optionMap = new Map(question.choices.options.map((o) => [o.id, o.text]));
    return question.choices.prompts.map((prompt) => {
      const optId = answer.pairs[prompt.id];
      return {
        key: prompt.id,
        label: prompt.text,
        text: optId ? optionMap.get(optId) ?? optId : "—",
      };
    });
  }
  if (question.type === "enumeration" && answer?.type === "enumeration") {
    return answer.entries.flatMap((entry, index) => {
      const text = entry.trim();
      if (!text && !question.answer.ordered) return [];
      return [
        {
          key: String(index),
          label: question.answer.ordered ? `Item ${index + 1}` : undefined,
          text: text || "—",
        },
      ];
    });
  }
  return null;
}

export type AnswerEvaluationTone = "correct" | "partial" | "incorrect";

/**
 * Classifies a checked quiz answer into `correct`, `partial`, or `incorrect`
 * for question types supporting partial credit/progress (enumeration, matching,
 * and modified true or false where the student correctly identified False).
 */
export function classifyAnswerFeedback(
  question: QuestionRecord,
  answer: QuizUserAnswer | undefined,
  result: QuestionCheckResult
): AnswerEvaluationTone {
  if (result.isCorrect) return "correct";
  if (!result.isAnswered) return "incorrect";

  if (
    question.type === "enumeration" &&
    Array.isArray(result.itemResults) &&
    result.itemResults.some(Boolean)
  ) {
    return "partial";
  }

  if (
    question.type === "matching" &&
    result.pairResults &&
    Object.values(result.pairResults).some(Boolean)
  ) {
    return "partial";
  }

  if (
    question.type === "modified_true_or_false" &&
    !question.answer.isTrue &&
    answer?.type === "modified_true_or_false" &&
    answer.isTrue === false
  ) {
    return "partial";
  }

  return "incorrect";
}
