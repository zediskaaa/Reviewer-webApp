import type { MemorizeTypeCheckOptions } from "@/types/memorize";
import {
  extractKeywordsFromText,
  normalizeWordForCompare,
  tokenizeMemorizeText,
  type MemorizeToken,
} from "@/lib/memorize/tokenizer";

export type DiffSegmentStatus =
  | "correct"
  | "minor_typo"
  | "missing"
  | "incorrect"
  | "extra"
  | "out_of_order";

export interface WordDiffSegment {
  status: DiffSegmentStatus;
  expected?: string;
  actual?: string;
}

export interface KeywordCheckDetail {
  keyword: string;
  matched: boolean;
}

export interface TypeMemoryEvaluationResult {
  method: "exact" | "keywords";
  /** 0..100 integer percentage */
  accuracy: number;
  correctCount: number;
  totalExpected: number;
  missingCount: number;
  incorrectCount: number;
  extraCount: number;
  outOfOrderCount: number;
  segments: WordDiffSegment[];
  /** Populated in Keywords-only mode */
  keywordDetails?: KeywordCheckDetail[];
  /** Explicit honesty note when using keyword-only checking */
  disclaimer?: string;
  /** Present when an accepted answer variant matched better than the primary wording */
  matchedVariant?: string;
  passed: boolean;
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 2) return Math.abs(m - n);

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i += 1) dp[i]![0] = i;
  for (let j = 0; j <= n; j += 1) dp[0]![j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2]![j - 2]! + cost);
      }
      dp[i]![j] = val;
    }
  }
  return dp[m]![n]!;
}

const SUBSCRIPT_SUPERSCRIPT_MAP: Record<string, string> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁺": "+",
  "⁻": "-",
};

const MATH_OPERATOR_RAW_RE = /^(?:<=|>=|!=|[<>=±])$/;

/**
 * Normalizes equivalent scientific, temperature, inequality, and formula formatting
 * strictly for comparison while preserving unit distinctions (°C vs °F, mg vs g),
 * numerical values, mathematical signs/inequalities (< vs >, <= vs >=), and terminology.
 */
export function normalizeEquivalentScientificFormatting(text: string): string {
  let out = text
    .replace(/[’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[−]/g, "-")
    .replace(/≤/g, " <= ")
    .replace(/≥/g, " >= ")
    .replace(/≠/g, " != ")
    .replace(/<=/g, " <= ")
    .replace(/>=/g, " >= ")
    .replace(/!=/g, " != ");

  // Convert Unicode subscript/superscript digits & ion signs (H₂O -> H2O, Na⁺ -> Na+)
  out = out.replace(/[₀-₉⁰-⁹⁺⁻]/g, (ch) => SUBSCRIPT_SUPERSCRIPT_MAP[ch] ?? ch);

  // Normalize temperature unit formatting while strictly distinguishing °C vs °F vs K
  out = out
    .replace(/(\d+(?:\.\d+)?)\s*(?:°\s*c\b|degrees?\s+celsius\b|degrees?\s+c\b|deg\.?\s*c\b)/gi, "$1°C")
    .replace(/(\d+(?:\.\d+)?)\s*(?:°\s*f\b|degrees?\s+fahrenheit\b|degrees?\s+f\b|deg\.?\s*f\b)/gi, "$1°F")
    .replace(/(\d+(?:\.\d+)?)\s*°\s*(?![CFcf])/g, "$1°");

  // Pad standalone comparison/equation operators so `<` / `>` / `=` become distinct comparable tokens
  out = out.replace(/(?<![<>!=])([<>=±])(?!=)/g, " $1 ");

  return out.replace(/[ \t]{2,}/g, " ").trim();
}

function prepareComparableToken(
  token: MemorizeToken,
  opts: MemorizeTypeCheckOptions
): string {
  if (MATH_OPERATOR_RAW_RE.test(token.raw)) {
    return token.raw;
  }
  const base = opts.ignorePunctuation
    ? token.raw
        .normalize("NFKC")
        .replace(/[’`]/g, "'")
        .replace(/^[^\p{L}\p{N}/+-]+|[^\p{L}\p{N}%°+-]+$/gu, "")
    : token.raw.normalize("NFKC").replace(/[’`]/g, "'");
  return opts.ignoreCase ? base.toLowerCase() : base;
}

function compareTokens(
  expected: MemorizeToken,
  actual: MemorizeToken,
  opts: MemorizeTypeCheckOptions
): "exact" | "minor_typo" | "mismatch" {
  const expStr = prepareComparableToken(expected, opts);
  const actStr = prepareComparableToken(actual, opts);

  if (!expStr && !actStr) return "exact";
  if (expStr === actStr) return "exact";

  // STRICT RULE: Never fuzzy-forgive numbers, formulas, operators, acronyms, scientific notation, or negations
  if (
    expected.protectedTerm ||
    actual.protectedTerm ||
    MATH_OPERATOR_RAW_RE.test(expected.raw) ||
    MATH_OPERATOR_RAW_RE.test(actual.raw)
  ) {
    // Allow case-insensitive match ONLY if ignoreCase is on and it's NOT mixed-case scientific notation
    if (opts.ignoreCase && expStr.toLowerCase() === actStr.toLowerCase()) {
      return "exact";
    }
    return "mismatch";
  }

  if (opts.allowMinorSpelling) {
    const expLower = expected.normalized;
    const actLower = actual.normalized;
    if (expLower.length >= 5 && actLower.length >= 5) {
      const dist = damerauLevenshtein(expLower, actLower);
      if (dist <= 1) {
        return "minor_typo";
      }
    }
  }

  return "mismatch";
}

function mergeMathOperatorTokens(tokens: readonly MemorizeToken[]): MemorizeToken[] {
  const merged: MemorizeToken[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const cur = tokens[i]!;
    const next = tokens[i + 1];
    if (
      cur.kind === "punctuation" &&
      next &&
      next.kind === "punctuation" &&
      next.raw === "=" &&
      (cur.raw === "<" || cur.raw === ">" || cur.raw === "!")
    ) {
      const combined = `${cur.raw}=`;
      merged.push({
        ...cur,
        kind: "word",
        raw: combined,
        normalized: combined,
        eligible: true,
        protectedTerm: true,
        isKeyword: true,
        importance: 10,
      });
      i += 1;
      continue;
    }
    if (cur.kind === "punctuation" && MATH_OPERATOR_RAW_RE.test(cur.raw)) {
      merged.push({
        ...cur,
        kind: "word",
        normalized: cur.raw,
        eligible: true,
        protectedTerm: true,
        isKeyword: true,
        importance: 10,
      });
      continue;
    }
    merged.push(cur);
  }
  return merged;
}

function extractComparableWords(
  text: string,
  ignorePunctuation: boolean
): MemorizeToken[] {
  const normalizedInput = normalizeEquivalentScientificFormatting(text);
  const all = mergeMathOperatorTokens(tokenizeMemorizeText(normalizedInput));
  if (ignorePunctuation) {
    return all.filter((t) => t.eligible && t.kind === "word");
  }
  return all.filter((t) => t.kind === "word" || t.kind === "punctuation");
}

/**
 * Evaluates written recall in Exact Wording mode using optimal sequence alignment
 * (Needleman-Wunsch dynamic programming), so omitting or inserting a word never
 * shifts and falsely invalidates every subsequent word.
 */
export function evaluateExactWording(
  originalText: string,
  userInput: string,
  opts: MemorizeTypeCheckOptions
): TypeMemoryEvaluationResult {
  const expectedWords = extractComparableWords(originalText, opts.ignorePunctuation);
  const actualWords = extractComparableWords(userInput, opts.ignorePunctuation);

  const m = expectedWords.length;
  const n = actualWords.length;

  if (m === 0) {
    return {
      method: "exact",
      accuracy: 100,
      correctCount: 0,
      totalExpected: 0,
      missingCount: 0,
      incorrectCount: 0,
      extraCount: 0,
      outOfOrderCount: 0,
      segments: [],
      passed: true,
    };
  }

  if (n === 0) {
    return {
      method: "exact",
      accuracy: 0,
      correctCount: 0,
      totalExpected: m,
      missingCount: m,
      incorrectCount: 0,
      extraCount: 0,
      outOfOrderCount: 0,
      segments: expectedWords.map((w) => ({ status: "missing", expected: w.raw })),
      passed: false,
    };
  }

  // Optimal alignment scores:
  // exact match: +3, minor typo: +2, substitution: -2, gap (missing/extra): -1
  const MATCH = 3;
  const TYPO = 2;
  const SUB = -2;
  const GAP = -1;

  const dp: Int32Array[] = Array.from(
    { length: m + 1 },
    () => new Int32Array(n + 1)
  );
  // Traceback codes: 1 = diag match/typo, 2 = diag sub, 3 = up (missing), 4 = left (extra)
  const trace: Uint8Array[] = Array.from(
    { length: m + 1 },
    () => new Uint8Array(n + 1)
  );

  for (let i = 1; i <= m; i += 1) {
    dp[i]![0] = i * GAP;
    trace[i]![0] = 3;
  }
  for (let j = 1; j <= n; j += 1) {
    dp[0]![j] = j * GAP;
    trace[0]![j] = 4;
  }

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cmp = compareTokens(expectedWords[i - 1]!, actualWords[j - 1]!, opts);
      const diagScore =
        dp[i - 1]![j - 1]! +
        (cmp === "exact" ? MATCH : cmp === "minor_typo" ? TYPO : SUB);
      const upScore = dp[i - 1]![j]! + GAP;
      const leftScore = dp[i]![j - 1]! + GAP;

      if (diagScore >= upScore && diagScore >= leftScore) {
        dp[i]![j] = diagScore;
        trace[i]![j] = cmp === "mismatch" ? 2 : 1;
      } else if (upScore >= leftScore) {
        dp[i]![j] = upScore;
        trace[i]![j] = 3;
      } else {
        dp[i]![j] = leftScore;
        trace[i]![j] = 4;
      }
    }
  }

  const rawSegments: WordDiffSegment[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    const dir = trace[i]![j]!;
    if (i > 0 && j > 0 && (dir === 1 || dir === 2)) {
      const exp = expectedWords[i - 1]!;
      const act = actualWords[j - 1]!;
      const cmp = compareTokens(exp, act, opts);
      rawSegments.push({
        status:
          cmp === "exact"
            ? "correct"
            : cmp === "minor_typo"
              ? "minor_typo"
              : "incorrect",
        expected: exp.raw,
        actual: act.raw,
      });
      i -= 1;
      j -= 1;
    } else if (i > 0 && (j === 0 || dir === 3)) {
      rawSegments.push({
        status: "missing",
        expected: expectedWords[i - 1]!.raw,
      });
      i -= 1;
    } else {
      rawSegments.push({
        status: "extra",
        actual: actualWords[j - 1]!.raw,
      });
      j -= 1;
    }
  }
  rawSegments.reverse();

  // Detect out-of-order words: when a "missing" word matches an "extra" word elsewhere
  const missingByNorm = new Map<string, number[]>();
  const extraByNorm = new Map<string, number[]>();
  rawSegments.forEach((seg, idx) => {
    if (seg.status === "missing" && seg.expected) {
      const key = normalizeWordForCompare(seg.expected);
      if (key) {
        const list = missingByNorm.get(key) ?? [];
        list.push(idx);
        missingByNorm.set(key, list);
      }
    } else if (seg.status === "extra" && seg.actual) {
      const key = normalizeWordForCompare(seg.actual);
      if (key) {
        const list = extraByNorm.get(key) ?? [];
        list.push(idx);
        extraByNorm.set(key, list);
      }
    }
  });

  const removedIndices = new Set<number>();
  for (const [key, missingList] of missingByNorm.entries()) {
    const extraList = extraByNorm.get(key);
    if (!extraList || extraList.length === 0) continue;
    const pairs = Math.min(missingList.length, extraList.length);
    for (let k = 0; k < pairs; k += 1) {
      const extraIdx = extraList[k]!;
      const missIdx = missingList[k]!;
      rawSegments[extraIdx] = {
        status: "out_of_order",
        expected: rawSegments[missIdx]?.expected,
        actual: rawSegments[extraIdx]?.actual,
      };
      removedIndices.add(missIdx);
    }
  }

  const segments = rawSegments.filter((_, idx) => !removedIndices.has(idx));

  let correctCount = 0;
  let missingCount = 0;
  let incorrectCount = 0;
  let extraCount = 0;
  let outOfOrderCount = 0;

  for (const seg of segments) {
    if (seg.status === "correct" || seg.status === "minor_typo") {
      correctCount += 1;
    } else if (seg.status === "missing") {
      missingCount += 1;
    } else if (seg.status === "incorrect") {
      incorrectCount += 1;
    } else if (seg.status === "extra") {
      extraCount += 1;
    } else if (seg.status === "out_of_order") {
      outOfOrderCount += 1;
    }
  }

  // Penalize large extra noise mildly while keeping primary accuracy grounded in expected words
  const effectiveDenominator = m + Math.floor(extraCount * 0.5);
  const accuracy = Math.max(
    0,
    Math.min(100, Math.round((correctCount / Math.max(1, effectiveDenominator)) * 100))
  );

  return {
    method: "exact",
    accuracy,
    correctCount,
    totalExpected: m,
    missingCount,
    incorrectCount,
    extraCount,
    outOfOrderCount,
    segments,
    passed: accuracy >= 85 && missingCount + incorrectCount <= Math.max(1, Math.floor(m * 0.15)),
  };
}

/**
 * Evaluates written recall in Keywords-only mode.
 * Clearly distinguishes keyword coverage from semantic or conceptual grading.
 */
export function evaluateKeywordsOnly(
  originalText: string,
  userInput: string,
  opts: MemorizeTypeCheckOptions
): TypeMemoryEvaluationResult {
  const requiredKeywords =
    opts.customKeywords && opts.customKeywords.length > 0
      ? opts.customKeywords.map((k) => k.trim()).filter(Boolean)
      : extractKeywordsFromText(originalText, 12);

  const userTokens = tokenizeMemorizeText(userInput).filter((t) => t.eligible);

  const keywordDetails: KeywordCheckDetail[] = requiredKeywords.map((kw) => {
    const kwTokens = tokenizeMemorizeText(kw).filter((t) => t.eligible);
    if (kwTokens.length === 0) return { keyword: kw, matched: false };

    if (kwTokens.length === 1) {
      const target = kwTokens[0]!;
      const matched = userTokens.some(
        (ut) => compareTokens(target, ut, opts) !== "mismatch"
      );
      return { keyword: kw, matched };
    }

    // Multi-word keyword phrase: match contiguous sequence
    let matched = false;
    for (let start = 0; start <= userTokens.length - kwTokens.length; start += 1) {
      let allOk = true;
      for (let offset = 0; offset < kwTokens.length; offset += 1) {
        if (
          compareTokens(kwTokens[offset]!, userTokens[start + offset]!, opts) ===
          "mismatch"
        ) {
          allOk = false;
          break;
        }
      }
      if (allOk) {
        matched = true;
        break;
      }
    }
    return { keyword: kw, matched };
  });

  const correctCount = keywordDetails.filter((d) => d.matched).length;
  const totalExpected = keywordDetails.length;
  const missingCount = totalExpected - correctCount;
  const accuracy =
    totalExpected === 0 ? 100 : Math.round((correctCount / totalExpected) * 100);

  const segments: WordDiffSegment[] = keywordDetails.map((d) =>
    d.matched
      ? { status: "correct", expected: d.keyword, actual: d.keyword }
      : { status: "missing", expected: d.keyword }
  );

  return {
    method: "keywords",
    accuracy,
    correctCount,
    totalExpected,
    missingCount,
    incorrectCount: 0,
    extraCount: 0,
    outOfOrderCount: 0,
    segments,
    keywordDetails,
    disclaimer:
      "Keyword coverage checks whether required terms appear in your response; it does not evaluate full sentence phrasing or conceptual understanding.",
    passed: accuracy >= 80,
  };
}

export function evaluateTypeFromMemory(
  originalText: string,
  userInput: string,
  opts: MemorizeTypeCheckOptions
): TypeMemoryEvaluationResult {
  if (opts.method === "keywords") {
    return evaluateKeywordsOnly(originalText, userInput, opts);
  }
  return evaluateExactWording(originalText, userInput, opts);
}

/**
 * Evaluates written recall against the primary canonical answer and any configured
 * acceptable answer variants (e.g. `["<= 4°C", "4°C or below"]`), returning the
 * highest-accuracy valid match without ever relaxing strict numerical/unit checks.
 */
export function evaluateTypeFromMemoryWithVariants(
  originalText: string,
  userInput: string,
  opts: MemorizeTypeCheckOptions,
  acceptedAnswers?: readonly string[]
): TypeMemoryEvaluationResult {
  const primary = evaluateTypeFromMemory(originalText, userInput, opts);
  if (!acceptedAnswers || acceptedAnswers.length === 0 || primary.accuracy === 100) {
    return primary;
  }

  let best = primary;
  for (const variant of acceptedAnswers) {
    const trimmed = variant.trim();
    if (!trimmed) continue;
    const candidate = evaluateTypeFromMemory(trimmed, userInput, opts);
    if (
      candidate.accuracy > best.accuracy ||
      (candidate.accuracy === best.accuracy && candidate.passed && !best.passed)
    ) {
      best = { ...candidate, matchedVariant: trimmed };
    }
  }
  return best;
}

export interface FocusedMistakeSegment {
  id: string;
  /** Original contextual snippet (±2–3 surrounding words) so isolated errors stay meaningful */
  contextText: string;
  /** Specific missed, incorrect, or out-of-order words inside this snippet */
  targetWords: string[];
  startWordIndex: number;
  endWordIndex: number;
  hasLeadingEllipsis: boolean;
  hasTrailingEllipsis: boolean;
}

export interface FocusedMistakeExercise {
  segments: FocusedMistakeSegment[];
  /** Combined contextual passage used for the focused mistake-practice drill */
  combinedText: string;
  /** Distinct target words/keywords the learner missed */
  missedTerms: string[];
  totalMistakes: number;
}

/**
 * Extracts normalized struggled and cleanly-recalled word keys from a written
 * evaluation so Adaptive masking can prioritize weak terms without over-targeting.
 */
export function extractStruggledAndRecalledWordKeys(
  evaluation: TypeMemoryEvaluationResult
): { struggled: string[]; recalled: string[] } {
  const struggled = new Set<string>();
  const recalled = new Set<string>();

  if (evaluation.method === "keywords" && evaluation.keywordDetails) {
    for (const detail of evaluation.keywordDetails) {
      const toks = tokenizeMemorizeText(detail.keyword).filter(
        (t) => t.eligible && t.normalized
      );
      for (const tok of toks) {
        if (detail.matched) recalled.add(tok.normalized);
        else struggled.add(tok.normalized);
      }
    }
    return {
      struggled: Array.from(struggled),
      recalled: Array.from(recalled).filter((k) => !struggled.has(k)),
    };
  }

  for (const seg of evaluation.segments) {
    if (!seg.expected) continue;
    const norm = normalizeWordForCompare(seg.expected);
    if (!norm) continue;
    if (
      seg.status === "missing" ||
      seg.status === "incorrect" ||
      seg.status === "out_of_order"
    ) {
      struggled.add(norm);
    } else if (seg.status === "correct") {
      recalled.add(norm);
    }
  }

  return {
    struggled: Array.from(struggled),
    recalled: Array.from(recalled).filter((k) => !struggled.has(k)),
  };
}

/**
 * Builds a contextual **Practice mistakes** exercise from an evaluated Type-from-Memory
 * attempt. Rather than drilling isolated single words out of context, expands each
 * missed/incorrect/out-of-order word by ±3 surrounding words and merges overlapping
 * spans into coherent, meaningful study phrases.
 *
 * Returns `null` when there are no mistakes to drill.
 */
export function buildFocusedMistakePractice(
  originalText: string,
  evaluation: TypeMemoryEvaluationResult,
  contextRadius = 3
): FocusedMistakeExercise | null {
  const tokens = tokenizeMemorizeText(originalText);
  const eligibleWords = tokens.filter((t) => t.eligible && t.kind === "word");
  if (eligibleWords.length === 0) return null;

  const mistakeWordIndices = new Set<number>();
  const missedTermsList: string[] = [];
  const seenMissedNorm = new Set<string>();

  const recordMissedTerm = (term: string) => {
    const cleaned = term.trim();
    const norm = normalizeWordForCompare(cleaned);
    if (!cleaned || !norm || seenMissedNorm.has(norm)) return;
    seenMissedNorm.add(norm);
    missedTermsList.push(cleaned);
  };

  if (evaluation.method === "keywords" && evaluation.keywordDetails) {
    const missedKeywords = evaluation.keywordDetails
      .filter((d) => !d.matched)
      .map((d) => d.keyword);
    if (missedKeywords.length === 0) return null;

    for (const kw of missedKeywords) {
      recordMissedTerm(kw);
      const kwNorms = tokenizeMemorizeText(kw)
        .filter((t) => t.eligible && t.normalized)
        .map((t) => t.normalized);
      if (kwNorms.length === 0) continue;

      for (let i = 0; i <= eligibleWords.length - kwNorms.length; i += 1) {
        let allMatch = true;
        for (let k = 0; k < kwNorms.length; k += 1) {
          if (eligibleWords[i + k]?.normalized !== kwNorms[k]) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          for (let k = 0; k < kwNorms.length; k += 1) {
            mistakeWordIndices.add(i + k);
          }
        }
      }
    }
  } else {
    // Map expected segments back onto original eligible word positions in order
    let wordCursor = 0;
    for (const seg of evaluation.segments) {
      if (seg.status === "extra") continue;
      if (!seg.expected) continue;
      const expNorm = normalizeWordForCompare(seg.expected);
      if (!expNorm) continue;

      // Advance cursor to matching word (handles punctuation tokens cleanly)
      let matchedPos = -1;
      for (
        let scan = wordCursor;
        scan < Math.min(eligibleWords.length, wordCursor + 8);
        scan += 1
      ) {
        if (eligibleWords[scan]?.normalized === expNorm) {
          matchedPos = scan;
          wordCursor = scan + 1;
          break;
        }
      }

      if (
        seg.status === "missing" ||
        seg.status === "incorrect" ||
        seg.status === "out_of_order"
      ) {
        recordMissedTerm(seg.expected);
        if (matchedPos >= 0) {
          mistakeWordIndices.add(matchedPos);
        } else {
          // Fallback scan across full text for out-of-order terms
          const anyPos = eligibleWords.findIndex((w) => w.normalized === expNorm);
          if (anyPos >= 0) mistakeWordIndices.add(anyPos);
        }
      }
    }
  }

  if (mistakeWordIndices.size === 0) return null;

  const sortedMistakes = Array.from(mistakeWordIndices).sort((a, b) => a - b);
  const ranges: Array<{ start: number; end: number; targets: number[] }> = [];

  for (const pos of sortedMistakes) {
    const start = Math.max(0, pos - contextRadius);
    const end = Math.min(eligibleWords.length - 1, pos + contextRadius);
    const prev = ranges[ranges.length - 1];
    // Merge overlapping or tightly adjacent windows (gap <= 2 words)
    if (prev && start <= prev.end + 2) {
      prev.end = Math.max(prev.end, end);
      prev.targets.push(pos);
    } else {
      ranges.push({ start, end, targets: [pos] });
    }
  }

  const segments: FocusedMistakeSegment[] = ranges.map((range, idx) => {
    const startToken = eligibleWords[range.start]!;
    const endToken = eligibleWords[range.end]!;
    // Include immediately trailing punctuation attached to the last word of the window
    let endTokenIdx = endToken.index;
    const afterEnd = tokens[endTokenIdx + 1];
    if (afterEnd && afterEnd.kind === "punctuation" && /[.,;:!?)]/.test(afterEnd.raw)) {
      endTokenIdx += 1;
    }

    const contextText = tokens
      .slice(startToken.index, endTokenIdx + 1)
      .map((t) => t.raw)
      .join("")
      .replace(/\s+/g, " ")
      .trim();

    const targetWords = Array.from(
      new Set(
        range.targets
          .map((wIdx) => eligibleWords[wIdx]?.raw)
          .filter((w): w is string => Boolean(w))
      )
    );

    return {
      id: `focus_${idx}_${range.start}_${range.end}`,
      contextText,
      targetWords,
      startWordIndex: range.start,
      endWordIndex: range.end,
      hasLeadingEllipsis: range.start > 0,
      hasTrailingEllipsis: range.end < eligibleWords.length - 1,
    };
  });

  return {
    segments,
    combinedText: segments.map((s) => s.contextText).join("\n"),
    missedTerms: missedTermsList,
    totalMistakes: sortedMistakes.length,
  };
}
