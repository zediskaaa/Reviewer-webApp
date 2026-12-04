import {
  isProtectedToken,
  normalizeWordForCompare,
  tokenizeMemorizeText,
} from "@/lib/memorize/tokenizer";

export interface SequenceSlotEvaluation {
  position: number;
  actualIndex: number;
  text: string;
  correct: boolean;
  expectedText: string;
  issue?: "missing" | "duplicate" | "invalid" | "wrong_position";
}

export interface SequenceEvaluationResult {
  orderRequired: boolean;
  accuracy: number;
  correctCount: number;
  totalCount: number;
  duplicateCount: number;
  missingCount: number;
  invalidCount: number;
  slots: SequenceSlotEvaluation[];
  passed: boolean;
}

export interface EnumerationEntryEvaluation {
  raw: string;
  status: "matched" | "duplicate" | "unmatched";
  matchedCanonical?: string;
}

export interface UnorderedEnumerationEvaluationResult {
  accuracy: number;
  matchedCount: number;
  totalCount: number;
  missingItems: string[];
  matchedItems: string[];
  entries: EnumerationEntryEvaluation[];
  duplicateCount: number;
  unmatchedCount: number;
  passed: boolean;
}

/**
 * Immutably moves an item from `fromIndex` to `toIndex` inside an array.
 * Safe against out-of-bounds indices and rapid consecutive invocations.
 */
export function reorderSequenceIndices<T>(
  list: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  const len = list.length;
  if (len <= 1) return [...list];
  if (fromIndex < 0 || fromIndex >= len) return [...list];
  const clampedTo = Math.max(0, Math.min(len - 1, toIndex));
  if (fromIndex === clampedTo) return [...list];

  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return [...list];
  next.splice(clampedTo, 0, moved);
  return next;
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
 * Strictly handles:
 * - Missing slots (`-1` or undefined)
 * - Out-of-range / invalid indices
 * - Duplicate index entries (never double-counted as correct)
 * - Order-required position accuracy vs unordered index completeness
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
      duplicateCount: 0,
      missingCount: 0,
      invalidCount: 0,
      slots: [],
      passed: true,
    };
  }

  const seenValid = new Set<number>();
  let duplicateCount = 0;
  let missingCount = 0;
  let invalidCount = 0;

  const slots: SequenceSlotEvaluation[] = canonicalItems.map((expectedText, pos) => {
    const rawActual = selectedOriginalIndices[pos];
    const actualIndex = typeof rawActual === "number" ? rawActual : -1;

    if (actualIndex === -1) {
      missingCount += 1;
      return {
        position: pos,
        actualIndex: -1,
        text: "",
        correct: false,
        expectedText,
        issue: "missing",
      };
    }

    if (
      !Number.isInteger(actualIndex) ||
      actualIndex < 0 ||
      actualIndex >= totalCount
    ) {
      invalidCount += 1;
      return {
        position: pos,
        actualIndex,
        text: "",
        correct: false,
        expectedText,
        issue: "invalid",
      };
    }

    const text = canonicalItems[actualIndex]!;
    if (seenValid.has(actualIndex)) {
      duplicateCount += 1;
      return {
        position: pos,
        actualIndex,
        text,
        correct: false,
        expectedText,
        issue: "duplicate",
      };
    }

    seenValid.add(actualIndex);

    if (orderRequired) {
      const exactMatch = actualIndex === pos;
      return {
        position: pos,
        actualIndex,
        text,
        correct: exactMatch,
        expectedText,
        issue: exactMatch ? undefined : "wrong_position",
      };
    }

    return {
      position: pos,
      actualIndex,
      text,
      correct: true,
      expectedText,
    };
  });

  const correctCount = slots.filter((s) => s.correct).length;
  const accuracy = Math.round((correctCount / totalCount) * 100);
  const passed =
    correctCount === totalCount &&
    duplicateCount === 0 &&
    missingCount === 0 &&
    invalidCount === 0;

  return {
    orderRequired,
    accuracy,
    correctCount,
    totalCount,
    duplicateCount,
    missingCount,
    invalidCount,
    slots,
    passed,
  };
}

function normalizeEnumerationPhrase(raw: string): string {
  return tokenizeMemorizeText(raw)
    .filter((t) => t.eligible && t.kind === "word")
    .map((t) => normalizeWordForCompare(t.raw))
    .filter(Boolean)
    .join(" ");
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let diffs = 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      diffs += 1;
      if (diffs > 1) return false;
      if (a.length > b.length) {
        i += 1;
      } else if (b.length > a.length) {
        j += 1;
      } else {
        // Check adjacent transposition
        if (i + 1 < a.length && a[i] === b[j + 1] && a[i + 1] === b[j]) {
          i += 2;
          j += 2;
        } else {
          i += 1;
          j += 1;
        }
      }
    }
  }
  if (i < a.length || j < b.length) diffs += 1;
  return diffs <= 1;
}

function matchesCanonicalEnumerationItem(
  canonical: string,
  userRaw: string,
  allowMinorSpelling: boolean
): boolean {
  const canonNorm = normalizeEnumerationPhrase(canonical);
  const userNorm = normalizeEnumerationPhrase(userRaw);
  if (!canonNorm || !userNorm) return false;
  if (canonNorm === userNorm) return true;

  // Support matching the primary term before ":" or "—" when table/definition rows are practiced
  const headTerm = canonical.split(/\s*(?::|—)\s*/)[0]?.trim() ?? "";
  if (headTerm && headTerm !== canonical) {
    const headNorm = normalizeEnumerationPhrase(headTerm);
    if (headNorm && headNorm === userNorm) return true;
  }

  if (!allowMinorSpelling) return false;

  const canonWords = tokenizeMemorizeText(canonical).filter(
    (t) => t.eligible && t.kind === "word"
  );
  const userWords = tokenizeMemorizeText(userRaw).filter(
    (t) => t.eligible && t.kind === "word"
  );
  if (canonWords.length !== userWords.length || canonWords.length === 0) {
    return false;
  }

  for (let i = 0; i < canonWords.length; i += 1) {
    const cw = canonWords[i]!;
    const uw = userWords[i]!;
    if (cw.normalized === uw.normalized) continue;
    // Never fuzzy-forgive protected terms (numbers, CIDR, formulas, acronyms, negations)
    if (
      cw.protectedTerm ||
      uw.protectedTerm ||
      isProtectedToken(cw.raw) ||
      isProtectedToken(uw.raw)
    ) {
      return false;
    }
    if (cw.normalized.length < 5 || uw.normalized.length < 5) return false;
    if (!editDistanceAtMostOne(cw.normalized, uw.normalized)) return false;
  }
  return true;
}

/**
 * Evaluates genuine active recall for **Any order** (unordered enumeration) mode.
 * Unlike passive pre-populated lists, users must actively recall and enter items
 * from memory — duplicates are flagged without inflating accuracy, and missing
 * or invalid entries are clearly separated.
 */
export function evaluateUnorderedEnumerationRecall(
  canonicalItems: readonly string[],
  userEntries: readonly string[],
  options: { allowMinorSpelling?: boolean } = {}
): UnorderedEnumerationEvaluationResult {
  const totalCount = canonicalItems.length;
  if (totalCount === 0) {
    return {
      accuracy: 100,
      matchedCount: 0,
      totalCount: 0,
      missingItems: [],
      matchedItems: [],
      entries: [],
      duplicateCount: 0,
      unmatchedCount: 0,
      passed: true,
    };
  }

  const allowMinorSpelling = Boolean(options.allowMinorSpelling);
  const matchedCanonicalIndices = new Set<number>();
  const entries: EnumerationEntryEvaluation[] = [];
  let duplicateCount = 0;
  let unmatchedCount = 0;

  for (const rawEntry of userEntries) {
    const trimmed = rawEntry.trim();
    if (!trimmed) continue;

    // First try matching an un-matched canonical item
    let foundIdx = -1;
    for (let i = 0; i < totalCount; i += 1) {
      if (matchedCanonicalIndices.has(i)) continue;
      if (
        matchesCanonicalEnumerationItem(
          canonicalItems[i]!,
          trimmed,
          allowMinorSpelling
        )
      ) {
        foundIdx = i;
        break;
      }
    }

    if (foundIdx >= 0) {
      matchedCanonicalIndices.add(foundIdx);
      entries.push({
        raw: trimmed,
        status: "matched",
        matchedCanonical: canonicalItems[foundIdx],
      });
      continue;
    }

    // Check whether it duplicates an already-matched canonical item
    let dupIdx = -1;
    for (const idx of matchedCanonicalIndices) {
      if (
        matchesCanonicalEnumerationItem(
          canonicalItems[idx]!,
          trimmed,
          allowMinorSpelling
        )
      ) {
        dupIdx = idx;
        break;
      }
    }

    if (dupIdx >= 0) {
      duplicateCount += 1;
      entries.push({
        raw: trimmed,
        status: "duplicate",
        matchedCanonical: canonicalItems[dupIdx],
      });
    } else {
      unmatchedCount += 1;
      entries.push({
        raw: trimmed,
        status: "unmatched",
      });
    }
  }

  const matchedItems: string[] = [];
  const missingItems: string[] = [];
  canonicalItems.forEach((item, idx) => {
    if (matchedCanonicalIndices.has(idx)) {
      matchedItems.push(item);
    } else {
      missingItems.push(item);
    }
  });

  const matchedCount = matchedItems.length;
  // Mild penalty for extra wrong/fabricated guesses so random guessing can't game 100%
  const denom = totalCount + Math.floor(unmatchedCount * 0.5);
  const accuracy = Math.max(
    0,
    Math.min(100, Math.round((matchedCount / Math.max(1, denom)) * 100))
  );
  const passed = matchedCount === totalCount && unmatchedCount === 0;

  return {
    accuracy,
    matchedCount,
    totalCount,
    missingItems,
    matchedItems,
    entries,
    duplicateCount,
    unmatchedCount,
    passed,
  };
}

export interface AssistedBankOption {
  id: string;
  text: string;
  isCanonical: boolean;
}

export interface AssistedEnumerationBank {
  options: AssistedBankOption[];
  canonicalCount: number;
  distractorCount: number;
}

export interface AssistedEnumerationEvaluationResult {
  accuracy: number;
  matchedCount: number;
  totalCount: number;
  matchedItems: string[];
  missingItems: string[];
  falsePositives: string[];
  passed: boolean;
}

function createDeterministicRng(seedStr: string): () => number {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0 || 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Builds an optional **Assisted Answer Bank** for Any-order enumeration recall,
 * combining all valid canonical items with plausible non-matching distractors
 * drawn from sibling study items/topics.
 *
 * Clearly separated from independent recall: starts with 0 selected items and
 * mixes valid items with distractors so users cannot pass passively.
 */
export function buildAssistedEnumerationBank(
  canonicalItems: readonly string[],
  distractorCandidates: readonly string[],
  seed: string
): AssistedEnumerationBank {
  const canonicalNorms = new Set(
    canonicalItems.map((item) => normalizeEnumerationPhrase(item)).filter(Boolean)
  );
  const seenDistractorNorms = new Set<string>();
  const cleanDistractors: string[] = [];

  for (const raw of distractorCandidates) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 90) continue;
    const norm = normalizeEnumerationPhrase(trimmed);
    if (!norm || canonicalNorms.has(norm) || seenDistractorNorms.has(norm)) {
      continue;
    }
    // Avoid distractors that match a canonical head term
    const collides = canonicalItems.some((canon) =>
      matchesCanonicalEnumerationItem(canon, trimmed, false)
    );
    if (collides) continue;
    seenDistractorNorms.add(norm);
    cleanDistractors.push(trimmed);
  }

  const rng = createDeterministicRng(`bank:${seed}`);

  // Shuffle distractors and pick 2..4 proportional to canonical count
  const shuffledDistractors = [...cleanDistractors];
  for (let i = shuffledDistractors.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffledDistractors[i]!;
    shuffledDistractors[i] = shuffledDistractors[j]!;
    shuffledDistractors[j] = tmp;
  }

  const desiredDistractors = Math.min(
    4,
    Math.max(2, Math.ceil(canonicalItems.length * 0.6))
  );
  const pickedDistractors = shuffledDistractors.slice(0, desiredDistractors);

  const combined: AssistedBankOption[] = [
    ...canonicalItems.map((text, idx) => ({
      id: `canon_${idx}`,
      text,
      isCanonical: true,
    })),
    ...pickedDistractors.map((text, idx) => ({
      id: `dist_${idx}`,
      text,
      isCanonical: false,
    })),
  ];

  for (let i = combined.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = combined[i]!;
    combined[i] = combined[j]!;
    combined[j] = tmp;
  }

  return {
    options: combined,
    canonicalCount: canonicalItems.length,
    distractorCount: pickedDistractors.length,
  };
}

/**
 * Evaluates selections made from the Assisted Answer Bank.
 * Selecting distractors (false positives) reduces accuracy and prevents passing.
 */
export function evaluateAssistedEnumerationBank(
  canonicalItems: readonly string[],
  selectedTexts: readonly string[]
): AssistedEnumerationEvaluationResult {
  const totalCount = canonicalItems.length;
  if (totalCount === 0) {
    return {
      accuracy: 100,
      matchedCount: 0,
      totalCount: 0,
      matchedItems: [],
      missingItems: [],
      falsePositives: [],
      passed: true,
    };
  }

  const matchedIdx = new Set<number>();
  const falsePositives: string[] = [];
  const seenSelected = new Set<string>();

  for (const raw of selectedTexts) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const norm = normalizeEnumerationPhrase(trimmed);
    if (!norm || seenSelected.has(norm)) continue;
    seenSelected.add(norm);

    const found = canonicalItems.findIndex(
      (canon, idx) =>
        !matchedIdx.has(idx) && matchesCanonicalEnumerationItem(canon, trimmed, false)
    );
    if (found >= 0) {
      matchedIdx.add(found);
    } else {
      falsePositives.push(trimmed);
    }
  }

  const matchedItems: string[] = [];
  const missingItems: string[] = [];
  canonicalItems.forEach((canon, idx) => {
    if (matchedIdx.has(idx)) matchedItems.push(canon);
    else missingItems.push(canon);
  });

  const matchedCount = matchedItems.length;
  const denom = totalCount + falsePositives.length;
  const accuracy = Math.max(
    0,
    Math.min(100, Math.round((matchedCount / Math.max(1, denom)) * 100))
  );
  const passed = matchedCount === totalCount && falsePositives.length === 0;

  return {
    accuracy,
    matchedCount,
    totalCount,
    matchedItems,
    missingItems,
    falsePositives,
    passed,
  };
}
