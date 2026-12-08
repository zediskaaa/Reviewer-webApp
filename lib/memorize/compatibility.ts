import type {
  MemorizeAnswerType,
  MemorizeConcreteMode,
  MemorizeContentScope,
  MemorizeItem,
} from "@/types/memorize";
import { computeTargetHiddenCount } from "@/lib/memorize/progressive";
import { tokenizeMemorizeText, type MemorizeToken } from "@/lib/memorize/tokenizer";

export interface ModeCompatibilityEntry {
  mode: MemorizeConcreteMode;
  compatible: boolean;
  recommended: boolean;
  reason?: string;
}

export interface ItemCompatibilityReport {
  answerType: MemorizeAnswerType;
  answerTypeLabel: string;
  /** Clean text targeted by Progressive, First Letter, and Type for the active contentScope */
  effectiveText: string;
  /** Valid list items ONLY when the target genuinely defines an enumeration/sequence */
  effectiveSequenceItems: string[];
  /** True ONLY when item order is meaningfully established by the source */
  effectiveOrderRequired: boolean;
  availableContentScopes: MemorizeContentScope[];
  effectiveContentScope: MemorizeContentScope;
  recommendedMode: MemorizeConcreteMode;
  recommendationReason: string;
  modes: Record<MemorizeConcreteMode, ModeCompatibilityEntry>;
  /** True for short/single-word/numerical answers that benefit from a compact input layout */
  isCompactAnswer: boolean;
  /** True when long-form answers should offer transparent self-assessment alongside optional checks */
  preferTypeSelfAssessment: boolean;
  /** True when the prompt/answer should stay hidden initially in Type mode (structured Q&A) */
  startTypeInRecall: boolean;
}

export const ANSWER_TYPE_LABELS: Record<MemorizeAnswerType, string> = {
  single_word: "Single word",
  short_phrase: "Short phrase",
  numerical: "Numerical",
  definition: "Definition",
  long_explanation: "Long explanation",
  enumeration: "Enumeration",
  ordered_sequence: "Ordered sequence",
  procedure: "Procedure",
  unordered_list: "Unordered list",
  passage: "Study passage",
};

const MODE_SHORT_NAMES: Record<MemorizeConcreteMode, string> = {
  progressive: "Progressive",
  first_letter: "First letter",
  type_memory: "Type",
  sequence: "Sequence",
};

function extractExplicitListFromText(text: string): {
  items: string[];
  ordered: boolean;
} | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const numbered = lines.filter((l) =>
    /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[ivxlcdm]+[.)]\s+)/i.test(l)
  );
  if (numbered.length >= Math.ceil(lines.length * 0.7)) {
    const cleaned = lines
      .map((l) =>
        l
          .replace(/^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[ivxlcdm]+[.)]\s+)/i, "")
          .trim()
      )
      .filter(Boolean);
    if (cleaned.length >= 2) return { items: cleaned, ordered: true };
  }

  const bulleted = lines.filter((l) => /^[-*•▪▸]\s+/.test(l));
  if (bulleted.length >= Math.ceil(lines.length * 0.7)) {
    const cleaned = lines
      .map((l) => l.replace(/^[-*•▪▸]\s+/, "").trim())
      .filter(Boolean);
    if (cleaned.length >= 2) return { items: cleaned, ordered: false };
  }

  return null;
}

function isAlphabeticFirstLetterCandidate(tok: MemorizeToken): boolean {
  if (!tok.eligible || tok.kind !== "word") return false;
  const raw = tok.raw;
  if (Array.from(raw).length < 2) return false;
  // Must start with an actual letter (not digit, slash, or symbol like /26 or 4°C)
  if (!/^\p{L}/u.test(raw)) return false;
  // Exclude pure formulas / compact chemical codes / equations with digits/math operators (e.g. H2O, CO2, O2, Na+)
  if (/[0-9₀-₉⁰-⁹°=<>±×÷∑√⁺⁻/%]/.test(raw)) return false;
  return true;
}

function looksNumericalOrFormulaAnswer(
  text: string,
  eligibleTokens: readonly MemorizeToken[]
): boolean {
  const trimmed = text.trim();
  if (!trimmed || eligibleTokens.length === 0) return false;

  // Pure equation / formula with mathematical operators (e.g. "F = ma", "E = mc²", "pH < 7", "a² + b² = c²")
  if (
    eligibleTokens.length <= 6 &&
    /[=<>≤≥±×÷∑√]/.test(trimmed) &&
    !/[.!?]\s+[A-Z]/.test(trimmed)
  ) {
    return true;
  }

  // Numerical / measurement / temperature / date / range answers (e.g., "4°C or below", "98.6°F", "192.168.1.0/26", "20–30 minutes", "at least 74°C")
  const numericTokens = eligibleTokens.filter(
    (t) => /[0-9₀-₉⁰-⁹]/.test(t.raw) || /^\/[0-9]+$/.test(t.raw)
  );
  if (numericTokens.length === 0) return false;

  if (eligibleTokens.length === 1) return true;

  // Starts with number/measurement/symbol (e.g. "4°C or below", "100 mL", "3.14159", "7.35 to 7.45")
  const firstToken = eligibleTokens[0]!;
  if (
    eligibleTokens.length <= 5 &&
    (/[0-9]/.test(firstToken.raw) || /^[<>≤≥±+\-/]/.test(trimmed))
  ) {
    return true;
  }

  // Short measurement phrase with comparison qualifier ("at least 74°C", "below 4°C", "up to 100 mg", "about 37°C")
  if (
    eligibleTokens.length <= 4 &&
    /^(?:at\s+least|at\s+most|below|above|under|over|less\s+than|more\s+than|greater\s+than|up\s+to|approximately|about|between|around|within)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }

  // Majority of tokens are numeric / units / codes (e.g. "10 mg / kg", "255.255.255.0 /24")
  if (
    eligibleTokens.length <= 5 &&
    numericTokens.length / eligibleTokens.length >= 0.5
  ) {
    return true;
  }

  return false;
}

function countSentences(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  const parts = cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])|\n{2,}/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
  return Math.max(1, parts.length);
}

export function resolveEffectiveStudyTarget(
  item: MemorizeItem,
  requestedScope: MemorizeContentScope = "answer_only"
): {
  effectiveText: string;
  effectiveSequenceItems: string[];
  effectiveOrderRequired: boolean;
  hasExplicitSequence: boolean;
  acceptedAnswers: string[];
  availableContentScopes: MemorizeContentScope[];
  effectiveContentScope: MemorizeContentScope;
} {
  const cleanAnswer = (item.answer ?? item.text).trim();
  const cleanExplanation = (item.explanation ?? "").trim();

  const availableContentScopes: MemorizeContentScope[] = [];
  if (cleanAnswer) availableContentScopes.push("answer_only");
  if (cleanExplanation) availableContentScopes.push("explanation_only");
  if (cleanAnswer && cleanExplanation) {
    availableContentScopes.push("answer_and_explanation");
  }
  if (availableContentScopes.length === 0) {
    availableContentScopes.push("answer_only");
  }

  const effectiveContentScope: MemorizeContentScope =
    availableContentScopes.includes(requestedScope)
      ? requestedScope
      : availableContentScopes[0]!;

  if (effectiveContentScope === "explanation_only" && cleanExplanation) {
    const expList = extractExplicitListFromText(cleanExplanation);
    return {
      effectiveText: cleanExplanation,
      effectiveSequenceItems: expList?.items ?? [],
      effectiveOrderRequired: expList?.ordered ?? true,
      hasExplicitSequence: Boolean(expList && expList.items.length >= 2),
      acceptedAnswers: [],
      availableContentScopes,
      effectiveContentScope,
    };
  }

  if (
    effectiveContentScope === "answer_and_explanation" &&
    cleanAnswer &&
    cleanExplanation
  ) {
    const combined = `${cleanAnswer}\n\n${cleanExplanation}`;
    return {
      effectiveText: combined,
      // Combined answer + explanation prose is never a pure sequence list
      effectiveSequenceItems: [],
      effectiveOrderRequired: false,
      hasExplicitSequence: false,
      acceptedAnswers: [],
      availableContentScopes,
      effectiveContentScope,
    };
  }

  // Default: "answer_only"
  const explicitSeq =
    item.hasExplicitSequence &&
    item.sequenceItems &&
    item.sequenceItems.length >= 2
      ? item.sequenceItems
      : item.sequenceItems &&
          item.sequenceItems.length >= 2 &&
          (item.kind === "sequence" || item.kind === "enumeration")
        ? item.sequenceItems
        : [];

  return {
    effectiveText: cleanAnswer,
    effectiveSequenceItems: explicitSeq,
    effectiveOrderRequired: item.orderRequired !== false,
    hasExplicitSequence: explicitSeq.length >= 2,
    acceptedAnswers: item.acceptedAnswers ?? [],
    availableContentScopes,
    effectiveContentScope,
  };
}

function classifyEffectiveContent(params: {
  item: MemorizeItem;
  effectiveText: string;
  eligibleTokens: readonly MemorizeToken[];
  hasExplicitSequence: boolean;
  effectiveSequenceItems: readonly string[];
  effectiveOrderRequired: boolean;
  effectiveContentScope: MemorizeContentScope;
}): MemorizeAnswerType {
  const {
    item,
    effectiveText,
    eligibleTokens,
    hasExplicitSequence,
    effectiveSequenceItems,
    effectiveOrderRequired,
    effectiveContentScope,
  } = params;

  // 1. Honor explicit structured sequence/enumeration ONLY when authentic list items exist
  if (hasExplicitSequence && effectiveSequenceItems.length >= 2) {
    if (effectiveContentScope === "answer_only" && item.answerType) {
      if (
        item.answerType === "ordered_sequence" ||
        item.answerType === "procedure" ||
        item.answerType === "enumeration" ||
        item.answerType === "unordered_list"
      ) {
        return item.answerType;
      }
    }
    return effectiveOrderRequired ? "ordered_sequence" : "enumeration";
  }

  // 2. Honor non-sequence explicit structured metadata when studying answer_only
  if (effectiveContentScope === "answer_only" && item.answerType) {
    const t = item.answerType;
    if (
      t !== "ordered_sequence" &&
      t !== "procedure" &&
      t !== "enumeration" &&
      t !== "unordered_list"
    ) {
      return t;
    }
  }

  // 3. Conservative content analysis fallback
  const wordCount = eligibleTokens.length;
  const sentenceCount = countSentences(effectiveText);
  const hasMultipleParagraphs = /\n\s*\n/.test(effectiveText);

  if (looksNumericalOrFormulaAnswer(effectiveText, eligibleTokens)) {
    return "numerical";
  }

  if (wordCount <= 1) {
    return "single_word";
  }

  if (wordCount <= 4 && sentenceCount === 1 && !hasMultipleParagraphs) {
    return "short_phrase";
  }

  if (
    effectiveContentScope === "explanation_only" ||
    effectiveContentScope === "answer_and_explanation" ||
    wordCount >= 32 ||
    sentenceCount >= 3 ||
    hasMultipleParagraphs
  ) {
    return "long_explanation";
  }

  if (
    item.kind === "definition" ||
    /^[^:]{2,55}:\s+\S+/.test(effectiveText) ||
    /\s+(?:is|are|refers to|means|ay)\s+/i.test(effectiveText)
  ) {
    return "definition";
  }

  return item.isQuestionItem ? "definition" : "passage";
}

function hasDistinctProgressiveSteps(eligibleCount: number): boolean {
  if (eligibleCount < 4) return false;
  const p25 = computeTargetHiddenCount(eligibleCount, 25);
  const p50 = computeTargetHiddenCount(eligibleCount, 50);
  const p75 = computeTargetHiddenCount(eligibleCount, 75);
  const p100 = computeTargetHiddenCount(eligibleCount, 100);
  return p25 < p50 && p50 < p75 && p75 < p100;
}

/**
 * Evaluates which Memorize study modes are genuinely compatible and recommended
 * for a given item and content scope. Prevents broken percentage hiding, meaningless
 * first-letter clues on numbers/formulas, or fabricated sequences from prose.
 */
export function evaluateMemorizeModeCompatibility(
  item: MemorizeItem,
  requestedScope: MemorizeContentScope = "answer_only"
): ItemCompatibilityReport {
  const target = resolveEffectiveStudyTarget(item, requestedScope);
  const tokens = tokenizeMemorizeText(target.effectiveText);
  const eligibleTokens = tokens.filter((t) => t.eligible && t.kind === "word");
  const eligibleCount = eligibleTokens.length;
  const alphaClueCount = eligibleTokens.filter(isAlphabeticFirstLetterCandidate).length;

  const answerType = classifyEffectiveContent({
    item,
    effectiveText: target.effectiveText,
    eligibleTokens,
    hasExplicitSequence: target.hasExplicitSequence,
    effectiveSequenceItems: target.effectiveSequenceItems,
    effectiveOrderRequired: target.effectiveOrderRequired,
    effectiveContentScope: target.effectiveContentScope,
  });

  // 1. Sequence Mode compatibility: strictly authentic multi-item lists/procedures only
  const sequenceCompatible =
    target.hasExplicitSequence && target.effectiveSequenceItems.length >= 2;
  const sequenceReason = sequenceCompatible
    ? undefined
    : "Sequence is available only for enumerations and ordered procedures.";

  // 2. Progressive Mode compatibility: multi-word content where 25/50/75/100% are meaningfully distinct
  const minProgressiveWords = sequenceCompatible ? 4 : 5;
  const progressiveCompatible =
    answerType !== "single_word" &&
    answerType !== "numerical" &&
    eligibleCount >= minProgressiveWords &&
    hasDistinctProgressiveSteps(eligibleCount);

  let progressiveReason: string | undefined;
  if (!progressiveCompatible) {
    if (answerType === "numerical") {
      progressiveReason =
        "Percentage word hiding isn't suited for short numerical or formula answers. Best practiced in Type mode.";
    } else if (answerType === "single_word") {
      progressiveReason =
        "Single-word answers don't benefit from percentage hiding. Best practiced in Type mode.";
    } else {
      progressiveReason =
        "This answer is too short for gradual percentage hiding. Best practiced in Type mode.";
    }
  }

  // 3. First Letter Mode compatibility: alphabetic multi-word phrases/definitions/lists
  const firstLetterCompatible =
    answerType !== "numerical" &&
    answerType !== "single_word" &&
    eligibleCount >= 2 &&
    alphaClueCount >= 2 &&
    alphaClueCount / Math.max(1, eligibleCount) >= 0.5;

  let firstLetterReason: string | undefined;
  if (!firstLetterCompatible) {
    if (answerType === "numerical") {
      firstLetterReason =
        "First-letter clues don't fit numerical values, units, or formulas. Best practiced in Type mode.";
    } else if (answerType === "single_word") {
      firstLetterReason =
        "Single-word answers are best practiced using Type mode.";
    } else {
      firstLetterReason =
        "First-letter clues aren't suited for short symbols, codes, or formulas. Try Type mode.";
    }
  }

  // 4. Type Mode compatibility: always available for non-empty content
  const typeCompatible = target.effectiveText.trim().length > 0;
  const sentenceCount = countSentences(target.effectiveText);
  const preferTypeSelfAssessment =
    answerType === "long_explanation" ||
    eligibleCount >= 32 ||
    sentenceCount >= 3 ||
    /\n\s*\n/.test(target.effectiveText);

  // Determine the single best recommended mode
  let recommendedMode: MemorizeConcreteMode;
  let recommendationReason: string;

  if (sequenceCompatible) {
    recommendedMode = "sequence";
    recommendationReason = target.effectiveOrderRequired
      ? "Ordered steps are best practiced in Sequence mode."
      : "Enumerations are best practiced using Sequence (Any order recall).";
  } else if (
    answerType === "single_word" ||
    answerType === "short_phrase" ||
    answerType === "numerical"
  ) {
    recommendedMode = "type_memory";
    recommendationReason = "This answer is best practiced using Type mode.";
  } else if (progressiveCompatible) {
    recommendedMode = "progressive";
    recommendationReason =
      "Multi-word definitions and passages work well with Progressive hiding.";
  } else if (firstLetterCompatible) {
    recommendedMode = "first_letter";
    recommendationReason =
      "This phrase is well suited for First letter recall.";
  } else {
    recommendedMode = "type_memory";
    recommendationReason = "This answer is best practiced using Type mode.";
  }

  const modes: Record<MemorizeConcreteMode, ModeCompatibilityEntry> = {
    progressive: {
      mode: "progressive",
      compatible: progressiveCompatible,
      recommended: recommendedMode === "progressive",
      reason: progressiveReason,
    },
    first_letter: {
      mode: "first_letter",
      compatible: firstLetterCompatible,
      recommended: recommendedMode === "first_letter",
      reason: firstLetterReason,
    },
    type_memory: {
      mode: "type_memory",
      compatible: typeCompatible,
      recommended: recommendedMode === "type_memory",
      reason: typeCompatible ? undefined : "No answer text available to type.",
    },
    sequence: {
      mode: "sequence",
      compatible: sequenceCompatible,
      recommended: recommendedMode === "sequence",
      reason: sequenceReason,
    },
  };

  const isCompactAnswer =
    answerType === "single_word" ||
    answerType === "short_phrase" ||
    answerType === "numerical" ||
    (eligibleCount <= 5 && !sequenceCompatible);

  return {
    answerType,
    answerTypeLabel: ANSWER_TYPE_LABELS[answerType],
    effectiveText: target.effectiveText,
    effectiveSequenceItems: target.effectiveSequenceItems,
    effectiveOrderRequired: target.effectiveOrderRequired,
    availableContentScopes: target.availableContentScopes,
    effectiveContentScope: target.effectiveContentScope,
    recommendedMode,
    recommendationReason,
    modes,
    isCompactAnswer,
    preferTypeSelfAssessment,
    startTypeInRecall:
      Boolean(item.isQuestionItem) &&
      target.effectiveContentScope === "answer_only",
  };
}

/**
 * Resolves the active concrete mode for an item while respecting the user's
 * preferred mode whenever compatible, and smoothly falling back to the item's
 * recommended mode when incompatible.
 */
export function resolveModeForItemCompatibility(
  report: ItemCompatibilityReport,
  preferredMode: MemorizeConcreteMode
): {
  mode: MemorizeConcreteMode;
  fellBack: boolean;
  fallbackMessage?: string;
} {
  if (report.modes[preferredMode].compatible) {
    return { mode: preferredMode, fellBack: false };
  }

  const fallbackMode = report.recommendedMode;
  const preferredName = MODE_SHORT_NAMES[preferredMode];
  const fallbackName = MODE_SHORT_NAMES[fallbackMode];

  return {
    mode: fallbackMode,
    fellBack: true,
    fallbackMessage: `${preferredName} isn't suited for this ${report.answerTypeLabel.toLowerCase()} — switched to ${fallbackName} mode.`,
  };
}
