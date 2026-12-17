import { z } from "zod";

// ============================================================================
// UNIVERSAL REVIEWER IMPORT SCHEMA (VERSIONED CONTRACT)
// ============================================================================

export const UNIVERSAL_REVIEWER_SCHEMA_VERSION = "1.0" as const;
export const SUPPORTED_SCHEMA_VERSIONS = [UNIVERSAL_REVIEWER_SCHEMA_VERSION] as const;

export const MAX_IMPORT_FILE_BYTES = 1 * 1024 * 1024; // 1 MB (matches Next.js Server Actions default)
export const MAX_IMPORT_QUESTIONS = 200;
export const MAX_REVIEWER_TITLE_LEN = 240;
export const MAX_REVIEWER_DESC_LEN = 1000;
export const MAX_SUBJECT_NAME_LEN = 160;
export const MAX_QUESTION_TEXT_LEN = 2000;
export const MAX_ANSWER_TEXT_LEN = 500;
export const MAX_DISTRACTOR_TEXT_LEN = 500;
export const MAX_EXPLANATION_TEXT_LEN = 3500;
export const MAX_SOURCE_REF_LEN = 240;
export const MAX_TAGS_COUNT = 10;
export const MAX_TAG_LEN = 32;
export const REQUIRED_MC_DISTRACTORS = 3;

export const SUPPORTED_IMPORT_EXTENSIONS = [".json", ".csv", ".txt"] as const;

export type ImportFormat = "json" | "csv" | "text" | "unknown";
export type ImportDifficulty = "easy" | "medium" | "hard";

export const IMPORT_ANSWER_TYPES = [
  "single_word",
  "short_phrase",
  "numerical",
  "definition",
  "long_explanation",
  "enumeration",
  "ordered_sequence",
  "procedure",
  "unordered_list",
] as const;

export type ImportAnswerType = (typeof IMPORT_ANSWER_TYPES)[number];

/**
 * Explicit question formats an import can request. Each one becomes its native
 * Folionz question type, so it works in Practice Quiz and Exam as well as
 * Flashcards and Memorize. Items without a type keep the automatic behavior
 * (3 distractors -> multiple choice, otherwise a basic flashcard).
 */
export const IMPORT_QUESTION_TYPES = [
  "multiple_choice",
  "identification",
  "modified_true_or_false",
  "enumeration",
  "matching",
] as const;

export type ImportQuestionType = (typeof IMPORT_QUESTION_TYPES)[number];

export const IMPORT_QUESTION_TYPE_LABELS: Record<ImportQuestionType, string> = {
  multiple_choice: "Multiple Choice",
  identification: "Identification",
  modified_true_or_false: "Modified True or False",
  enumeration: "Enumeration",
  matching: "Matching Type",
};

export const MIN_MATCHING_PAIRS = 2;
export const MAX_MATCHING_PAIRS = 12;
export const MAX_ENUMERATION_ITEMS = 15;
const MAX_STRUCTURED_TEXT_LEN = 300;

export interface ImportModifiedTrueOrFalseData {
  isTrue: boolean;
  /** The word or phrase in the statement that the student judges (shown underlined). */
  underlinedTerm: string;
  /** When false: the replacement(s) for the underlined term that make the statement true. */
  corrections: string[];
}

export interface ImportMatchingPair {
  prompt: string;
  match: string;
}

export interface ImportSequenceData {
  items: string[];
  ordered: boolean;
}

export interface UniversalQuestionDraft {
  draftId: string;
  sourceIndex: number;
  question: string;
  answer: string;
  distractors: string[];
  explanation: string;
  difficulty: ImportDifficulty | "";
  sourceReference: string;
  tags: string[];
  /** Optional explicit answer structure hint for Memorize mode compatibility. */
  answerType?: ImportAnswerType | "";
  /** Optional acceptable answer variants for deterministic Type checking. */
  acceptedAnswers?: string[];
  /** Optional structured enumeration/sequence data — present ONLY when supported by source material. */
  sequence?: ImportSequenceData | null;
  /** Explicit question format; empty keeps the automatic MC / flashcard behavior. */
  questionType?: ImportQuestionType | "";
  /** Modified True or False details (only when questionType is modified_true_or_false). */
  modifiedTrueOrFalse?: ImportModifiedTrueOrFalseData | null;
  /** Matching Type pairs (only when questionType is matching). */
  matchingPairs?: ImportMatchingPair[] | null;
  /** When true on a duplicate item, it is excluded from import without deleting it from preview. */
  skipDuplicate?: boolean;
}

export interface UniversalReviewerDraft {
  schemaVersion: string;
  title: string;
  description: string;
  subject: string;
  tags: string[];
  questions: UniversalQuestionDraft[];
}

export type QuestionIssueCode =
  | "missing_question"
  | "question_too_long"
  | "missing_answer"
  | "answer_too_long"
  | "distractor_too_long"
  | "distractor_matches_answer"
  | "duplicate_distractor"
  | "too_many_distractors"
  | "missing_distractors"
  | "incomplete_distractors"
  | "explanation_too_long"
  | "source_too_long"
  | "duplicate_in_batch"
  | "duplicate_in_target"
  | "invalid_true_or_false"
  | "invalid_enumeration"
  | "invalid_matching";

export interface QuestionIssue {
  severity: "error" | "warning";
  code: QuestionIssueCode;
  field:
    | "question"
    | "answer"
    | "distractors"
    | "explanation"
    | "sourceReference"
    | "duplicate"
    | "structure";
  message: string;
  suggestion: string;
  distractorIndex?: number;
}

export type ValidatedQuestionStatus =
  | "valid_mc"
  | "valid_quiz"
  | "valid_flashcard_only"
  | "duplicate"
  | "invalid";

export interface ValidatedQuestionItem {
  draft: UniversalQuestionDraft;
  status: ValidatedQuestionStatus;
  /** Valid items always work in Flashcards (front = question, back = answer). */
  isFlashcardCompatible: boolean;
  /** Valid items always work in Memorize via the synced Reviewer study sheet. */
  isMemorizeCompatible: boolean;
  /** Strictly true only when the question has 3 distinct valid distractors != answer. */
  isMultipleChoiceCompatible: boolean;
  /** True when the item works in Practice Quiz & Exam (valid MC or a valid typed question). */
  isQuizCompatible: boolean;
  /** The question format this item will be saved as. */
  resolvedType: ImportQuestionType | "flashcard_basic";
  isDuplicateInBatch: boolean;
  duplicateOfIndex: number | null;
  isDuplicateInTarget: boolean;
  /** Cleaned non-empty distractors that passed uniqueness checks. */
  validDistractors: string[];
  errors: QuestionIssue[];
  warnings: QuestionIssue[];
}

export interface ImportValidationSummary {
  totalDetected: number;
  /** All items free of blocking errors (includes active duplicates before skipping). */
  validCount: number;
  /** Items that will actually be persisted on Confirm Import (valid & not skipped). */
  readyToImportCount: number;
  duplicateCount: number;
  skippedDuplicateCount: number;
  unresolvedDuplicateCount: number;
  invalidCount: number;
  flashcardCompatibleCount: number;
  multipleChoiceCompatibleCount: number;
  /** Ready items that work in Practice Quiz & Exam (MC plus typed questions). */
  quizCompatibleCount: number;
  flashcardOnlyCount: number;
}

export interface ImportValidationReport {
  items: ValidatedQuestionItem[];
  summary: ImportValidationSummary;
  titleError: string | null;
  descriptionError: string | null;
  subjectError: string | null;
  batchError: string | null;
  canImport: boolean;
}

export interface ParseImportResult {
  ok: boolean;
  detectedFormat: ImportFormat;
  schemaVersionDetected: string | null;
  draft: UniversalReviewerDraft | null;
  parseError: string | null;
  parseSuggestion: string | null;
  parseWarnings: string[];
}

// ============================================================================
// UNTRUSTED INPUT SANITIZATION (DEFENSE AGAINST SCRIPT / HTML INJECTION)
// ============================================================================

const DANGEROUS_BLOCK_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|form|meta|link)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DANGEROUS_SELF_CLOSING_RE =
  /<\s*(script|style|iframe|object|embed|meta|link|base)\b[^>]*\/?>/gi;
const HTML_TAG_RE = /<\/?[a-z][a-z0-9-]*(?:\s+[^<>]*)?\/?>/gi;
const DANGEROUS_URI_RE =
  /\b(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Strips script/HTML injection vectors and dangerous control characters while
 * preserving valid Unicode, math/science symbols (e.g. `x < y`, `α`, `Ω`), and
 * intentional multiline line breaks.
 */
export function sanitizeImportedText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let text = raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(CONTROL_CHARS_RE, "");

  text = text.replace(DANGEROUS_BLOCK_RE, " ");
  text = text.replace(DANGEROUS_SELF_CLOSING_RE, " ");
  text = text.replace(HTML_TAG_RE, "");
  text = text.replace(DANGEROUS_URI_RE, "");

  // Normalize excessive blank lines while preserving deliberate paragraph breaks
  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

export function sanitizeImportedSingleLine(raw: unknown): string {
  return sanitizeImportedText(raw)
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Decodes harmless text entities (`&lt;`, `&gt;`, `&amp;`, `&quot;`, `&#39;`)
 * that legacy Markdown escaping introduced around math/scientific inequalities
 * (e.g., `x &lt;= 4°C` -> `x <= 4°C`) without ever re-introducing executable HTML.
 */
export function decodeSafeTextEntities(text: string): string {
  return text
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ");
}

/**
 * Strips unnecessary decorative Markdown markers (`**bold**`, `*italic*`, `__bold__`,
 * `` `code` ``, leading `> ` quotes) while carefully preserving math multiplication
 * (`2 * 3`), snake_case / subscripts (`x_1`), formulas (`H₂O`, `CO2`, `4°C <= 5°C`),
 * and scientific notation.
 */
export function stripDecorativeMarkdown(raw: string): string {
  let text = decodeSafeTextEntities(raw);
  text = text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^\n*](?:[^\n]*?[^\s*])?)\*\*/g, "$1")
    .replace(/(^|[\s([{"'])__([^\s_](?:[^\n_]*?[^\s_])?)__(?=[\s.,;:!?)\]}"']|$)/gm, "$1$2")
    .replace(/(^|[\s([{"'])\*([^\s*](?:[^\n*]*?[^\s*])?)\*(?=[\s.,;:!?)\]}"']|$)/gm, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/^>\s?/gm, "");

  // Clean stray unbalanced leading/trailing emphasis wrappers (e.g., "*Difficulty: Easy")
  text = text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (/^\*{1,2}[^*]+\*{1,2}$/.test(trimmed)) {
        return trimmed.replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
      }
      return line.replace(/[ \t]+$/g, "");
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

const LEADING_FIELD_LABEL_RES: Record<
  "question" | "answer" | "explanation" | "difficulty" | "source",
  RegExp
> = {
  question: /^(?:\*{0,2})(?:question|q)\s*\d*(?:\*{0,2})\s*[:.)-]\*{0,2}\s*/i,
  answer: /^(?:\*{0,2})(?:correct\s+answer|answer|ans|key)(?:\*{0,2})\s*:\*{0,2}\s*/i,
  explanation: /^(?:\*{0,2})(?:explanation|rationale|why|notes?)(?:\*{0,2})\s*:\*{0,2}\s*/i,
  difficulty: /^(?:\*{0,2})(?:difficulty|level)(?:\*{0,2})\s*:\*{0,2}\s*/i,
  source: /^(?:\*{0,2})(?:source(?:\s+reference)?|reference|ref)(?:\*{0,2})\s*:\*{0,2}\s*/i,
};

/**
 * Strips redundant structural prefixes ONLY at the start of their respective field
 * (including duplicated wrappers like `"Answer: Answer: 4°C"`), while keeping every
 * legitimate occurrence inside educational prose completely intact.
 */
export function stripLeadingStructuralLabel(
  raw: string,
  field: "question" | "answer" | "explanation" | "difficulty" | "source"
): string {
  let text = raw.trim();
  const re = LEADING_FIELD_LABEL_RES[field];
  for (let pass = 0; pass < 3; pass += 1) {
    const next = text.replace(re, "").trim();
    if (next === text) break;
    text = next;
  }
  return text;
}

export function cleanEducationalText(
  raw: unknown,
  field?: "question" | "answer" | "explanation" | "difficulty" | "source"
): string {
  const sanitized = sanitizeImportedText(raw);
  if (!sanitized) return "";
  const cleaned = stripDecorativeMarkdown(sanitized);
  return field ? stripLeadingStructuralLabel(cleaned, field) : cleaned;
}

export function normalizeImportAnswerType(raw: unknown): ImportAnswerType | "" {
  if (typeof raw !== "string") return "";
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, "_");
  if ((IMPORT_ANSWER_TYPES as readonly string[]).includes(key)) {
    return key as ImportAnswerType;
  }
  if (key === "word" || key === "term" || key === "one_word") return "single_word";
  if (key === "short" || key === "phrase" || key === "short_answer") return "short_phrase";
  if (
    key === "number" ||
    key === "numeric" ||
    key === "measurement" ||
    key === "value" ||
    key === "formula" ||
    key === "equation"
  ) {
    return "numerical";
  }
  if (key === "def" || key === "concept") return "definition";
  if (
    key === "long" ||
    key === "long_form" ||
    key === "paragraph" ||
    key === "explanation" ||
    key === "essay"
  ) {
    return "long_explanation";
  }
  if (key === "enum" || key === "items") return "enumeration";
  if (
    key === "sequence" ||
    key === "ordered" ||
    key === "chronological" ||
    key === "stages" ||
    key === "timeline"
  ) {
    return "ordered_sequence";
  }
  if (
    key === "step_by_step" ||
    key === "steps" ||
    key === "process" ||
    key === "workflow" ||
    key === "step_by_step_procedure"
  ) {
    return "procedure";
  }
  if (key === "unordered" || key === "list" || key === "bullet_list" || key === "classification") {
    return "unordered_list";
  }
  return "";
}

export function sanitizeImportSequenceData(
  raw: unknown
): ImportSequenceData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : null;
  if (!rawItems) return null;

  const seen = new Set<string>();
  const items: string[] = [];
  for (const entry of rawItems) {
    if (typeof entry !== "string") continue;
    const cleaned = cleanEducationalText(entry)
      .replace(/^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+|[-*•▪▸]\s+)/i, "")
      .trim();
    if (!cleaned) continue;
    // Never accept raw metadata lines as sequence items
    if (/^(?:difficulty|source(?:\s+reference)?|reference|explanation|answer)\s*:/i.test(cleaned)) {
      continue;
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(cleaned);
    if (items.length >= 25) break;
  }

  if (items.length < 2) return null;

  const ordered =
    typeof obj.ordered === "boolean"
      ? obj.ordered
      : typeof obj.orderRequired === "boolean"
        ? obj.orderRequired
        : typeof obj.order_required === "boolean"
          ? obj.order_required
          : true;

  return { items, ordered };
}

export function sanitizeAcceptedAnswers(
  raw: unknown,
  primaryAnswer?: string
): string[] {
  const rawList: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") rawList.push(item);
    }
  } else if (typeof raw === "string" && raw.trim()) {
    rawList.push(...raw.split(/[|;]/));
  }

  const primaryKey = (primaryAnswer ?? "").trim().toLowerCase();
  const seen = new Set<string>(primaryKey ? [primaryKey] : []);
  const out: string[] = [];

  for (const item of rawList) {
    const cleaned = cleanEducationalText(item, "answer").slice(0, MAX_ANSWER_TEXT_LEN);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 8) break;
  }

  return out;
}

export function normalizeImportQuestionType(
  raw: unknown
): ImportQuestionType | "" {
  if (typeof raw !== "string") return "";
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[\s/-]+/g, "_");
  if ((IMPORT_QUESTION_TYPES as readonly string[]).includes(key)) {
    return key as ImportQuestionType;
  }
  if (["mc", "mcq", "multiple_choice_question", "multiplechoice"].includes(key)) {
    return "multiple_choice";
  }
  if (
    ["identify", "id", "fill_in_the_blank", "fill_in_the_blanks", "short_answer"].includes(key)
  ) {
    return "identification";
  }
  if (
    [
      "modified_true_false",
      "modified_true_and_false",
      "modified_tf",
      "modified_t_or_f",
      "mtf",
    ].includes(key)
  ) {
    return "modified_true_or_false";
  }
  if (["enum", "enumerate", "listing"].includes(key)) return "enumeration";
  if (["matching_type", "match", "matching_pairs", "match_the_following"].includes(key)) {
    return "matching";
  }
  return "";
}

/** Reads true/false from booleans and common words (including Filipino Tama/Mali). */
export function parseImportBoolean(raw: unknown): boolean | null {
  if (typeof raw === "boolean") return raw;
  if (typeof raw !== "string") return null;
  const key = raw.trim().toLowerCase().replace(/[.!]+$/, "");
  if (["true", "t", "tama", "yes"].includes(key)) return true;
  if (["false", "f", "mali", "no"].includes(key)) return false;
  return null;
}

function cleanStructuredText(raw: unknown): string {
  return sanitizeImportedSingleLine(cleanEducationalText(raw, "answer")).slice(
    0,
    MAX_STRUCTURED_TEXT_LEN
  );
}

export function sanitizeModifiedTrueOrFalseData(
  raw: unknown
): ImportModifiedTrueOrFalseData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const isTrue = parseImportBoolean(obj.isTrue);
  if (isTrue === null) return null;
  const underlinedTerm = cleanStructuredText(obj.underlinedTerm ?? "").slice(0, 240);
  const corrections = isTrue
    ? []
    : sanitizeAcceptedAnswers(obj.corrections).map((c) =>
        c.slice(0, MAX_STRUCTURED_TEXT_LEN)
      );
  return { isTrue, underlinedTerm, corrections };
}

function splitMatchingPairText(text: string): ImportMatchingPair | null {
  const m = text.match(/^(.+?)\s*(?:=>|->|→|=|—|–|:)\s*(.+)$/);
  if (!m) return null;
  return { prompt: m[1]!, match: m[2]! };
}

/**
 * Accepts pairs as objects (`{ prompt, match }` or left/right, term/definition,
 * columnA/columnB), two-item arrays, `"A = B"` strings, or a plain
 * `{ "A": "B" }` map. Prompts must be unique; at most 12 pairs are kept.
 */
export function sanitizeMatchingPairs(raw: unknown): ImportMatchingPair[] | null {
  let entries: unknown[] = [];
  if (Array.isArray(raw)) {
    entries = raw;
  } else if (typeof raw === "string") {
    entries = raw.split(/\s*[|;\n]\s*/);
  } else if (raw && typeof raw === "object") {
    entries = Object.entries(raw as Record<string, unknown>).map(([k, v]) => [k, v]);
  } else {
    return null;
  }

  const pairs: ImportMatchingPair[] = [];
  const seenPrompts = new Set<string>();
  for (const entry of entries) {
    let candidate: { prompt: unknown; match: unknown } | null = null;
    if (Array.isArray(entry) && entry.length >= 2) {
      candidate = { prompt: entry[0], match: entry[1] };
    } else if (typeof entry === "string") {
      candidate = splitMatchingPairText(entry.trim());
    } else if (entry && typeof entry === "object") {
      const o = entry as Record<string, unknown>;
      candidate = {
        prompt: o.prompt ?? o.left ?? o.term ?? o.item ?? o.columnA ?? o.column_a ?? o.a,
        match:
          o.match ?? o.right ?? o.definition ?? o.answer ?? o.columnB ?? o.column_b ?? o.b,
      };
    }
    if (!candidate) continue;
    const prompt = cleanStructuredText(candidate.prompt);
    const match = cleanStructuredText(candidate.match);
    if (!prompt || !match) continue;
    const key = prompt.toLowerCase();
    if (seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    pairs.push({ prompt, match });
    if (pairs.length >= MAX_MATCHING_PAIRS) break;
  }
  return pairs.length >= MIN_MATCHING_PAIRS ? pairs : null;
}

/** Human-readable answer line for typed questions (preview, reviewer notes, Memorize). */
export function summarizeTypedImportAnswer(draft: {
  questionType?: ImportQuestionType | "";
  answer: string;
  sequence?: ImportSequenceData | null;
  modifiedTrueOrFalse?: ImportModifiedTrueOrFalseData | null;
  matchingPairs?: ImportMatchingPair[] | null;
}): string {
  let text = draft.answer;
  if (draft.questionType === "modified_true_or_false" && draft.modifiedTrueOrFalse) {
    const d = draft.modifiedTrueOrFalse;
    text = d.isTrue
      ? "True"
      : d.corrections.length > 0
        ? `False — ${d.corrections[0]}`
        : "False";
  } else if (draft.questionType === "enumeration" && draft.sequence) {
    text = draft.sequence.items.join(draft.sequence.ordered ? " → " : ", ");
  } else if (draft.questionType === "matching" && draft.matchingPairs) {
    text = draft.matchingPairs.map((p) => `${p.prompt} → ${p.match}`).join("; ");
  }
  return text.length > MAX_ANSWER_TEXT_LEN
    ? `${text.slice(0, MAX_ANSWER_TEXT_LEN - 1).trimEnd()}…`
    : text;
}

export interface TypedImportQuestionInput {
  questionType: ImportQuestionType | "";
  isTrue?: unknown;
  underlinedTerm?: unknown;
  corrections?: unknown;
  matchingPairs?: unknown;
  enumerationItems?: unknown;
  ordered?: unknown;
}

function hasAnyValue(raw: unknown): boolean {
  if (raw === null || raw === undefined) return false;
  if (typeof raw === "string") return raw.trim().length > 0;
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
}

/**
 * Applies an explicit question type to a parsed draft, reading the type-specific
 * fields (shared by the JSON and Plain Text parsers). Never invents answers:
 * missing structure is left empty so validation can flag it.
 */
export function applyImportQuestionType(
  draft: UniversalQuestionDraft,
  input: TypedImportQuestionInput
): UniversalQuestionDraft {
  const type = input.questionType;
  if (!type) return draft;

  const base: UniversalQuestionDraft = {
    ...draft,
    questionType: type,
    modifiedTrueOrFalse: null,
    matchingPairs: null,
  };

  switch (type) {
    case "multiple_choice":
      return base;
    case "identification":
      return { ...base, distractors: [] };
    case "modified_true_or_false": {
      let isTrueRaw: unknown = input.isTrue;
      let corrections: unknown = input.corrections;
      const answerText = draft.answer.trim();
      const answerMatch = answerText.match(
        /^(true|false|tama|mali|t|f)\b[\s.]*(?:[-—–:,(]\s*(.+?)\)?\s*)?$/i
      );
      if (parseImportBoolean(isTrueRaw) === null) {
        if (answerMatch) {
          isTrueRaw = answerMatch[1];
        } else if (answerText) {
          // A bare non-boolean answer is the correction, so the statement is false.
          isTrueRaw = false;
          if (!hasAnyValue(corrections)) corrections = [answerText];
        }
      }
      if (!hasAnyValue(corrections) && answerMatch?.[2]) {
        corrections = [answerMatch[2]];
      }
      const data = sanitizeModifiedTrueOrFalseData({
        isTrue: isTrueRaw,
        underlinedTerm: input.underlinedTerm,
        corrections: Array.isArray(corrections) || typeof corrections === "string"
          ? corrections
          : [],
      });
      const next: UniversalQuestionDraft = {
        ...base,
        distractors: [],
        acceptedAnswers: [],
        sequence: null,
        modifiedTrueOrFalse: data,
      };
      return { ...next, answer: data ? summarizeTypedImportAnswer(next) : "" };
    }
    case "enumeration": {
      let sequence = draft.sequence ?? null;
      if (Array.isArray(input.enumerationItems)) {
        sequence = sanitizeImportSequenceData({
          items: input.enumerationItems,
          ordered: typeof input.ordered === "boolean" ? input.ordered : false,
        });
      } else if (sequence && typeof input.ordered === "boolean") {
        sequence = { ...sequence, ordered: input.ordered };
      }
      if (sequence && sequence.items.length > MAX_ENUMERATION_ITEMS) {
        sequence = { ...sequence, items: sequence.items.slice(0, MAX_ENUMERATION_ITEMS) };
      }
      const next: UniversalQuestionDraft = {
        ...base,
        distractors: [],
        sequence,
        answerType:
          draft.answerType || (sequence?.ordered ? "ordered_sequence" : "enumeration"),
      };
      return { ...next, answer: sequence ? summarizeTypedImportAnswer(next) : "" };
    }
    case "matching": {
      const pairs = sanitizeMatchingPairs(input.matchingPairs);
      const next: UniversalQuestionDraft = {
        ...base,
        distractors: [],
        acceptedAnswers: [],
        sequence: null,
        matchingPairs: pairs,
      };
      return { ...next, answer: pairs ? summarizeTypedImportAnswer(next) : "" };
    }
    default:
      return draft;
  }
}

const COMBINED_META_LINE_RE =
  /^(?:difficulty|level|source(?:\s+reference)?|reference|type|answer\s+type)\s*:/i;

/**
 * Separates accidental embedded metadata or explanation sections glued onto an
 * answer or explanation field (e.g., `"4°C or below\n\nExplanation: ...\nDifficulty: Easy · Source: Slide 4"`),
 * without altering legitimate educational prose.
 */
export function separateEmbeddedQuestionMetadata(raw: {
  answer: string;
  explanation?: string;
  difficulty?: ImportDifficulty | "";
  sourceReference?: string;
  answerType?: ImportAnswerType | "";
}): {
  answer: string;
  explanation: string;
  difficulty: ImportDifficulty | "";
  sourceReference: string;
  answerType: ImportAnswerType | "";
} {
  let difficulty: ImportDifficulty | "" = raw.difficulty ?? "";
  let sourceReference = (raw.sourceReference ?? "").trim();
  let answerType: ImportAnswerType | "" = raw.answerType ?? "";
  const explanationParts: string[] = [];

  const parseMetaLine = (line: string): boolean => {
    const cleanedLine = stripDecorativeMarkdown(line).trim();
    if (!cleanedLine || !COMBINED_META_LINE_RE.test(cleanedLine)) return false;

    const segments = cleanedLine.split(/\s*(?:·|\||•)\s*/);
    let matchedAny = false;

    for (const seg of segments) {
      const s = seg.trim();
      const diffM = s.match(/^(?:difficulty|level)\s*:\s*(.+)$/i);
      if (diffM?.[1]) {
        const norm = normalizeDifficulty(diffM[1]);
        if (norm) {
          if (!difficulty) difficulty = norm;
          matchedAny = true;
          continue;
        }
      }
      const srcM = s.match(/^(?:source(?:\s+reference)?|reference|ref)\s*:\s*(.+)$/i);
      if (srcM?.[1]) {
        if (!sourceReference) sourceReference = sanitizeImportedSingleLine(srcM[1]);
        matchedAny = true;
        continue;
      }
      const typeM = s.match(/^(?:answer\s+type|type)\s*:\s*(.+)$/i);
      if (typeM?.[1]) {
        const normType = normalizeImportAnswerType(typeM[1]);
        if (normType) {
          if (!answerType) answerType = normType;
          matchedAny = true;
          continue;
        }
      }
    }

    return matchedAny;
  };

  // Scan answer lines for accidentally embedded Explanation / Difficulty / Source lines
  const answerLines = cleanEducationalText(raw.answer, "answer").split("\n");
  const keptAnswerLines: string[] = [];
  let inEmbeddedExplanation = false;

  for (const line of answerLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inEmbeddedExplanation) {
        explanationParts.push("");
      } else if (keptAnswerLines.length > 0) {
        keptAnswerLines.push("");
      }
      continue;
    }

    if (parseMetaLine(trimmed)) {
      continue;
    }

    const expMatch = trimmed.match(
      /^(?:\*{0,2})(?:explanation|rationale)\s*:\s*(?:\*{0,2})(.*)$/i
    );
    if (expMatch) {
      inEmbeddedExplanation = true;
      const body = stripDecorativeMarkdown(expMatch[1] ?? "").trim();
      if (body) explanationParts.push(body);
      continue;
    }

    if (inEmbeddedExplanation) {
      explanationParts.push(trimmed);
    } else {
      keptAnswerLines.push(line);
    }
  }

  // Also strip trailing Difficulty / Source metadata lines from explanation if present
  const rawExp = cleanEducationalText(raw.explanation ?? "", "explanation");
  const keptExpLines: string[] = [];
  if (rawExp) {
    for (const line of rawExp.split("\n")) {
      const trimmed = line.trim();
      if (trimmed && parseMetaLine(trimmed)) continue;
      keptExpLines.push(line);
    }
  }

  const finalAnswer = keptAnswerLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const combinedExp = [
    keptExpLines.join("\n").trim(),
    explanationParts.join("\n").trim(),
  ]
    .filter(Boolean)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    answer: finalAnswer,
    explanation: combinedExp,
    difficulty,
    sourceReference,
    answerType,
  };
}

export function normalizeDifficulty(raw: unknown): ImportDifficulty | "" {
  if (typeof raw !== "string") return "";
  const key = raw.trim().toLowerCase();
  if (key === "easy" || key === "beginner" || key === "basic" || key === "1") {
    return "easy";
  }
  if (
    key === "medium" ||
    key === "moderate" ||
    key === "intermediate" ||
    key === "normal" ||
    key === "2"
  ) {
    return "medium";
  }
  if (
    key === "hard" ||
    key === "difficult" ||
    key === "advanced" ||
    key === "challenging" ||
    key === "3"
  ) {
    return "hard";
  }
  return "";
}

export function sanitizeImportedTags(raw: unknown): string[] {
  let rawList: string[] = [];
  if (Array.isArray(raw)) {
    rawList = raw.filter((item): item is string => typeof item === "string");
  } else if (typeof raw === "string" && raw.trim().length > 0) {
    rawList = raw.split(/[,;|]/);
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of rawList) {
    const cleaned = sanitizeImportedSingleLine(entry)
      .replace(/^#+/, "")
      .slice(0, MAX_TAG_LEN)
      .trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= MAX_TAGS_COUNT) break;
  }
  return out;
}

const STUDY_DOCUMENT_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".pages",
  ".key",
  ".odt",
  ".rtf",
]);

const KNOWN_UNSUPPORTED_EXTENSIONS = new Set([
  ...STUDY_DOCUMENT_EXTENSIONS,
  ".xls",
  ".xlsx",
  ".numbers",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".heic",
  ".heif",
  ".svg",
  ".mp3",
  ".wav",
  ".m4a",
  ".mp4",
  ".mov",
  ".zip",
  ".rar",
  ".7z",
  ".apk",
  ".exe",
  ".dmg",
]);

const GENERIC_TEXT_MIME_ALLOWLIST = new Set([
  "",
  "application/json",
  "text/json",
  "text/csv",
  "text/comma-separated-values",
  "application/csv",
  "application/vnd.ms-excel",
  "text/plain",
  "text/markdown",
  "application/octet-stream",
]);

export function validateImportFileMeta(file: {
  name: string;
  size: number;
  type?: string;
}):
  | { ok: true; extension: ".json" | ".csv" | ".txt" | "auto" }
  | { ok: false; error: string; suggestion: string } {
  const lowerName = file.name.trim().toLowerCase();
  const matchedExt = SUPPORTED_IMPORT_EXTENSIONS.find((ext) =>
    lowerName.endsWith(ext)
  );

  if (file.size <= 0) {
    return {
      ok: false,
      error: "The selected file is empty.",
      suggestion:
        "Choose a file that contains JSON or structured Plain Text reviewer content.",
    };
  }

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    const maxMb = Math.round(MAX_IMPORT_FILE_BYTES / (1024 * 1024));
    return {
      ok: false,
      error: `File size (${sizeMb} MB) exceeds the ${maxMb} MB import limit.`,
      suggestion: `Split large question banks into batches of up to ${MAX_IMPORT_QUESTIONS} questions per import.`,
    };
  }

  if (matchedExt) {
    return { ok: true, extension: matchedExt };
  }

  const dotIdx = lowerName.lastIndexOf(".");
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : "";
  const normalizedMime = (file.type ?? "").trim().toLowerCase();

  // Explicit binary / document extensions always show a clear, actionable message
  if (ext && KNOWN_UNSUPPORTED_EXTENSIONS.has(ext)) {
    const isStudyDoc = STUDY_DOCUMENT_EXTENSIONS.has(ext);
    return {
      ok: false,
      error: `Unsupported file format (${ext}). Folionz Smart Import accepts .json and .txt files.`,
      suggestion: isStudyDoc
        ? "Attach your PDF, slides, or document to ChatGPT, Gemini, or Claude using the Copy AI Prompt tab, then paste or upload the generated JSON or Plain Text here."
        : "Export or save your reviewer as .json or structured .txt and try again.",
    };
  }

  // Mobile providers (iCloud Drive, Android Downloads, Google Drive) sometimes omit
  // file extensions or emit generic MIME types for plain-text/JSON/CSV exports.
  if (
    (!ext || ext === ".md") &&
    (GENERIC_TEXT_MIME_ALLOWLIST.has(normalizedMime) ||
      normalizedMime.startsWith("text/"))
  ) {
    return { ok: true, extension: "auto" };
  }

  return {
    ok: false,
    error: `Unsupported file format (${ext || normalizedMime || "unknown"}). Folionz Smart Import accepts .json and .txt files.`,
    suggestion:
      "Save or export your reviewer as .json or structured .txt, or paste the content directly into the Paste Text tab.",
  };
}

/**
 * Inspects the leading bytes of an uploaded file before full UTF-8 decoding to catch
 * mislabeled binary files (PDF, DOCX/PPTX/ZIP, images, executables) from mobile pickers.
 */
export function inspectUploadedFileBytes(
  bytes: Uint8Array,
  fileName: string
): { ok: true } | { ok: false; error: string; suggestion: string } {
  if (bytes.length === 0) {
    return {
      ok: false,
      error: "The selected file is empty.",
      suggestion: "Select a non-empty .json or .txt reviewer file.",
    };
  }

  // %PDF-
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return {
      ok: false,
      error: `"${fileName}" is a PDF document, not a structured JSON or Plain Text reviewer.`,
      suggestion:
        "Attach this PDF to ChatGPT, Gemini, or Claude with Folionz's Copy AI Prompt, then upload or paste the generated JSON or Plain Text.",
    };
  }

  // ZIP / DOCX / PPTX / XLSX (PK\x03\x04) or OLE2 legacy Office (\xD0\xCF\x11\xE0)
  const isZip =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;
  const isOle2 =
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (isZip || isOle2) {
    return {
      ok: false,
      error: `"${fileName}" appears to be an Office document or archive rather than plain text.`,
      suggestion:
        "Attach documents or slide decks to ChatGPT, Gemini, or Claude with Copy AI Prompt, then import the generated JSON here.",
    };
  }

  // PNG / JPEG / GIF / WebP magic headers
  const isPng =
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isJpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
  const isGif =
    bytes.length >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38;

  if (isPng || isJpeg || isGif) {
    return {
      ok: false,
      error: `"${fileName}" is an image file, not a structured reviewer file.`,
      suggestion:
        "Upload a .json or .txt reviewer file, or share your study image with an external AI using Copy AI Prompt to extract questions.",
    };
  }

  // Reject binary payloads containing NUL bytes (except valid UTF-16 BOM files)
  const hasUtf16Bom =
    bytes.length >= 2 &&
    ((bytes[0] === 0xff && bytes[1] === 0xfe) ||
      (bytes[0] === 0xfe && bytes[1] === 0xff));

  if (!hasUtf16Bom) {
    const sampleLen = Math.min(bytes.length, 4096);
    let suspiciousControl = 0;
    for (let i = 0; i < sampleLen; i += 1) {
      const b = bytes[i]!;
      if (b === 0x00) {
        return {
          ok: false,
          error: `"${fileName}" contains binary data and cannot be parsed as text.`,
          suggestion:
            "Choose a UTF-8 .json or .txt reviewer file.",
        };
      }
      if (b < 0x09 || (b > 0x0d && b < 0x20)) {
        suspiciousControl += 1;
      }
    }
    if (sampleLen > 32 && suspiciousControl / sampleLen > 0.05) {
      return {
        ok: false,
        error: `"${fileName}" does not appear to be readable UTF-8 text.`,
        suggestion: "Export your reviewer as UTF-8 .json or .txt.",
      };
    }
  }

  return { ok: true };
}

// ============================================================================
// SERVER SUBMISSION SCHEMA (EXPLICIT VALIDATION AT PERSISTENCE BOUNDARY)
// ============================================================================

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const universalImportQuestionSubmitSchema = z.object({
  question: z
    .string()
    .transform((v) => sanitizeImportedText(v))
    .pipe(
      z
        .string()
        .min(1, "Question is required")
        .max(
          MAX_QUESTION_TEXT_LEN,
          `Question must be ${MAX_QUESTION_TEXT_LEN} characters or fewer`
        )
    ),
  answer: z
    .string()
    .transform((v) => sanitizeImportedText(v))
    .pipe(
      z
        .string()
        .min(1, "Correct answer is required")
        .max(
          MAX_ANSWER_TEXT_LEN,
          `Answer must be ${MAX_ANSWER_TEXT_LEN} characters or fewer`
        )
    ),
  distractors: z
    .array(
      z
        .string()
        .transform((v) => sanitizeImportedText(v))
        .pipe(
          z
            .string()
            .max(
              MAX_DISTRACTOR_TEXT_LEN,
              `Distractor must be ${MAX_DISTRACTOR_TEXT_LEN} characters or fewer`
            )
        )
    )
    .max(3, "Provide at most 3 distractors")
    .default([]),
  explanation: z
    .string()
    .optional()
    .default("")
    .transform((v) => sanitizeImportedText(v).slice(0, MAX_EXPLANATION_TEXT_LEN)),
  difficulty: z
    .enum(["easy", "medium", "hard", ""])
    .optional()
    .default(""),
  sourceReference: z
    .string()
    .optional()
    .default("")
    .transform((v) => sanitizeImportedSingleLine(v).slice(0, MAX_SOURCE_REF_LEN)),
  tags: z
    .array(z.string())
    .optional()
    .default([])
    .transform((arr) => sanitizeImportedTags(arr)),
  answerType: z
    .string()
    .optional()
    .default("")
    .transform((v) => normalizeImportAnswerType(v)),
  acceptedAnswers: z
    .array(z.string())
    .optional()
    .default([])
    .transform((arr) => sanitizeAcceptedAnswers(arr)),
  sequence: z
    .object({
      items: z.array(z.string()),
      ordered: z.boolean(),
    })
    .nullable()
    .optional()
    .default(null)
    .transform((val) => sanitizeImportSequenceData(val)),
  questionType: z
    .string()
    .optional()
    .default("")
    .transform((v) => normalizeImportQuestionType(v)),
  modifiedTrueOrFalse: z
    .unknown()
    .optional()
    .transform((v) => sanitizeModifiedTrueOrFalseData(v)),
  matchingPairs: z
    .unknown()
    .optional()
    .transform((v) => sanitizeMatchingPairs(v)),
});

export const universalImportSubmitSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("create"),
    clientImportId: z.string().regex(uuidRegex, "Invalid import request ID"),
    subjectMode: z.enum(["existing", "new"]),
    subjectId: z.string().regex(uuidRegex, "Select a subject").optional(),
    newSubjectName: z
      .string()
      .optional()
      .transform((v) => sanitizeImportedSingleLine(v ?? "")),
    topicMode: z.enum(["existing", "new"]),
    topicId: z.string().regex(uuidRegex, "Select a topic").optional(),
    newTopicName: z
      .string()
      .optional()
      .transform((v) => sanitizeImportedSingleLine(v ?? "")),
    title: z
      .string()
      .transform((v) => sanitizeImportedSingleLine(v))
      .pipe(
        z
          .string()
          .min(1, "Reviewer title is required")
          .max(
            MAX_REVIEWER_TITLE_LEN,
            `Reviewer title must be ${MAX_REVIEWER_TITLE_LEN} characters or fewer`
          )
      ),
    description: z
      .string()
      .optional()
      .default("")
      .transform((v) => sanitizeImportedText(v).slice(0, MAX_REVIEWER_DESC_LEN)),
    tags: z
      .array(z.string())
      .optional()
      .default([])
      .transform((arr) => sanitizeImportedTags(arr)),
    questions: z
      .array(universalImportQuestionSubmitSchema)
      .min(1, "Include at least one valid question to import")
      .max(
        MAX_IMPORT_QUESTIONS,
        `Import at most ${MAX_IMPORT_QUESTIONS} questions per batch`
      ),
  }),
  z.object({
    mode: z.literal("append"),
    clientImportId: z.string().regex(uuidRegex, "Invalid import request ID"),
    targetReviewerId: z.string().regex(uuidRegex, "Select an existing reviewer"),
    appendSectionTitle: z
      .string()
      .optional()
      .default("")
      .transform((v) => sanitizeImportedSingleLine(v).slice(0, MAX_REVIEWER_TITLE_LEN)),
    tags: z
      .array(z.string())
      .optional()
      .default([])
      .transform((arr) => sanitizeImportedTags(arr)),
    questions: z
      .array(universalImportQuestionSubmitSchema)
      .min(1, "Include at least one valid question to append")
      .max(
        MAX_IMPORT_QUESTIONS,
        `Import at most ${MAX_IMPORT_QUESTIONS} questions per batch`
      ),
  }),
]);

export type UniversalImportSubmitPayload = z.infer<
  typeof universalImportSubmitSchema
>;
