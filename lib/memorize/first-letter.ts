import type { FirstLetterClueLevel } from "@/types/memorize";
import type { MemorizeToken } from "@/lib/memorize/tokenizer";

export interface FirstLetterDisplayToken {
  token: MemorizeToken;
  /** Leading visible clue (first letter or symbol) when masked */
  leading: string;
  /** Remaining hidden tail length for stable underscore guide */
  hiddenTailLength: number;
  /** True when the entire word is hidden (in `minimal` clue level) */
  fullyHidden: boolean;
  /** Whether this token is interactive (can be tapped for an individual hint) */
  interactive: boolean;
}

/**
 * Splits a Unicode word into an array of user-perceived characters (surrogate-pair safe).
 */
function toCodePoints(str: string): string[] {
  return Array.from(str);
}

/**
 * Transforms tokenized study text into First Letter Mode clues while preserving
 * punctuation, line breaks, paragraph spacing, scientific symbols, and Unicode terms.
 *
 * Clue levels (progressive reduction):
 * - `full`: Shows first letter + underscore guide for every eligible word (single-char words stay visible)
 * - `keywords`: Shows first letter for keywords/protected terms; hides filler stopwords completely
 * - `minimal`: Shows first letter only for first word of each sentence/line and protected terms; masks the rest
 */
export function buildFirstLetterTokens(
  tokens: readonly MemorizeToken[],
  clueLevel: FirstLetterClueLevel = "full"
): FirstLetterDisplayToken[] {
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

    // Single-character words (e.g., "A", "I", "o") stay readable in `full` mode
    if (chars.length <= 1) {
      const hideSingle = clueLevel === "minimal" && !isSentenceLead && !token.protectedTerm;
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
      const showLead = token.isKeyword || token.protectedTerm || isSentenceLead;
      return {
        token,
        leading: showLead ? firstPart : "",
        hiddenTailLength: showLead ? tailLen : chars.length,
        fullyHidden: !showLead,
        interactive: true,
      };
    }

    // `minimal`: show first letter only for sentence openers & protected terms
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
  clueLevel: FirstLetterClueLevel = "full"
): string {
  return buildFirstLetterTokens(tokens, clueLevel)
    .map((entry) => {
      if (!entry.interactive) return entry.token.raw;
      const underscores = "_".repeat(Math.min(14, entry.hiddenTailLength));
      return `${entry.leading}${underscores}`;
    })
    .join("");
}
