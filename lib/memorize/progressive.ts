import type { ProgressiveHideLevel } from "@/types/memorize";
import {
  computeMemorizeContentHash,
  type MemorizeToken,
} from "@/lib/memorize/tokenizer";

export const PROGRESSIVE_LEVELS: readonly ProgressiveHideLevel[] = [
  0, 25, 50, 75, 100,
] as const;

/**
 * Produces a deterministic pseudo-random [0, 1) tiebreaker for a word position
 * seeded by content hash so hide order stays 100% stable across levels and re-renders.
 */
function deterministicWordJitter(seed: string, wordIndex: number): number {
  const hashStr = computeMemorizeContentHash(`${seed}#${wordIndex}`);
  const numeric = parseInt(hashStr.slice(1), 36);
  return (numeric % 10_000) / 10_000;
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
    const jitter = deterministicWordJitter(seed, tok.wordIndex);
    // Higher priority = hidden earlier
    const priorityScore = keywordPriority
      ? tok.importance * 10 + jitter
      : (tok.isKeyword ? 1.5 : 0) + jitter * 10;
    return { wordIndex: tok.wordIndex, priorityScore };
  });

  scored.sort((a, b) => b.priorityScore - a.priorityScore || a.wordIndex - b.wordIndex);
  return scored.map((entry) => entry.wordIndex);
}

/**
 * Computes the exact set of hidden `wordIndex` values for a given percentage level.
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

  const count = Math.max(1, Math.round((order.length * level) / 100));
  return new Set<number>(order.slice(0, Math.min(order.length, count)));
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
