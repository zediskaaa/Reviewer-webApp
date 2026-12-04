export interface SequenceSlotEvaluation {
  position: number;
  actualIndex: number;
  text: string;
  correct: boolean;
  expectedText: string;
}

export interface SequenceEvaluationResult {
  orderRequired: boolean;
  accuracy: number;
  correctCount: number;
  totalCount: number;
  slots: SequenceSlotEvaluation[];
  passed: boolean;
}

/**
 * Returns randomized indices [0..count-1] guaranteed not to equal the exact
 * original order when count >= 2, using Fisher-Yates shuffle.
 */
export function buildShuffledSequenceOrder(
  count: number,
  randomFn: () => number = Math.random
): number[] {
  const indices = Array.from({ length: count }, (_, idx) => idx);
  if (count <= 1) return indices;

  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = indices[i]!;
    indices[i] = indices[j]!;
    indices[j] = tmp;
  }

  // Ensure initial state is never already in exact 0,1,2... order
  const unchanged = indices.every((val, idx) => val === idx);
  if (unchanged) {
    const tmp = indices[0]!;
    indices[0] = indices[1]!;
    indices[1] = tmp;
  }

  return indices;
}

/**
 * Evaluates a user's arranged sequence (`selectedOriginalIndices`) against
 * the canonical `canonicalItems`.
 *
 * - When `orderRequired === true`: validates exact position match (0..N-1).
 * - When `orderRequired === false` (unordered enumeration): validates complete
 *   membership without penalizing order.
 */
export function evaluateSequenceOrder(
  canonicalItems: readonly string[],
  selectedOriginalIndices: readonly number[],
  orderRequired = true
): SequenceEvaluationResult {
  const totalCount = canonicalItems.length;
  if (totalCount === 0) {
    return {
      orderRequired,
      accuracy: 100,
      correctCount: 0,
      totalCount: 0,
      slots: [],
      passed: true,
    };
  }

  const seenValid = new Set<number>();
  const slots: SequenceSlotEvaluation[] = canonicalItems.map((expectedText, pos) => {
    const actualIndex = selectedOriginalIndices[pos] ?? -1;
    const text =
      actualIndex >= 0 && actualIndex < totalCount
        ? canonicalItems[actualIndex]!
        : "";

    let correct = false;
    if (orderRequired) {
      correct = actualIndex === pos;
    } else if (actualIndex >= 0 && actualIndex < totalCount && !seenValid.has(actualIndex)) {
      seenValid.add(actualIndex);
      correct = true;
    }

    return {
      position: pos,
      actualIndex,
      text,
      correct,
      expectedText,
    };
  });

  const correctCount = slots.filter((s) => s.correct).length;
  const accuracy = Math.round((correctCount / totalCount) * 100);

  return {
    orderRequired,
    accuracy,
    correctCount,
    totalCount,
    slots,
    passed: correctCount === totalCount,
  };
}
