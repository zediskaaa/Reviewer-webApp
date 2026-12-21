import type { SrsCardState, SrsMasteryState, SrsRating } from "@/types/storage";
import type {
  FlashcardBasicRecord,
  FlashcardClozeRecord,
  FlashcardOcclusionRecord,
  QuestionRecord,
  StudyItemRecord,
} from "@/types/database";

export const DEFAULT_EASE_FACTOR = 2.5;
export const MIN_EASE_FACTOR = 1.3;
export const MAX_EASE_FACTOR = 3.5;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const AGAIN_DELAY_MS = 10 * MINUTE_MS;

export function createInitialSrsState(now = Date.now()): SrsCardState {
  return {
    easeFactor: DEFAULT_EASE_FACTOR,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    dueAt: now,
    lastReviewedAt: 0,
    mastery: "new",
  };
}

function deriveMastery(
  repetitions: number,
  intervalDays: number
): SrsMasteryState {
  if (repetitions <= 0 || intervalDays < 1) return "learning";
  if (intervalDays >= 21) return "mastered";
  return "review";
}

function clampEase(ease: number): number {
  return Math.round(
    Math.min(MAX_EASE_FACTOR, Math.max(MIN_EASE_FACTOR, ease)) * 100
  ) / 100;
}

/**
 * Deterministic SM-2 spaced repetition scheduler executed 100% client-side
 * (zero per-rating backend requests).
 */
export function reviewSrsCard(
  previous: SrsCardState | undefined,
  rating: SrsRating,
  now = Date.now()
): SrsCardState {
  const prev = previous ?? createInitialSrsState(now);

  if (rating === "again") {
    return {
      easeFactor: clampEase(prev.easeFactor - 0.2),
      intervalDays: 0,
      repetitions: 0,
      lapses: prev.lapses + 1,
      dueAt: now + AGAIN_DELAY_MS,
      lastReviewedAt: now,
      mastery: "learning",
    };
  }

  if (rating === "hard") {
    const nextEase = clampEase(prev.easeFactor - 0.15);
    const intervalDays =
      prev.repetitions === 0
        ? 0.5 // 12 hours
        : Math.max(1, Math.round(Math.max(1, prev.intervalDays) * 1.2));
    const repetitions = Math.max(1, prev.repetitions);
    return {
      easeFactor: nextEase,
      intervalDays,
      repetitions,
      lapses: prev.lapses,
      dueAt: now + Math.round(intervalDays * DAY_MS),
      lastReviewedAt: now,
      mastery: deriveMastery(repetitions, intervalDays),
    };
  }

  if (rating === "good") {
    const repetitions = prev.repetitions + 1;
    let intervalDays: number;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(
        prev.intervalDays + 1,
        Math.round(prev.intervalDays * prev.easeFactor)
      );
    }
    return {
      easeFactor: prev.easeFactor,
      intervalDays,
      repetitions,
      lapses: prev.lapses,
      dueAt: now + Math.round(intervalDays * DAY_MS),
      lastReviewedAt: now,
      mastery: deriveMastery(repetitions, intervalDays),
    };
  }

  // Easy
  const nextEase = clampEase(prev.easeFactor + 0.15);
  const repetitions = prev.repetitions + 1;
  let intervalDays: number;
  if (repetitions === 1) {
    intervalDays = 4;
  } else if (repetitions === 2) {
    intervalDays = 10;
  } else {
    intervalDays = Math.max(
      prev.intervalDays + 2,
      Math.round(prev.intervalDays * nextEase * 1.3)
    );
  }

  return {
    easeFactor: nextEase,
    intervalDays,
    repetitions,
    lapses: prev.lapses,
    dueAt: now + Math.round(intervalDays * DAY_MS),
    lastReviewedAt: now,
    mastery: deriveMastery(repetitions, intervalDays),
  };
}

export function formatIntervalLabel(intervalDays: number): string {
  if (intervalDays <= 0) return "10m";
  if (intervalDays < 1) {
    const hours = Math.max(1, Math.round(intervalDays * 24));
    return `${hours}h`;
  }
  if (intervalDays < 14) return `${Math.round(intervalDays)}d`;
  if (intervalDays < 60) return `${Math.round(intervalDays / 7)}w`;
  if (intervalDays < 365) return `${Math.round(intervalDays / 30)}mo`;
  return `${(intervalDays / 365).toFixed(1)}y`;
}

export function previewSrsIntervals(
  previous: SrsCardState | undefined,
  now = Date.now()
): Record<SrsRating, string> {
  return {
    again: formatIntervalLabel(reviewSrsCard(previous, "again", now).intervalDays),
    hard: formatIntervalLabel(reviewSrsCard(previous, "hard", now).intervalDays),
    good: formatIntervalLabel(reviewSrsCard(previous, "good", now).intervalDays),
    easy: formatIntervalLabel(reviewSrsCard(previous, "easy", now).intervalDays),
  };
}

export function isSrsCardNew(state: SrsCardState | undefined): boolean {
  return !state || state.lastReviewedAt === 0;
}

export function isSrsCardDue(
  state: SrsCardState | undefined,
  now = Date.now()
): boolean {
  if (!state || state.lastReviewedAt === 0) return true;
  return state.dueAt <= now;
}

export function isSrsCardDifficult(state: SrsCardState | undefined): boolean {
  if (!state || state.lastReviewedAt === 0) return false;
  return (
    state.mastery === "learning" ||
    state.lapses >= 1 ||
    state.easeFactor < 2.0
  );
}

// ============================================================================
// STUDY CARD EXPANSION (BASIC, REVERSED, MULTI-CLOZE, OCCLUSION, QUIZ BANK)
// ============================================================================

export type ReviewCardUnit =
  | {
      cardKey: string;
      sourceId: string;
      topicId: string;
      tags: string[];
      kind: "quiz";
      /** Set when this card covers one pair of a matching question. */
      matchingPair?: {
        promptId: string;
        optionId: string;
        prompt: string;
        answer: string;
      };
      item: QuestionRecord;
    }
  | {
      cardKey: string;
      sourceId: string;
      topicId: string;
      tags: string[];
      kind: "basic";
      reversedVariant: boolean;
      item: FlashcardBasicRecord;
    }
  | {
      cardKey: string;
      sourceId: string;
      topicId: string;
      tags: string[];
      kind: "cloze";
      clozeGroup: number;
      item: FlashcardClozeRecord;
    }
  | {
      cardKey: string;
      sourceId: string;
      topicId: string;
      tags: string[];
      kind: "occlusion";
      targetMaskId: string | null;
      maskIndex: number | null;
      item: FlashcardOcclusionRecord;
    };

export function expandStudyItemsToReviewCards(
  items: StudyItemRecord[]
): ReviewCardUnit[] {
  const units: ReviewCardUnit[] = [];

  for (const item of items) {
    const tags = item.tags ?? [];

    if (item.type === "flashcard_basic") {
      units.push({
        cardKey: item.id,
        sourceId: item.id,
        topicId: item.topic_id,
        tags,
        kind: "basic",
        reversedVariant: false,
        item,
      });
      if (item.choices.reversible) {
        units.push({
          cardKey: `${item.id}:rev`,
          sourceId: item.id,
          topicId: item.topic_id,
          tags,
          kind: "basic",
          reversedVariant: true,
          item,
        });
      }
      continue;
    }

    if (item.type === "flashcard_cloze") {
      const groups =
        item.answer.groups.length > 0
          ? item.answer.groups
          : [{ group: 1, answers: [] }];
      for (const g of groups) {
        units.push({
          cardKey: `${item.id}:c${g.group}`,
          sourceId: item.id,
          topicId: item.topic_id,
          tags,
          kind: "cloze",
          clozeGroup: g.group,
          item,
        });
      }
      continue;
    }

    if (item.type === "flashcard_occlusion") {
      if (item.answer.mode === "hide_all_guess_one" && item.answer.masks.length > 0) {
        item.answer.masks.forEach((mask, idx) => {
          units.push({
            cardKey: `${item.id}:m:${mask.id}`,
            sourceId: item.id,
            topicId: item.topic_id,
            tags,
            kind: "occlusion",
            targetMaskId: mask.id,
            maskIndex: idx,
            item,
          });
        });
      } else {
        units.push({
          cardKey: `${item.id}:occ`,
          sourceId: item.id,
          topicId: item.topic_id,
          tags,
          kind: "occlusion",
          targetMaskId: null,
          maskIndex: null,
          item,
        });
      }
      continue;
    }

    // Matching: one card per pair, so each is answered and scheduled on its own
    if (item.type === "matching") {
      const pairUnits = item.choices.prompts.flatMap<ReviewCardUnit>(
        (prompt) => {
          const optionId = item.answer.pairs[prompt.id];
          const option = item.choices.options.find((o) => o.id === optionId);
          if (!option) return [];
          return [
            {
              cardKey: `${item.id}:p:${prompt.id}`,
              sourceId: item.id,
              topicId: item.topic_id,
              tags,
              kind: "quiz",
              matchingPair: {
                promptId: prompt.id,
                optionId: option.id,
                prompt: prompt.text,
                answer: option.text,
              },
              item,
            },
          ];
        }
      );
      if (pairUnits.length > 0) {
        units.push(...pairUnits);
        continue;
      }
    }

    // Standard quiz question bank item
    units.push({
      cardKey: item.id,
      sourceId: item.id,
      topicId: item.topic_id,
      tags,
      kind: "quiz",
      item,
    });
  }

  return units;
}

export interface ReviewCardChoices {
  choices: ReadonlyArray<{ id: string; text: string }>;
  correctChoiceId: string;
}

/** Wrong choices offered next to the right one, at most. */
const MAX_DISTRACTORS = 3;

function normalizeChoiceText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/** FNV-1a, so a card shows the same choices in the same order every time. */
function stableHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * What the learner recalls on this card, shown as the correct choice; null when
 * the card has no short answer. Reverse swaps sides where a card has two.
 */
function getRecallText(unit: ReviewCardUnit, reverse: boolean): string | null {
  switch (unit.kind) {
    case "basic":
      return unit.reversedVariant !== reverse
        ? unit.item.question
        : unit.item.answer.backText;
    case "cloze": {
      const group = unit.item.answer.groups.find(
        (g) => g.group === unit.clozeGroup
      );
      return group ? group.answers.join(", ") : null;
    }
    case "occlusion": {
      if (!unit.targetMaskId) return null;
      const mask = unit.item.answer.masks.find((m) => m.id === unit.targetMaskId);
      return mask?.answer || mask?.label || null;
    }
    case "quiz": {
      if (unit.matchingPair) {
        return reverse ? unit.matchingPair.prompt : unit.matchingPair.answer;
      }
      if (reverse) return unit.item.question;
      if (unit.item.type === "identification") {
        return unit.item.answer.acceptedAnswers[0] ?? null;
      }
      if (unit.item.type === "enumeration") {
        const { items, ordered } = unit.item.answer;
        return items
          .map((item, idx) =>
            ordered ? `${idx + 1}. ${item.accepted[0] ?? ""}` : item.accepted[0] ?? ""
          )
          .join(ordered ? "; " : ", ");
      }
      return null;
    }
  }
}

/** Cards whose answers can stand in as wrong choices for one another. */
function getChoiceFamily(unit: ReviewCardUnit, reverse: boolean): string {
  if (unit.kind === "basic") {
    // Fronts compete with fronts and backs with backs
    return unit.reversedVariant !== reverse ? "basic:front" : "basic:back";
  }
  if (unit.kind === "quiz" && unit.matchingPair) return "quiz:matching-pair";
  return `${unit.kind}:${unit.item.type}`;
}

/**
 * The choices a card offers in Multiple choice mode, or null when it has none.
 * - Multiple choice questions use their own choices; True/False questions offer True and False.
 * - A matching pair picks from its question's options, or prompts when reversed.
 * - Every other card mixes its answer with answers of other cards of the same
 *   kind in `deck`, so it needs at least one other card to compare against.
 */
export function getReviewCardChoices(
  unit: ReviewCardUnit,
  reverse: boolean,
  deck: readonly ReviewCardUnit[] = []
): ReviewCardChoices | null {
  if (unit.kind === "quiz" && !reverse) {
    const item = unit.item;
    const pair = unit.matchingPair;
    if (pair && item.type === "matching") {
      if (item.choices.options.length < 2) return null;
      return { choices: item.choices.options, correctChoiceId: pair.optionId };
    }
    if (item.type === "multiple_choice") {
      return { choices: item.choices, correctChoiceId: item.answer.correctChoiceId };
    }
    if (item.type === "true_or_false" || item.type === "modified_true_or_false") {
      const isTrue =
        item.type === "true_or_false" ? item.answer.correct : item.answer.isTrue;
      return {
        choices: [
          { id: "true", text: "True" },
          { id: "false", text: "False" },
        ],
        correctChoiceId: isTrue ? "true" : "false",
      };
    }
  }
  if (unit.kind === "quiz" && reverse && unit.matchingPair && unit.item.type === "matching") {
    if (unit.item.choices.prompts.length < 2) return null;
    return {
      choices: unit.item.choices.prompts,
      correctChoiceId: unit.matchingPair.promptId,
    };
  }

  const correct = getRecallText(unit, reverse)?.trim();
  if (!correct) return null;
  const correctKey = normalizeChoiceText(correct);
  const family = getChoiceFamily(unit, reverse);
  const seed = `${unit.cardKey}:${reverse ? "r" : "f"}`;

  const candidates = new Map<string, string>();
  for (const other of deck) {
    // Other masks of one image and other clozes of one note make good wrong
    // choices; a basic card's other side does not.
    if (other.cardKey === unit.cardKey) continue;
    if (unit.kind === "basic" && other.sourceId === unit.sourceId) continue;
    if (getChoiceFamily(other, reverse) !== family) continue;
    const text = getRecallText(other, reverse)?.trim();
    if (!text) continue;
    const key = normalizeChoiceText(text);
    if (key !== correctKey && !candidates.has(key)) candidates.set(key, text);
  }
  if (candidates.size === 0) return null;

  const rank = (key: string) => stableHash(`${seed}:${key}`);
  const distractors = [...candidates.keys()]
    .sort((x, y) => rank(x) - rank(y))
    .slice(0, MAX_DISTRACTORS);
  const keys = [correctKey, ...distractors].sort((x, y) => rank(x) - rank(y));
  return {
    choices: keys.map((key) => ({
      id: key,
      text: key === correctKey ? correct : candidates.get(key)!,
    })),
    correctChoiceId: correctKey,
  };
}
