import { z } from "zod";

// ============================================================================
// UNIVERSAL REVIEWER IMPORT SCHEMA (VERSIONED CONTRACT)
// ============================================================================

export const UNIVERSAL_REVIEWER_SCHEMA_VERSION = "1.0" as const;
export const SUPPORTED_SCHEMA_VERSIONS = [UNIVERSAL_REVIEWER_SCHEMA_VERSION] as const;

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_QUESTIONS = 500;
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
  | "duplicate_in_target";

export interface QuestionIssue {
  severity: "error" | "warning";
  code: QuestionIssueCode;
  field:
    | "question"
    | "answer"
    | "distractors"
    | "explanation"
    | "sourceReference"
    | "duplicate";
  message: string;
  suggestion: string;
  distractorIndex?: number;
}

export type ValidatedQuestionStatus =
  | "valid_mc"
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

export function validateImportFileMeta(file: {
  name: string;
  size: number;
  type?: string;
}): { ok: true; extension: ".json" | ".csv" | ".txt" } | { ok: false; error: string; suggestion: string } {
  const lowerName = file.name.trim().toLowerCase();
  const matchedExt = SUPPORTED_IMPORT_EXTENSIONS.find((ext) =>
    lowerName.endsWith(ext)
  );

  if (!matchedExt) {
    const ext = lowerName.includes(".")
      ? lowerName.slice(lowerName.lastIndexOf("."))
      : "unknown";
    const isStudyDoc = [".pdf", ".doc", ".docx", ".ppt", ".pptx"].includes(ext);
    return {
      ok: false,
      error: `Unsupported file format (${ext}). Folionz Smart Import accepts .json, .csv, and .txt files.`,
      suggestion: isStudyDoc
        ? "Attach your PDF, slides, or document to ChatGPT, Gemini, or Claude using the Copy AI Prompt tab, then paste or upload the generated JSON here."
        : "Export or save your reviewer as .json, .csv, or structured .txt and try again.",
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: "The selected file is empty.",
      suggestion: "Choose a file that contains JSON, CSV, or structured Q&A reviewer content.",
    };
  }

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      ok: false,
      error: `File size (${sizeMb} MB) exceeds the 2 MB import limit.`,
      suggestion:
        "Split large question banks into batches of up to 500 questions per import.",
    };
  }

  return { ok: true, extension: matchedExt };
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
