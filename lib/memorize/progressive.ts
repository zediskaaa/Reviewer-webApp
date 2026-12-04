import type {
  MemorizeMaskStrategy,
  ProgressiveHideLevel,
} from "@/types/memorize";
import {
  computeMemorizeContentHash,
  normalizeWordForCompare,
  type MemorizeToken,
} from "@/lib/memorize/tokenizer";

export const PROGRESSIVE_LEVELS: readonly ProgressiveHideLevel[] = [
  0, 25, 50, 75, 100,
] as const;

export interface ProgressiveMaskSelectionParams {
  tokens: readonly MemorizeToken[];
  level: ProgressiveHideLevel;
  seed: string;
  smartShuffle: boolean;
  strategy: MemorizeMaskStrategy;
  shuffleNonce?: number;
  previousHidden?: ReadonlySet<number>;
  customKeywords?: readonly string[];
  struggledWords?: Record<string, number>;
}

/**
 * Produces a deterministic pseudo-random [0, 1) value for a word position
 * seeded by a salt string so hide ordering stays pure and testable.
 */
function deterministicUnitFloat(salt: string, wordIndex: number): number {
  const hashStr = computeMemorizeContentHash(`${salt}#${wordIndex}`);
  const numeric = parseInt(hashStr.slice(1), 36);
  // Keep strictly within (0.0001, 0.9999] for Efraimidis-Spirakis weighted sampling
  return ((numeric % 9_998) + 1) / 10_000;
}

/**
 * Computes the exact integer count of eligible words to hide for a given
 * percentage level, safely handling short phrases and single-word items.
 */
export function computeTargetHiddenCount(
  eligibleCount: number,
  level: ProgressiveHideLevel
): number {
  if (level <= 0 || eligibleCount <= 0) return 0;
  if (level >= 100 || eligibleCount === 1) return eligibleCount;
  const rounded = Math.round((eligibleCount * level) / 100);
  // For multi-word texts at intermediate levels (25/50/75), keep at least 1 hidden
  // and at least 1 visible so 75% never prematurely collapses into 100%.
  return Math.max(1, Math.min(eligibleCount - 1, rounded));
}

/**
 * Returns true only when alternative hidden-word patterns are meaningful
 * (intermediate difficulty with at least 2 eligible words).
 */
export function canReshuffleProgressivePattern(
  tokens: readonly MemorizeToken[],
  level: ProgressiveHideLevel
): boolean {
  if (level <= 0 || level >= 100) return false;
  let eligibleCount = 0;
  for (const tok of tokens) {
    if (tok.eligible && tok.wordIndex >= 0) eligibleCount += 1;
  }
  const target = computeTargetHiddenCount(eligibleCount, level);
  return eligibleCount >= 2 && target > 0 && target < eligibleCount;
}

function setsEqual(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

function symmetricDifferenceCount(
  a: ReadonlySet<number>,
  b: ReadonlySet<number>
): number {
  let diff = 0;
  for (const item of a) {
    if (!b.has(item)) diff += 1;
  }
  for (const item of b) {
    if (!a.has(item)) diff += 1;
  }
  return diff;
}

function buildCustomKeywordSet(
  customKeywords?: readonly string[]
): Set<string> {
  const set = new Set<string>();
  if (!customKeywords) return set;
  for (const raw of customKeywords) {
    const parts = raw.split(/\s+/);
    for (const part of parts) {
      const norm = normalizeWordForCompare(part);
      if (norm) set.add(norm);
    }
  }
  return set;
}

/**
 * Returns an ordered array of eligible `wordIndex` values ranked from FIRST-to-hide
 * to LAST-to-hide.
 *
 * Because every difficulty level (`25%`, `50%`, `75%`, `100%`) takes a prefix of this
 * single deterministic ordering:
 * - Increasing difficulty (`25% -> 50% -> 75% -> 100%`) STRICTLY preserves every
 *   previously hidden word position and only hides additional words.
 * - Decreasing difficulty (`75% -> 50% -> 25%`) reveals the most recently hidden words first.
 * - With `keywordPriority: true`, domain keywords, scientific terms, numbers, and
 *   protected terms are hidden earlier than filler stopwords.
 */
export function buildProgressiveHideOrder(
  tokens: readonly MemorizeToken[],
  seed: string,
  keywordPriority: boolean
): number[] {
  const eligibleWords = tokens.filter((t) => t.eligible && t.wordIndex >= 0);

  const scored = eligibleWords.map((tok) => {
    const jitter = deterministicUnitFloat(seed, tok.wordIndex);
    const priorityScore = keywordPriority
      ? tok.importance * 10 + jitter
      : (tok.isKeyword ? 1.5 : 0) + jitter * 10;
    return { wordIndex: tok.wordIndex, priorityScore };
  });

  scored.sort(
    (a, b) => b.priorityScore - a.priorityScore || a.wordIndex - b.wordIndex
  );
  return scored.map((entry) => entry.wordIndex);
}

/**
 * Legacy deterministic helper kept for backward compatibility.
 * Computes stable prefix-based hidden word indices (Smart Shuffle OFF).
 */
export function computeHiddenWordIndices(
  tokens: readonly MemorizeToken[],
  level: ProgressiveHideLevel,
  seed: string,
  keywordPriority: boolean
): Set<number> {
  if (level <= 0) return new Set<number>();

  const order = buildProgressiveHideOrder(tokens, seed, keywordPriority);
  if (order.length === 0) return new Set<number>();
  if (level >= 100) return new Set<number>(order);

  const count = computeTargetHiddenCount(order.length, level);
  return new Set<number>(order.slice(0, Math.min(order.length, count)));
}

function buildStableOrderForStrategy(
  eligibleWords: readonly MemorizeToken[],
  salt: string,
  strategy: MemorizeMaskStrategy,
  customKeywordSet: ReadonlySet<string>,
  struggledWords?: Record<string, number>
): number[] {
  const hasStruggleHistory =
    strategy === "adaptive" &&
    Boolean(
      struggledWords &&
        eligibleWords.some((tok) => (struggledWords[tok.normalized] ?? 0) > 0)
    );

  const scored = eligibleWords.map((tok) => {
    const jitter = deterministicUnitFloat(salt, tok.wordIndex);
    let score = jitter * 10;

    if (strategy === "keywords") {
      const customBoost = customKeywordSet.has(tok.normalized) ? 25 : 0;
      score = tok.importance * 10 + customBoost + jitter;
    } else if (strategy === "adaptive" && hasStruggleHistory) {
      const struggle = Math.min(5, struggledWords?.[tok.normalized] ?? 0);
      // Prioritize struggled terms while preserving balanced coverage via jitter
      score = struggle * 4.5 + (tok.protectedTerm ? 1.5 : 0) + jitter * 7;
    }
    // `random` or `adaptive` without reliable history -> pure deterministic random order

    return { wordIndex: tok.wordIndex, score };
  });

  scored.sort((a, b) => b.score - a.score || a.wordIndex - b.wordIndex);
  return scored.map((entry) => entry.wordIndex);
}

function sampleSmartShuffleCandidate(
  eligibleWords: readonly MemorizeToken[],
  targetCount: number,
  salt: string,
  strategy: MemorizeMaskStrategy,
  customKeywordSet: ReadonlySet<string>,
  struggledWords: Record<string, number> | undefined,
  previousHidden: ReadonlySet<number> | undefined
): Set<number> {
  const hasStruggleHistory =
    strategy === "adaptive" &&
    Boolean(
      struggledWords &&
        eligibleWords.some((tok) => (struggledWords[tok.normalized] ?? 0) > 0)
    );

  const canRotateAwayFromPrev =
    Boolean(previousHidden && previousHidden.size > 0) &&
    eligibleWords.length - (previousHidden?.size ?? 0) >= 1;

  // Weighted sampling without replacement (Efraimidis-Spirakis: u^(1/w))
  const keyed = eligibleWords.map((tok) => {
    const u = deterministicUnitFloat(salt, tok.wordIndex);
    let weight = 1.0;

    if (strategy === "keywords") {
      if (customKeywordSet.has(tok.normalized)) {
        weight = 3.4;
      } else if (tok.protectedTerm) {
        weight = 3.0;
      } else if (tok.isKeyword) {
        weight = 2.1 + Math.min(0.9, tok.importance * 0.08);
      } else {
        weight = 0.65;
      }
    } else if (strategy === "adaptive" && hasStruggleHistory) {
      const struggle = Math.min(6, struggledWords?.[tok.normalized] ?? 0);
      weight =
        struggle > 0
          ? 1.5 + Math.min(3.0, struggle * 0.8)
          : tok.protectedTerm
            ? 1.15
            : 0.95;
    }

    // Encourage meaningful variation instead of locking onto identical words across shuffles
    if (canRotateAwayFromPrev && previousHidden?.has(tok.wordIndex)) {
      weight *= strategy === "adaptive" ? 0.58 : 0.62;
    }

    const sortKey = Math.pow(u, 1 / Math.max(0.15, weight));
    return { wordIndex: tok.wordIndex, sortKey };
  });

  keyed.sort((a, b) => b.sortKey - a.sortKey || a.wordIndex - b.wordIndex);
  return new Set<number>(
    keyed.slice(0, targetCount).map((entry) => entry.wordIndex)
  );
}

function guaranteeDistinctPattern(
  candidate: Set<number>,
  eligibleWords: readonly MemorizeToken[],
  previousHidden: ReadonlySet<number>,
  salt: string
): Set<number> {
  if (!setsEqual(candidate, previousHidden)) return candidate;
  const hiddenList = Array.from(candidate);
  const visibleList = eligibleWords
    .map((t) => t.wordIndex)
    .filter((idx) => !candidate.has(idx));

  if (hiddenList.length === 0 || visibleList.length === 0) return candidate;

  const swapOutIdx = Math.floor(
    deterministicUnitFloat(`${salt}:out`, hiddenList.length) * hiddenList.length
  );
  const swapInIdx = Math.floor(
    deterministicUnitFloat(`${salt}:in`, visibleList.length) *
      visibleList.length
  );

  const next = new Set<number>(candidate);
  const toRemove = hiddenList[swapOutIdx] ?? hiddenList[0]!;
  const toAdd = visibleList[swapInIdx] ?? visibleList[0]!;
  next.delete(toRemove);
  next.add(toAdd);
  return next;
}

/**
 * Intelligent hidden-word pattern generator supporting:
 * - Smart Shuffle ON: fresh, varied hidden-word pattern on every difficulty change
 *   or manual reshuffle while maintaining exact rounded count and never repeating
 *   identical patterns when alternatives exist.
 * - Smart Shuffle OFF: stable progressive subset ordering (25% ⊂ 50% ⊂ 75% ⊂ 100%)
 *   that preserves previously hidden words as difficulty rises and restores them cleanly
 *   as difficulty decreases (while still honoring explicit manual reshuffles via `shuffleNonce`).
 * - Masking strategies: `random`, `keywords`, and `adaptive` (prioritizes struggled words
 *   with balanced rotation and clean random fallback when history is unavailable).
 * - Never alters or reorders the original source text.
 */
export function selectProgressiveHiddenIndices(
  params: ProgressiveMaskSelectionParams
): Set<number> {
  const {
    tokens,
    level,
    seed,
    smartShuffle,
    strategy,
    shuffleNonce = 0,
    previousHidden,
    customKeywords,
    struggledWords,
  } = params;

  if (level <= 0) return new Set<number>();

  const eligibleWords = tokens.filter((t) => t.eligible && t.wordIndex >= 0);
  if (eligibleWords.length === 0) return new Set<number>();

  const targetCount = computeTargetHiddenCount(eligibleWords.length, level);
  if (targetCount >= eligibleWords.length) {
    return new Set<number>(eligibleWords.map((t) => t.wordIndex));
  }

  const customKeywordSet = buildCustomKeywordSet(customKeywords);

  // SMART SHUFFLE OFF: stable progressive prefix (only varies across explicit manual reshuffle nonces)
  if (!smartShuffle) {
    const baseSalt = `${seed}:stable:${strategy}:n${shuffleNonce}`;
    let order = buildStableOrderForStrategy(
      eligibleWords,
      baseSalt,
      strategy,
      customKeywordSet,
      struggledWords
    );
    let selected = new Set<number>(order.slice(0, targetCount));

    // If the user explicitly clicked manual reshuffle with Smart Shuffle OFF, guarantee a fresh pattern
    if (
      shuffleNonce > 0 &&
      previousHidden &&
      previousHidden.size === targetCount &&
      setsEqual(selected, previousHidden)
    ) {
      for (let attempt = 1; attempt <= 6; attempt += 1) {
        order = buildStableOrderForStrategy(
          eligibleWords,
          `${baseSalt}:a${attempt}`,
          strategy,
          customKeywordSet,
          struggledWords
        );
        const retrySet = new Set<number>(order.slice(0, targetCount));
        if (!setsEqual(retrySet, previousHidden)) {
          selected = retrySet;
          break;
        }
      }
      selected = guaranteeDistinctPattern(
        selected,
        eligibleWords,
        previousHidden,
        baseSalt
      );
    }

    return selected;
  }

  // SMART SHUFFLE ON: varied pattern on every difficulty change or manual reshuffle
  const baseSalt = `${seed}:smart:lvl${level}:n${shuffleNonce}:${strategy}`;
  let bestCandidate: Set<number> | null = null;
  let bestScore = -1;

  const attempts = previousHidden && previousHidden.size > 0 ? 6 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const candidate = sampleSmartShuffleCandidate(
      eligibleWords,
      targetCount,
      `${baseSalt}:a${attempt}`,
      strategy,
      customKeywordSet,
      struggledWords,
      previousHidden
    );

    if (!previousHidden || previousHidden.size === 0) {
      bestCandidate = candidate;
      break;
    }

    const isExactRepeat = setsEqual(candidate, previousHidden);
    const diff = symmetricDifferenceCount(candidate, previousHidden);
    const candidateScore = isExactRepeat ? -100 : diff;

    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestCandidate = candidate;
    }
  }

  const chosen =
    bestCandidate ??
    new Set<number>(eligibleWords.slice(0, targetCount).map((t) => t.wordIndex));

  if (previousHidden && previousHidden.size > 0) {
    return guaranteeDistinctPattern(
      chosen,
      eligibleWords,
      previousHidden,
      baseSalt
    );
  }

  return chosen;
}

export function getNextProgressiveLevel(
  current: ProgressiveHideLevel
): ProgressiveHideLevel | null {
  const idx = PROGRESSIVE_LEVELS.indexOf(current);
  if (idx < 0 || idx >= PROGRESSIVE_LEVELS.length - 1) return null;
  return PROGRESSIVE_LEVELS[idx + 1] ?? null;
}

export function getPreviousProgressiveLevel(
  current: ProgressiveHideLevel
): ProgressiveHideLevel | null {
  const idx = PROGRESSIVE_LEVELS.indexOf(current);
  if (idx <= 0) return null;
  return PROGRESSIVE_LEVELS[idx - 1] ?? null;
}
