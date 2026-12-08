export interface MemorizeToken {
  index: number;
  /** Sequential index among eligible hideable/comparable word tokens (-1 if non-word) */
  wordIndex: number;
  kind: "word" | "whitespace" | "newline" | "punctuation";
  raw: string;
  /** Normalized comparison value (lowercase stripped of outer punctuation) */
  normalized: string;
  /** True if eligible for hiding/first-letter/comparison */
  eligible: boolean;
  /** True for numbers, formulas, acronyms, negations, scientific symbols (never fuzzy-forgiven) */
  protectedTerm: boolean;
  /** True for important domain/content terms vs common stopwords */
  isKeyword: boolean;
  /** Higher score = higher importance for keyword-priority hiding & extraction */
  importance: number;
}

// Common English & Filipino function words (kept lower priority than domain terms)
const STOPWORDS = new Set([
  // English
  "a", "an", "the", "and", "or", "but", "of", "in", "on", "at", "to", "for",
  "with", "by", "from", "as", "is", "are", "was", "were", "be", "been", "being",
  "have", "has", "had", "do", "does", "did", "that", "this", "these", "those",
  "it", "its", "they", "them", "their", "we", "our", "you", "your", "he", "she",
  "his", "her", "which", "who", "whom", "what", "when", "where", "how", "into",
  "onto", "over", "under", "about", "through", "during", "between", "such",
  "can", "could", "will", "would", "shall", "should", "may", "might", "also",
  "than", "then", "there", "here", "so", "if", "while", "each", "some", "any",
  "all", "both", "more", "most", "other", "used", "using", "via",
  // Filipino / Tagalog common function particles
  "ang", "ng", "mga", "sa", "na", "ay", "at", "o", "ni", "nina", "kay", "kina",
  "ito", "iyan", "iyon", "dito", "diyan", "doon", "kung", "kapag", "dahil",
  "para", "mula", "hanggang", "bilang", "isang", "mga", "siya", "sila", "kami",
  "tayo", "kayo", "nila", "namin", "natin", "niya", "din", "rin", "lang", "lamang",
  "ba", "po", "pa", "nga", "man", "raw", "daw",
]);

// Negation words whose omission or swap completely reverses meaning (NEVER ignored/fuzzy-forgiven)
const NEGATION_TERMS = new Set([
  "no", "not", "never", "none", "neither", "nor", "nothing", "nobody", "nowhere",
  "without", "cannot", "cant", "can't", "dont", "don't", "doesnt", "doesn't",
  "didnt", "didn't", "isnt", "isn't", "arent", "aren't", "wasnt", "wasn't",
  "werent", "weren't", "wont", "won't", "wouldnt", "wouldn't", "shouldnt",
  "shouldn't", "mustnt", "mustn't", "except", "unless", "false",
  // Filipino negations
  "hindi", "di", "huwag", "wag", "wala", "walang", "mali",
]);

// Matches:
// 1. Newlines (\r?\n)
// 2. Horizontal whitespace ([ \t]+)
// 3. Word/term tokens: CIDR (/26), formulas/chemical symbols (H₂O, Na+, CO2, O(log)),
//    numbers/percentages (99.9%, 2^6, 3.14), Unicode words with internal hyphens/apostrophes/slashes
// 4. Single punctuation / symbol characters
const TOKEN_REGEX =
  /(\r?\n)|([ \t]+)|(\/[0-9]+|[A-Za-z0-9\p{L}\p{N}][A-Za-z0-9\p{L}\p{N}₀-₉⁰-⁹]*(?:(?:[’'`-][A-Za-z0-9\p{L}\p{N}₀-₉⁰-⁹]+)|(?:\.[0-9]+)|(?:\/[0-9]+)|(?:°[A-Za-z]?))*(?:[⁺⁻%°+]+)?)|([^\s])/gu;

export function normalizeWordForCompare(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[’`]/g, "'")
    .replace(/^[^A-Za-z0-9\p{L}\p{N}/]+|[^A-Za-z0-9\p{L}\p{N}%°+]+$/gu, "")
    .toLowerCase();
}

export function isProtectedToken(
  raw: string,
  normalized: string = normalizeWordForCompare(raw)
): boolean {
  if (!normalized) return false;
  if (NEGATION_TERMS.has(normalized)) return true;
  // Contains digits, superscripts/subscripts, CIDR slash, or formula operators
  if (/[0-9₀-₉⁰-⁹⁺⁻/=<>±×÷∑√]/.test(raw)) return true;
  // All-caps acronyms (TCP, DNA, ATP, OSI, HTTP, RNA, CPU) of length >= 2
  if (raw.length >= 2 && /^[A-Z]{2,}[0-9A-Za-z-]*$/.test(raw)) return true;
  // CamelCase / mixed scientific notation (pH, mRNA, tRNA, NaCl, kWh)
  if (/^[a-z]{1,2}[A-Z][A-Za-z0-9]*$/.test(raw) || /[A-Z][a-z]+[A-Z]/.test(raw)) {
    return true;
  }
  return false;
}

export function isStopword(normalized: string): boolean {
  return STOPWORDS.has(normalized);
}

/**
 * Deterministic 32-bit FNV-1a hash encoded in base36.
 * Used for stable item IDs, deterministic word-hide ordering, and edit detection.
 */
export function computeMemorizeContentHash(input: string): string {
  const normalized = input.normalize("NFKC").replace(/\s+/g, " ").trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `m${(hash >>> 0).toString(36)}`;
}

/**
 * Splits text into layout-preserving tokens while classifying word eligibility,
 * keyword importance, and protected scientific/numeric/negation terms.
 */
export function tokenizeMemorizeText(text: string): MemorizeToken[] {
  const tokens: MemorizeToken[] = [];
  let tokenIndex = 0;
  let wordIndex = 0;

  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    const [, nl, ws, word, punct] = match;
    if (nl !== undefined) {
      tokens.push({
        index: tokenIndex++,
        wordIndex: -1,
        kind: "newline",
        raw: nl,
        normalized: "",
        eligible: false,
        protectedTerm: false,
        isKeyword: false,
        importance: 0,
      });
    } else if (ws !== undefined) {
      tokens.push({
        index: tokenIndex++,
        wordIndex: -1,
        kind: "whitespace",
        raw: ws,
        normalized: "",
        eligible: false,
        protectedTerm: false,
        isKeyword: false,
        importance: 0,
      });
    } else if (word !== undefined) {
      const normalized = normalizeWordForCompare(word);
      const protectedTerm = isProtectedToken(word, normalized);
      const stop = isStopword(normalized);
      const hasLetterOrDigit = /[\p{L}\p{N}]/u.test(normalized);
      const eligible = hasLetterOrDigit && normalized.length > 0;
      const isKeyword =
        eligible &&
        !stop &&
        (protectedTerm || normalized.length >= 4 || /^[A-Z]/.test(word));

      let importance = 1;
      if (protectedTerm) importance += 5;
      if (!stop) importance += 3;
      if (normalized.length >= 7) importance += 2;
      else if (normalized.length >= 5) importance += 1;
      if (word.includes("-")) importance += 1;

      tokens.push({
        index: tokenIndex++,
        wordIndex: eligible ? wordIndex++ : -1,
        kind: "word",
        raw: word,
        normalized,
        eligible,
        protectedTerm,
        isKeyword,
        importance: eligible ? importance : 0,
      });
    } else if (punct !== undefined) {
      tokens.push({
        index: tokenIndex++,
        wordIndex: -1,
        kind: "punctuation",
        raw: punct,
        normalized: "",
        eligible: false,
        protectedTerm: false,
        isKeyword: false,
        importance: 0,
      });
    }
  }

  return tokens;
}

/**
 * Extracts a clean, deduplicated list of key terms from study text for
 * Keywords-only checking and keyword-priority hiding.
 */
export function extractKeywordsFromText(text: string, maxKeywords = 12): string[] {
  const tokens = tokenizeMemorizeText(text);
  const candidates = new Map<
    string,
    { display: string; score: number; firstIndex: number }
  >();

  for (const tok of tokens) {
    if (!tok.eligible) continue;
    if (!tok.isKeyword && !tok.protectedTerm) continue;
    // Skip trivial 1-char tokens unless numeric/scientific
    if (tok.normalized.length < 2 && !/[0-9]/.test(tok.normalized)) continue;

    const existing = candidates.get(tok.normalized);
    if (existing) {
      existing.score += 1.25;
    } else {
      const cleanDisplay = tok.raw.replace(/^[^\p{L}\p{N}/]+|[^\p{L}\p{N}%+]+$/gu, "");
      candidates.set(tok.normalized, {
        display: cleanDisplay || tok.raw,
        score: tok.importance,
        firstIndex: tok.wordIndex,
      });
    }
  }

  const ranked = Array.from(candidates.values())
    .sort((a, b) => b.score - a.score || a.firstIndex - b.firstIndex)
    .slice(0, maxKeywords)
    .sort((a, b) => a.firstIndex - b.firstIndex)
    .map((entry) => entry.display);

  if (ranked.length > 0) return ranked;

  // Fallback for very short statements (e.g. "F = ma" or short Filipino phrases)
  return tokens
    .filter((t) => t.eligible)
    .slice(0, maxKeywords)
    .map((t) => t.raw);
}
