import type {
  MemorizeConfig,
  MemorizeEvaluationKind,
  MemorizeItem,
  MemorizeLearningState,
  MemorizeProgressRecord,
  MemorizeRecallOutcome,
  MemorizeSession,
  MemorizeSessionStrategy,
  ProgressiveHideLevel,
} from "@/types/memorize";
import {
  getNextProgressiveLevel,
  getPreviousProgressiveLevel,
} from "@/lib/memorize/progressive";
import { evaluateMemorizeModeCompatibility } from "@/lib/memorize/compatibility";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Configurable baseline spaced review intervals (never rigid universal claims). */
export const MEMORIZE_REVIEW_INTERVALS = {
  incorrectMinutes: 10,
  difficultHours: 4,
  correctWithHintsDays: 1,
  correctNoHintsDays: 3,
  consistentFirstDays: 7,
  consistentMaxDays: 14,
  /** Minimum delay between independent recalls before classifying as Mastered */
  delayedMasteryGapHours: 12,
} as const;

export function createInitialMemorizeProgress(
  item: MemorizeItem,
  now = Date.now()
): MemorizeProgressRecord {
  const sourceLabel = [item.subjectName, item.topicName, item.reviewerTitle]
    .filter(Boolean)
    .slice(0, 2)
    .join(" · ");

  return {
    itemId: item.id,
    title: item.title,
    sourceLabel: sourceLabel || undefined,
    reviewerId: item.reviewerId,
    topicId: item.topicId,
    subjectId: item.subjectId,
    contentHash: item.contentHash,
    contentChanged: false,
    state: "new",
    lastMode: evaluateMemorizeModeCompatibility(item).recommendedMode,
    recommendedHideLevel: 25,
    attempts: 0,
    independentRecalls: 0,
    assistedRecalls: 0,
    incorrectAttempts: 0,
    consecutiveIndependent: 0,
    totalHintsUsed: 0,
    lastAccuracy: 0,
    bestAccuracy: 0,
    intervalDays: 0,
    lastReviewedAt: 0,
    lastIndependentAt: 0,
    nextReviewAt: now,
    startedAt: now,
  };
}

/**
 * Reconciles a stored progress record against current source material.
 * If the underlying reviewer paragraph/section changed significantly (different hash),
 * downgrade stale `mastered` status back to `reviewing` and flag `contentChanged`.
 */
export function reconcileMemorizeProgressWithSource(
  record: MemorizeProgressRecord | undefined,
  item: MemorizeItem
): MemorizeProgressRecord | undefined {
  if (!record) return undefined;
  if (record.contentHash === item.contentHash) return record;

  return {
    ...record,
    title: item.title,
    contentHash: item.contentHash,
    contentChanged: true,
    state: record.state === "mastered" ? "reviewing" : record.state,
    consecutiveIndependent: Math.min(1, record.consecutiveIndependent),
    nextReviewAt: Math.min(record.nextReviewAt, Date.now()),
  };
}

const MAX_TRACKED_STRUGGLED_WORDS = 40;

function mergeStruggledWords(
  existing: Record<string, number> | undefined,
  struggledKeys: readonly string[] | undefined,
  recalledKeys: readonly string[] | undefined,
  decayAllOnCleanRecall: boolean
): Record<string, number> | undefined {
  const map: Record<string, number> = { ...(existing ?? {}) };

  if (decayAllOnCleanRecall) {
    for (const key of Object.keys(map)) {
      const nextVal = Math.floor((map[key] ?? 0) * 0.5);
      if (nextVal <= 0) delete map[key];
      else map[key] = nextVal;
    }
  }

  if (recalledKeys) {
    for (const raw of recalledKeys) {
      const key = raw.trim().toLowerCase();
      if (!key || !(key in map)) continue;
      const nextVal = (map[key] ?? 0) - 1;
      if (nextVal <= 0) delete map[key];
      else map[key] = nextVal;
    }
  }

  if (struggledKeys) {
    for (const raw of struggledKeys) {
      const key = raw.trim().toLowerCase();
      if (!key) continue;
      map[key] = Math.min(8, (map[key] ?? 0) + 1);
    }
  }

  const entries = Object.entries(map);
  if (entries.length === 0) return undefined;
  if (entries.length <= MAX_TRACKED_STRUGGLED_WORDS) return map;

  entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return Object.fromEntries(entries.slice(0, MAX_TRACKED_STRUGGLED_WORDS));
}

function inferEvaluationKind(
  outcome: MemorizeRecallOutcome
): MemorizeEvaluationKind {
  if (outcome.evaluationKind) return outcome.evaluationKind;
  return outcome.mode === "type_memory" || outcome.mode === "sequence"
    ? "evaluated"
    : "self_reported";
}

/**
 * Safely reconciles a persisted memorization session against updated source items.
 * - If the active item's content hash is unchanged, preserves `liveState` (including
 *   the exact hidden-word indices and drafts) without regenerating patterns.
 * - If the source reviewer content changed, updates the item and invalidates only
 *   the stale `liveState` pattern so out-of-bounds indices are never applied.
 */
export function reconcileMemorizeSessionWithSource(
  session: MemorizeSession,
  freshItemsById: ReadonlyMap<string, MemorizeItem>
): MemorizeSession {
  let anyItemChanged = false;
  const nextItems = session.items.map((item) => {
    const fresh = freshItemsById.get(item.id);
    if (!fresh) return item;
    if (fresh.contentHash !== item.contentHash) {
      anyItemChanged = true;
      return fresh;
    }
    return item;
  });

  const activeItem = nextItems[session.currentIndex] ?? nextItems[0];
  const liveStateValid =
    Boolean(session.liveState) &&
    Boolean(activeItem) &&
    session.liveState!.itemId === activeItem!.id &&
    session.liveState!.itemContentHash === activeItem!.contentHash;

  if (!anyItemChanged && (!session.liveState || liveStateValid)) {
    return session;
  }

  return {
    ...session,
    items: nextItems,
    liveState: liveStateValid ? session.liveState : undefined,
    updatedAt: Date.now(),
  };
}

/**
 * Computes updated adaptive difficulty, spaced review interval, and honest
 * learning state from a completed memorization attempt.
 *
 * Key integrity rules:
 * - Focused mistake-practice drills (`isFocusedPractice === true`) NEVER inflate
 *   independent recall counts, never advance difficulty, and never grant Mastered status.
 * - Passive full reveals (`wasPassiveReveal === true`) NEVER increment independent
 *   recall, NEVER advance difficulty, and NEVER grant Mastered status.
 * - Assisted recall (hints used or Answer Bank) schedules a shorter interval and caps
 *   state below Mastered.
 * - `mastered` strictly requires >= 2 consecutive independent recalls (0 hints, >= 90%
 *   accuracy) with delayed reinforcement (>= 12h after prior independent recall) OR
 *   >= 3 consecutive independent recalls at full difficulty.
 */
export function recordMemorizeOutcome(
  previous: MemorizeProgressRecord | undefined,
  item: MemorizeItem,
  outcome: MemorizeRecallOutcome,
  now = Date.now()
): {
  record: MemorizeProgressRecord;
  shouldRepeatInSession: boolean;
  nextRecommendedAction: string;
} {
  const base =
    reconcileMemorizeProgressWithSource(previous, item) ??
    createInitialMemorizeProgress(item, now);

  const clampedAccuracy = Math.max(0, Math.min(100, Math.round(outcome.accuracy)));
  const hintsUsed = Math.max(0, Math.floor(outcome.hintsUsed));
  const currentHideLevel: ProgressiveHideLevel =
    outcome.hideLevel ?? base.recommendedHideLevel;
  const evaluationKind = inferEvaluationKind(outcome);

  // Focused mistake practice: strictly separate from full independent recall & mastery
  if (outcome.isFocusedPractice) {
    const updatedStruggled = mergeStruggledWords(
      base.struggledWords,
      outcome.struggledWordKeys,
      clampedAccuracy >= 80 ? outcome.recalledWordKeys : undefined,
      false
    );
    return {
      record: {
        ...base,
        title: item.title,
        contentHash: item.contentHash,
        contentChanged: false,
        focusedPracticeCount: (base.focusedPracticeCount ?? 0) + 1,
        struggledWords: updatedStruggled,
        lastReviewedAt: now,
      },
      shouldRepeatInSession: false,
      nextRecommendedAction:
        clampedAccuracy >= 85
          ? "Focused drill complete. Retry the full material to verify independent recall."
          : "Focused mistakes updated. Practice once more or retry the complete material.",
    };
  }

  // Passive full reveal: record study touch without inflating recall or mastery
  if (outcome.wasPassiveReveal) {
    const nextLevel = getPreviousProgressiveLevel(currentHideLevel) ?? 25;
    const updatedStruggled = mergeStruggledWords(
      base.struggledWords,
      outcome.struggledWordKeys,
      undefined,
      false
    );
    return {
      record: {
        ...base,
        title: item.title,
        contentHash: item.contentHash,
        contentChanged: false,
        lastMode: outcome.mode,
        lastEvaluationKind: evaluationKind,
        lastRecallWasAssisted: true,
        struggledWords: updatedStruggled,
        attempts: base.attempts + 1,
        totalHintsUsed: base.totalHintsUsed + hintsUsed,
        recommendedHideLevel: nextLevel === 0 ? 25 : nextLevel,
        state: base.state === "new" ? "learning" : base.state === "mastered" ? "reviewing" : base.state,
        lastReviewedAt: now,
        nextReviewAt: now + MEMORIZE_REVIEW_INTERVALS.difficultHours * HOUR_MS,
      },
      shouldRepeatInSession: true,
      nextRecommendedAction: "Try recalling actively before revealing all words.",
    };
  }

  const isIncorrect = clampedAccuracy < 60;
  const isDifficult = clampedAccuracy >= 60 && clampedAccuracy < 82;
  const isCleanIndependent =
    outcome.wasIndependent && hintsUsed === 0 && clampedAccuracy >= 85;
  const isAssistedSuccess = !isIncorrect && !isDifficult && !isCleanIndependent;

  let recommendedHideLevel = currentHideLevel;
  let intervalDays = base.intervalDays;
  let nextReviewAt = now;
  let state: MemorizeLearningState = base.state;
  let independentRecalls = base.independentRecalls;
  let assistedRecalls = base.assistedRecalls;
  let incorrectAttempts = base.incorrectAttempts;
  let consecutiveIndependent = base.consecutiveIndependent;
  let lastIndependentAt = base.lastIndependentAt;
  let shouldRepeatInSession = false;
  let nextRecommendedAction = "Continue to the next item.";

  if (isIncorrect) {
    incorrectAttempts += 1;
    consecutiveIndependent = 0;
    const lowered = getPreviousProgressiveLevel(currentHideLevel);
    recommendedHideLevel = lowered && lowered > 0 ? lowered : 25;
    intervalDays = 0;
    nextReviewAt = now + MEMORIZE_REVIEW_INTERVALS.incorrectMinutes * 60 * 1000;
    state = incorrectAttempts >= 2 ? "difficult" : "learning";
    shouldRepeatInSession = true;
    nextRecommendedAction = "Queued again after a few items at an easier level.";
  } else if (isDifficult) {
    assistedRecalls += 1;
    consecutiveIndependent = 0;
    recommendedHideLevel = currentHideLevel;
    intervalDays = MEMORIZE_REVIEW_INTERVALS.difficultHours / 24;
    nextReviewAt = now + MEMORIZE_REVIEW_INTERVALS.difficultHours * HOUR_MS;
    state = "difficult";
    shouldRepeatInSession = false;
    nextRecommendedAction = "Scheduled to review again later today.";
  } else if (isAssistedSuccess) {
    assistedRecalls += 1;
    consecutiveIndependent = 0;
    // Keep same hiding level when hints or assisted answer bank were used
    recommendedHideLevel = currentHideLevel;
    intervalDays = MEMORIZE_REVIEW_INTERVALS.correctWithHintsDays;
    nextReviewAt = now + intervalDays * DAY_MS;
    state = base.independentRecalls > 0 ? "reviewing" : "learning";
    nextRecommendedAction = "Good assisted recall. Review tomorrow with fewer hints.";
  } else {
    // Genuine independent recall (0 hints, >= 85% accuracy)
    const hadDelayedGap =
      base.lastIndependentAt > 0 &&
      now - base.lastIndependentAt >=
        MEMORIZE_REVIEW_INTERVALS.delayedMasteryGapHours * HOUR_MS;

    independentRecalls += 1;
    consecutiveIndependent += 1;
    lastIndependentAt = now;

    // Step up difficulty smoothly when recalling cleanly
    const raised = getNextProgressiveLevel(currentHideLevel);
    recommendedHideLevel = raised ?? 100;

    if (consecutiveIndependent === 1) {
      intervalDays = MEMORIZE_REVIEW_INTERVALS.correctNoHintsDays;
    } else if (consecutiveIndependent === 2) {
      intervalDays = MEMORIZE_REVIEW_INTERVALS.consistentFirstDays;
    } else {
      intervalDays = Math.min(
        MEMORIZE_REVIEW_INTERVALS.consistentMaxDays,
        Math.max(
          MEMORIZE_REVIEW_INTERVALS.consistentFirstDays,
          Math.round(Math.max(3, base.intervalDays) * 1.8)
        )
      );
    }

    nextReviewAt = now + intervalDays * DAY_MS;

    const reachedMastery =
      clampedAccuracy >= 90 &&
      ((consecutiveIndependent >= 2 && hadDelayedGap) ||
        consecutiveIndependent >= 3);

    state = reachedMastery ? "mastered" : "reviewing";
    nextRecommendedAction = reachedMastery
      ? `Mastered. Next spaced review in ${intervalDays} days.`
      : `Independent recall recorded. Next review in ${intervalDays} days.`;
  }

  const updatedStruggled = mergeStruggledWords(
    base.struggledWords,
    outcome.struggledWordKeys,
    outcome.recalledWordKeys,
    isCleanIndependent
  );

  const updated: MemorizeProgressRecord = {
    ...base,
    title: item.title,
    contentHash: item.contentHash,
    contentChanged: false,
    lastMode: outcome.mode,
    lastEvaluationKind: evaluationKind,
    lastRecallWasAssisted: !isCleanIndependent,
    struggledWords: updatedStruggled,
    recommendedHideLevel,
    attempts: base.attempts + 1,
    independentRecalls,
    assistedRecalls,
    incorrectAttempts,
    consecutiveIndependent,
    totalHintsUsed: base.totalHintsUsed + hintsUsed,
    lastAccuracy: clampedAccuracy,
    bestAccuracy: Math.max(base.bestAccuracy, clampedAccuracy),
    intervalDays,
    lastReviewedAt: now,
    lastIndependentAt,
    nextReviewAt,
    state,
  };

  return {
    record: updated,
    shouldRepeatInSession,
    nextRecommendedAction,
  };
}

export function isMemorizeItemDue(
  record: MemorizeProgressRecord | undefined,
  now = Date.now()
): boolean {
  if (!record || record.state === "new") return false;
  return Boolean(record.contentChanged) || record.nextReviewAt <= now;
}

export function computeMemorizeProgressPercent(
  record: MemorizeProgressRecord | undefined
): number {
  if (!record || record.attempts === 0) return 0;
  if (record.state === "mastered") return 100;
  if (record.state === "reviewing") {
    return Math.min(
      85,
      Math.max(55, Math.round(record.lastAccuracy * 0.65 + record.consecutiveIndependent * 15))
    );
  }
  if (record.state === "difficult") {
    return Math.min(45, Math.max(15, Math.round(record.lastAccuracy * 0.5)));
  }
  return Math.min(60, Math.max(20, Math.round(record.lastAccuracy * 0.6)));
}

/**
 * Selects and orders a bounded set of memorization items based on the chosen
 * smart session strategy (`due`, `continue`, `difficult`, `new`, `random`, `selected`).
 */
export function selectMemorizeSessionItems(
  pool: readonly MemorizeItem[],
  progressMap: Record<string, MemorizeProgressRecord>,
  strategy: MemorizeSessionStrategy,
  limit: number,
  now = Date.now()
): MemorizeItem[] {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit || 5)));
  if (pool.length === 0) return [];
  if (strategy === "selected") {
    return pool.slice(0, safeLimit);
  }

  const annotated = pool.map((item, idx) => {
    const rec = reconcileMemorizeProgressWithSource(progressMap[item.id], item);
    const due = isMemorizeItemDue(rec, now);
    const isNew = !rec || rec.state === "new";
    const isDifficult = rec?.state === "difficult" || (rec?.incorrectAttempts ?? 0) > 0;
    const isInProgress = Boolean(rec && rec.state !== "new" && rec.state !== "mastered");
    return { item, idx, rec, due, isNew, isDifficult, isInProgress };
  });

  if (strategy === "random") {
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy.slice(0, safeLimit);
  }

  const sorted = [...annotated].sort((a, b) => {
    if (strategy === "due") {
      if (a.due !== b.due) return a.due ? -1 : 1;
      if (a.isDifficult !== b.isDifficult) return a.isDifficult ? -1 : 1;
      if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
      return (a.rec?.nextReviewAt ?? 0) - (b.rec?.nextReviewAt ?? 0) || a.idx - b.idx;
    }
    if (strategy === "difficult") {
      if (a.isDifficult !== b.isDifficult) return a.isDifficult ? -1 : 1;
      const aDiff = (a.rec?.incorrectAttempts ?? 0) - (a.rec?.independentRecalls ?? 0);
      const bDiff = (b.rec?.incorrectAttempts ?? 0) - (b.rec?.independentRecalls ?? 0);
      if (aDiff !== bDiff) return bDiff - aDiff;
      return (a.rec?.lastAccuracy ?? 0) - (b.rec?.lastAccuracy ?? 0) || a.idx - b.idx;
    }
    if (strategy === "continue") {
      if (a.isInProgress !== b.isInProgress) return a.isInProgress ? -1 : 1;
      if (a.due !== b.due) return a.due ? -1 : 1;
      return (b.rec?.lastReviewedAt ?? 0) - (a.rec?.lastReviewedAt ?? 0) || a.idx - b.idx;
    }
    // "new"
    if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
    if (a.due !== b.due) return a.due ? -1 : 1;
    return a.idx - b.idx;
  });

  return sorted.slice(0, safeLimit).map((entry) => entry.item);
}

/**
 * Resolves the effective progressive hiding level for an item given user config
 * and adaptive history.
 */
export function resolveEffectiveHideLevel(
  config: MemorizeConfig,
  record: MemorizeProgressRecord | undefined
): ProgressiveHideLevel {
  if (config.difficulty !== "adaptive") {
    return config.difficulty;
  }
  return record?.recommendedHideLevel ?? 25;
}

export function formatNextReviewLabel(nextReviewAt: number, now = Date.now()): string {
  const diffMs = nextReviewAt - now;
  if (diffMs <= 0) return "Due now";
  const hours = Math.round(diffMs / HOUR_MS);
  if (hours < 1) return "In a few mins";
  if (hours < 24) return `In ${hours}h`;
  const days = Math.round(diffMs / DAY_MS);
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}
