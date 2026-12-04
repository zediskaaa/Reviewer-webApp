import type {
  FirstLetterClueLevel,
  MemorizeProgressRecord,
} from "@/types/memorize";
import {
  normalizeWordForCompare,
  type MemorizeToken,
} from "@/lib/memorize/tokenizer";

export interface FirstLetterDisplayToken {
  token: MemorizeToken;
  /** Leading visible clue (first letter or symbol) when masked */
  leading: string;
  /** Remaining hidden tail length for stable underscore guide */
  hiddenTailLength: number;
  /** True when the entire word is hidden (in `keywords` stopwords or `minimal` clue level) */
  fullyHidden: boolean;
  /** Whether this token is interactive (can be tapped for an individual hint) */
  interactive: boolean;
}

export interface AdaptiveFirstLetterResolution {
  level: FirstLetterClueLevel;
  adapted: boolean;
  reason?: string;
}

/**
 * Splits a Unicode word into an array of user-perceived characters (surrogate-pair safe).
 */
function toCodePoints(str: string): string[] {
  return Array.from(str);
}

/**
 * Adaptively reduces (or gently restores) First Letter clue density based on
 * reliable recall performance while never locking out manual overrides.
 */
export function resolveAdaptiveFirstLetterClueLevel(
  baseLevel: FirstLetterClueLevel,
  adaptiveEnabled: boolean,
  record: MemorizeProgressRecord | undefined
): AdaptiveFirstLetterResolution {
  if (!adaptiveEnabled || !record || record.attempts === 0) {
    return { level: baseLevel, adapted: false };
  }

  // Ease scaffolding back up when the learner struggled significantly
  if (record.state === "difficult" || record.lastAccuracy < 65) {
    if (baseLevel !== "full") {
      return {
        level: "full",
        adapted: true,
        reason: "Expanded clues after recent misses",
      };
    }
    return { level: baseLevel, adapted: false };
  }

  // Strong repeated independent recall -> reduce to Minimal clues
  if (
    record.state === "mastered" ||
    (record.independentRecalls >= 2 && record.lastAccuracy >= 90)
  ) {
    if (baseLevel !== "minimal") {
      return {
        level: "minimal",
        adapted: true,
        reason: "Reduced to minimal clues from strong recall",
      };
    }
    return { level: "minimal", adapted: false };
  }

  // Solid progress -> step down Full -> Keywords
  if (
    baseLevel === "full" &&
    ((record.independentRecalls >= 1 && record.lastAccuracy >= 85) ||
      (record.bestAccuracy >= 90 && record.totalHintsUsed <= 2))
  ) {
    return {
      level: "keywords",
      adapted: true,
      reason: "Reduced to keyword clues as recall improved",
    };
  }

  return { level: baseLevel, adapted: false };
}

/**
 * Transforms tokenized study text into First Letter Mode clues while preserving
 * punctuation, line breaks, paragraph spacing, scientific symbols, and Unicode terms.
 *
 * Clue levels (clearly distinct recall experiences):
 * - `full`: Shows first letter + exact-width underline for every eligible word (single-char words stay visible)
 * - `keywords`: Shows first letter primarily for important keywords, custom terms & protected terms; masks filler stopwords completely
 * - `minimal`: Shows first letter only for sentence openers & protected technical/numeric terms; hides ordinary words to push independent recall
 */
export function buildFirstLetterTokens(
  tokens: readonly MemorizeToken[],
  clueLevel: FirstLetterClueLevel = "full",
  customKeywords?: readonly string[]
): FirstLetterDisplayToken[] {
  const customSet = new Set<string>();
  if (customKeywords) {
    for (const kw of customKeywords) {
      for (const part of kw.split(/\s+/)) {
        const norm = normalizeWordForCompare(part);
        if (norm) customSet.add(norm);
      }
    }
  }

  let startOfSentence = true;

  return tokens.map((token) => {
    if (token.kind === "newline") {
      startOfSentence = true;
      return {
        token,
        leading: token.raw,
        hiddenTailLength: 0,
        fullyHidden: false,
        interactive: false,
      };
    }

    if (token.kind === "punctuation") {
      if (/[.!?:]/.test(token.raw)) {
        startOfSentence = true;
      }
      return {
        token,
        leading: token.raw,
        hiddenTailLength: 0,
        fullyHidden: false,
        interactive: false,
      };
    }

    if (!token.eligible || token.kind !== "word") {
      return {
        token,
        leading: token.raw,
        hiddenTailLength: 0,
        fullyHidden: false,
        interactive: false,
      };
    }

    const chars = toCodePoints(token.raw);
    const isSentenceLead = startOfSentence;
    startOfSentence = false;

    const isCustom = customSet.has(token.normalized);

    // Single-character words (e.g., "A", "I", "o") stay readable in `full` mode,
    // and mask cleanly in `keywords` (when non-protected stopword) and `minimal`
    if (chars.length <= 1) {
      const hideSingle =
        clueLevel === "minimal"
          ? !isSentenceLead && !token.protectedTerm
          : clueLevel === "keywords"
            ? !token.isKeyword && !token.protectedTerm && !isCustom && !isSentenceLead
            : false;
      return {
        token,
        leading: hideSingle ? "" : token.raw,
        hiddenTailLength: hideSingle ? 1 : 0,
        fullyHidden: hideSingle,
        interactive: hideSingle,
      };
    }

    // Preserve any leading prefix symbol like "/" in "/26" plus the first character
    const leadCount = chars[0] === "/" && chars.length > 2 ? 2 : 1;
    const firstPart = chars.slice(0, leadCount).join("");
    const tailLen = Math.max(1, chars.length - leadCount);

    if (clueLevel === "full") {
      return {
        token,
        leading: firstPart,
        hiddenTailLength: tailLen,
        fullyHidden: false,
        interactive: true,
      };
    }

    if (clueLevel === "keywords") {
      const showLead =
        isCustom || token.isKeyword || token.protectedTerm || isSentenceLead;
      return {
        token,
        leading: showLead ? firstPart : "",
        hiddenTailLength: showLead ? tailLen : chars.length,
        fullyHidden: !showLead,
        interactive: true,
      };
    }

    // `minimal`: show first letter ONLY for sentence openers & protected terms
    const showMinimalLead = isSentenceLead || token.protectedTerm;
    return {
      token,
      leading: showMinimalLead ? firstPart : "",
      hiddenTailLength: showMinimalLead ? tailLen : chars.length,
      fullyHidden: !showMinimalLead,
      interactive: true,
    };
  });
}

/**
 * Formats a First Letter plain-text string (useful for previews & testing).
 */
export function formatFirstLetterPlain(
  tokens: readonly MemorizeToken[],
  clueLevel: FirstLetterClueLevel = "full",
  customKeywords?: readonly string[]
): string {
  return buildFirstLetterTokens(tokens, clueLevel, customKeywords)
    .map((entry) => {
      if (!entry.interactive) return entry.token.raw;
      const underscores = "_".repeat(Math.min(14, entry.hiddenTailLength));
      return `${entry.leading}${underscores}`;
    })
    .join("");
}
