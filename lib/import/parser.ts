import { parseCsv } from "@/lib/validation/bulk-import";
import {
  MAX_IMPORT_QUESTIONS,
  SUPPORTED_SCHEMA_VERSIONS,
  UNIVERSAL_REVIEWER_SCHEMA_VERSION,
  normalizeDifficulty,
  sanitizeImportedSingleLine,
  sanitizeImportedTags,
  sanitizeImportedText,
  type ImportFormat,
  type ParseImportResult,
  type UniversalQuestionDraft,
  type UniversalReviewerDraft,
} from "@/lib/import/schema";

let draftSeq = 0;

function createDraftId(prefix = "q"): string {
  draftSeq += 1;
  return `${prefix}_${draftSeq}_${Math.random().toString(36).slice(2, 7)}`;
}

function stripBomAndNormalizeNewlines(raw: string): string {
  return raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function titleFromFileName(fileName?: string): string {
  if (!fileName) return "";
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return sanitizeImportedSingleLine(base);
}

/**
 * Extracts a JSON payload from raw text, Markdown code fences (e.g. ```json ... ```),
 * or AI responses with conversational preamble/postamble around a JSON block.
 */
export function extractJsonCandidate(rawText: string): {
  jsonText: string;
  extractedFromFence: boolean;
} | null {
  const normalized = stripBomAndNormalizeNewlines(rawText).trim();
  if (!normalized) return null;

  // 1. Explicit Markdown fenced code block (prefer ```json, fall back to bare ```)
  const fenceRegex = /```(?:json|JSON)?\s*\n?([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(normalized)) !== null) {
    const inner = (match[1] ?? "").trim();
    if (inner.startsWith("{") || inner.startsWith("[")) {
      return { jsonText: inner, extractedFromFence: true };
    }
  }

  // 2. Direct JSON object or array
  if (normalized.startsWith("{") || normalized.startsWith("[")) {
    return { jsonText: normalized, extractedFromFence: false };
  }

  // 3. AI preamble followed by a balanced top-level JSON object/array
  const firstBrace = normalized.indexOf("{");
  const firstBracket = normalized.indexOf("[");
  const startIdx =
    firstBrace === -1
      ? firstBracket
      : firstBracket === -1
        ? firstBrace
        : Math.min(firstBrace, firstBracket);

  if (startIdx >= 0) {
    const openChar = normalized[startIdx];
    const closeChar = openChar === "{" ? "}" : "]";
    const lastIdx = normalized.lastIndexOf(closeChar);
    if (lastIdx > startIdx) {
      const candidate = normalized.slice(startIdx, lastIdx + 1).trim();
      if (
        candidate.includes('"question"') ||
        candidate.includes('"questions"') ||
        candidate.includes('"schemaVersion"') ||
        candidate.includes('"schema_version"') ||
        candidate.includes('"answer"')
      ) {
        return { jsonText: candidate, extractedFromFence: true };
      }
    }
  }

  return null;
}

function looksLikeCsv(text: string): boolean {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return false;
  const first = lines[0]!.toLowerCase();
  if (!first.includes(",")) return false;
  return (
    first.includes("question") ||
    first.includes("prompt") ||
    first.includes("front") ||
    first.includes("answer_json")
  );
}

/**
 * Extracts CSV content from raw CSV or Markdown code fences (e.g. ```csv ... ```).
 * Supports partial head slices during fast format detection when `allowUnclosedFence` is true.
 */
export function extractCsvCandidate(
  rawText: string,
  allowUnclosedFence = false
): {
  csvText: string;
  extractedFromFence: boolean;
} | null {
  const normalized = stripBomAndNormalizeNewlines(rawText).trim();
  if (!normalized) return null;

  // 1. Explicit ```csv ... ``` fenced block
  const csvFenceRegex = /```(?:csv|CSV)\s*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = csvFenceRegex.exec(normalized)) !== null) {
    const inner = (match[1] ?? "").trim();
    if (looksLikeCsv(inner)) {
      return { csvText: inner, extractedFromFence: true };
    }
  }

  // 2. Bare ``` ... ``` fenced block whose inner text looks like Folionz CSV
  const bareFenceRegex = /```\s*\n([\s\S]*?)```/g;
  while ((match = bareFenceRegex.exec(normalized)) !== null) {
    const inner = (match[1] ?? "").trim();
    if (looksLikeCsv(inner)) {
      return { csvText: inner, extractedFromFence: true };
    }
  }

  // 3. Fast head-window detection for large fenced CSV where closing ``` is past 16KB
  if (allowUnclosedFence) {
    const openCsvMatch = normalized.match(/```(?:csv|CSV)?\s*\n([\s\S]+)/);
    if (openCsvMatch?.[1]) {
      const inner = openCsvMatch[1].trim();
      if (looksLikeCsv(inner)) {
        return { csvText: inner, extractedFromFence: true };
      }
    }
  }

  // 4. Direct raw CSV
  if (looksLikeCsv(normalized)) {
    return { csvText: normalized, extractedFromFence: false };
  }

  return null;
}

export function detectImportFormat(
  rawText: string,
  fileName?: string
): ImportFormat {
  // Inspect only a bounded leading slice so live detection while typing/pasting
  // multi-megabyte files on mobile remains O(1) with zero input lag.
  const head = stripBomAndNormalizeNewlines(rawText.slice(0, 16_384)).trim();
  const ext = fileName?.trim().toLowerCase() ?? "";

  if (!head) {
    if (ext.endsWith(".json")) return "json";
    if (ext.endsWith(".csv")) return "csv";
    if (ext.endsWith(".txt")) return "text";
    return "unknown";
  }

  if (ext.endsWith(".json")) return "json";
  if (ext.endsWith(".csv")) return "csv";

  // Check fenced JSON or direct JSON start within the fast head window
  if (
    head.startsWith("{") ||
    head.startsWith("[") ||
    /```(?:json|JSON)?\s*\n?\s*[{[]/.test(head)
  ) {
    return "json";
  }

  if (extractCsvCandidate(head, true)) return "csv";

  const jsonCandidate = extractJsonCandidate(head);
  if (jsonCandidate) return "json";

  return "text";
}

function extractStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === "string") return sanitizeImportedText(item);
        if (item && typeof item === "object" && typeof (item as { text?: unknown }).text === "string") {
          return sanitizeImportedText((item as { text: string }).text);
        }
        return "";
      })
      .filter((s) => s.length > 0);
  }
  if (typeof raw === "string" && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return extractStringArray(parsed);
      } catch {
        // Fall through to delimiter split
      }
    }
    const delimiter = trimmed.includes("|") ? "|" : trimmed.includes(";") ? ";" : null;
    if (delimiter) {
      return trimmed
        .split(delimiter)
        .map((part) => sanitizeImportedText(part))
        .filter((s) => s.length > 0);
    }
    return [sanitizeImportedText(trimmed)].filter(Boolean);
  }
  return [];
}

function normalizeJsonQuestionObject(
  rawItem: unknown,
  sourceIndex: number
): UniversalQuestionDraft {
  const base: UniversalQuestionDraft = {
    draftId: createDraftId("json"),
    sourceIndex,
    question: "",
    answer: "",
    distractors: [],
    explanation: "",
    difficulty: "",
    sourceReference: "",
    tags: [],
  };

  if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
    return base;
  }

  const obj = rawItem as Record<string, unknown>;

  const question = sanitizeImportedText(
    obj.question ?? obj.prompt ?? obj.front ?? ""
  );
  const explanation = sanitizeImportedText(
    obj.explanation ?? obj.rationale ?? obj.notes ?? ""
  );
  const difficulty = normalizeDifficulty(obj.difficulty ?? obj.level);
  const sourceReference = sanitizeImportedSingleLine(
    obj.sourceReference ?? obj.source_reference ?? obj.source ?? obj.reference ?? ""
  );
  const tags = sanitizeImportedTags(obj.tags);

  // Support legacy Folionz native question objects (`type` + `choices` + `answer: { ... }`)
  if (obj.answer && typeof obj.answer === "object" && !Array.isArray(obj.answer)) {
    const ansObj = obj.answer as Record<string, unknown>;
    const legacyType = typeof obj.type === "string" ? obj.type : "";

    if (legacyType === "multiple_choice" && Array.isArray(obj.choices)) {
      const correctChoiceId =
        typeof ansObj.correctChoiceId === "string" ? ansObj.correctChoiceId : "";
      let resolvedAnswer = "";
      const distractors: string[] = [];
      for (const ch of obj.choices) {
        if (!ch || typeof ch !== "object") continue;
        const c = ch as Record<string, unknown>;
        const text = sanitizeImportedText(c.text);
        if (!text) continue;
        if (String(c.id ?? "") === correctChoiceId) {
          resolvedAnswer = text;
        } else {
          distractors.push(text);
        }
      }
      return {
        ...base,
        question,
        answer: resolvedAnswer,
        distractors,
        explanation,
        difficulty,
        sourceReference,
        tags,
      };
    }

    if (legacyType === "identification" && Array.isArray(ansObj.acceptedAnswers)) {
      const first = ansObj.acceptedAnswers.find(
        (v): v is string => typeof v === "string" && v.trim().length > 0
      );
      return {
        ...base,
        question,
        answer: sanitizeImportedText(first ?? ""),
        explanation,
        difficulty,
        sourceReference,
        tags,
      };
    }

    if (legacyType === "true_or_false" && typeof ansObj.correct === "boolean") {
      return {
        ...base,
        question,
        answer: ansObj.correct ? "True" : "False",
        explanation,
        difficulty,
        sourceReference,
        tags,
      };
    }

    if (legacyType === "flashcard_basic" && typeof ansObj.backText === "string") {
      return {
        ...base,
        question,
        answer: sanitizeImportedText(ansObj.backText),
        explanation,
        difficulty,
        sourceReference,
        tags,
      };
    }
  }

  // Universal schema question object
  let answer = sanitizeImportedText(
    obj.answer ?? obj.correctAnswer ?? obj.correct_answer ?? obj.back ?? ""
  );
  let distractors = extractStringArray(
    obj.distractors ?? obj.wrongAnswers ?? obj.wrong_answers ?? obj.incorrectAnswers
  );

  // Also support AI outputs that returned `options`/`choices` array + `answer` (letter or text)
  if (distractors.length === 0 && Array.isArray(obj.options ?? obj.choices)) {
    const rawOptions = (obj.options ?? obj.choices) as unknown[];
    const parsedOptions = rawOptions
      .map((opt, idx) => {
        if (typeof opt === "string") {
          const cleaned = sanitizeImportedText(opt).replace(/^[A-Ha-h][).:-]\s+/, "");
          return { letter: String.fromCharCode(65 + idx), text: cleaned };
        }
        if (opt && typeof opt === "object") {
          const rec = opt as Record<string, unknown>;
          return {
            letter: String(rec.id ?? String.fromCharCode(65 + idx)).trim().toUpperCase(),
            text: sanitizeImportedText(rec.text ?? rec.label ?? ""),
          };
        }
        return null;
      })
      .filter((x): x is { letter: string; text: string } => Boolean(x && x.text));

    if (parsedOptions.length >= 2 && answer) {
      const letterMatch = answer.match(/^([A-Ha-h])(?:[).:\s-]+(.*))?$/);
      let matchedIndex = -1;

      if (letterMatch) {
        const targetLetter = letterMatch[1]!.toUpperCase();
        matchedIndex = parsedOptions.findIndex((o) => o.letter === targetLetter);
        if (matchedIndex >= 0) {
          answer = parsedOptions[matchedIndex]!.text;
        }
      }
      if (matchedIndex === -1) {
        const lowerAns = answer.toLowerCase();
        matchedIndex = parsedOptions.findIndex(
          (o) => o.text.toLowerCase() === lowerAns
        );
      }

      if (matchedIndex >= 0) {
        distractors = parsedOptions
          .filter((_, idx) => idx !== matchedIndex)
          .map((o) => o.text);
      }
    }
  }

  return {
    ...base,
    question,
    answer,
    distractors,
    explanation,
    difficulty,
    sourceReference,
    tags,
  };
}

function parseJsonImport(rawText: string, fileName?: string): ParseImportResult {
  const candidate = extractJsonCandidate(rawText);
  if (!candidate) {
    return {
      ok: false,
      detectedFormat: "json",
      schemaVersionDetected: null,
      draft: null,
      parseError: "No valid JSON block was found in the provided input.",
      parseSuggestion:
        "Paste valid Folionz JSON (raw or inside ```json ... ``` fences) or structured Plain Text.",
      parseWarnings: [],
    };
  }

  const warnings: string[] = [];
  if (candidate.extractedFromFence) {
    warnings.push("Extracted JSON cleanly from surrounding Markdown or AI notes.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate.jsonText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Syntax error";
    return {
      ok: false,
      detectedFormat: "json",
      schemaVersionDetected: null,
      draft: null,
      parseError: `Malformed JSON: ${detail}`,
      parseSuggestion:
        "Check for missing commas, trailing commas, unescaped quotes, or truncated AI output. Ask the AI to re-output complete valid JSON.",
      parseWarnings: warnings,
    };
  }

  // Case 1: Universal Reviewer object (`{ schemaVersion, title, questions: [...] }`)
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const root = parsed as Record<string, unknown>;
    const rawVersion = root.schemaVersion ?? root.schema_version;

    if (rawVersion !== undefined && rawVersion !== null) {
      const versionStr = String(rawVersion).trim();
      if (
        !(SUPPORTED_SCHEMA_VERSIONS as readonly string[]).includes(versionStr)
      ) {
        return {
          ok: false,
          detectedFormat: "json",
          schemaVersionDetected: versionStr,
          draft: null,
          parseError: `Unsupported schema version "${versionStr}". Supported versions: ${SUPPORTED_SCHEMA_VERSIONS.join(", ")}.`,
          parseSuggestion: `Set "schemaVersion": "${UNIVERSAL_REVIEWER_SCHEMA_VERSION}" and follow the Folionz v${UNIVERSAL_REVIEWER_SCHEMA_VERSION} schema.`,
          parseWarnings: warnings,
        };
      }
    } else {
      warnings.push(
        `No "schemaVersion" field was present; normalized automatically to v${UNIVERSAL_REVIEWER_SCHEMA_VERSION}.`
      );
    }

    const rawQuestions = root.questions ?? root.items ?? root.cards;
    if (!Array.isArray(rawQuestions)) {
      return {
        ok: false,
        detectedFormat: "json",
        schemaVersionDetected:
          rawVersion !== undefined ? String(rawVersion).trim() : null,
        draft: null,
        parseError: 'JSON object is missing a "questions" array.',
        parseSuggestion:
          'Wrap your question objects inside `"questions": [ { "question": "...", "answer": "...", "distractors": [...] } ]`.',
        parseWarnings: warnings,
      };
    }

    if (rawQuestions.length === 0) {
      return {
        ok: false,
        detectedFormat: "json",
        schemaVersionDetected:
          rawVersion !== undefined ? String(rawVersion).trim() : null,
        draft: null,
        parseError: 'The "questions" array is empty.',
        parseSuggestion: "Add at least one question object before importing.",
        parseWarnings: warnings,
      };
    }

    if (rawQuestions.length > MAX_IMPORT_QUESTIONS) {
      warnings.push(
        `Detected ${rawQuestions.length} questions — maximum ${MAX_IMPORT_QUESTIONS} questions can be imported in a single batch. Remove excess items or split into two imports.`
      );
    }

    const questions = rawQuestions.map((item, idx) =>
      normalizeJsonQuestionObject(item, idx + 1)
    );

    const draft: UniversalReviewerDraft = {
      schemaVersion: UNIVERSAL_REVIEWER_SCHEMA_VERSION,
      title:
        sanitizeImportedSingleLine(root.title ?? root.name ?? "") ||
        titleFromFileName(fileName),
      description: sanitizeImportedText(root.description ?? root.summary ?? ""),
      subject: sanitizeImportedSingleLine(root.subject ?? root.course ?? ""),
      tags: sanitizeImportedTags(root.tags),
      questions,
    };

    return {
      ok: true,
      detectedFormat: "json",
      schemaVersionDetected:
        rawVersion !== undefined
          ? String(rawVersion).trim()
          : UNIVERSAL_REVIEWER_SCHEMA_VERSION,
      draft,
      parseError: null,
      parseSuggestion: null,
      parseWarnings: warnings,
    };
  }

  // Case 2: Raw JSON array of questions
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return {
        ok: false,
        detectedFormat: "json",
        schemaVersionDetected: null,
        draft: null,
        parseError: "The JSON array is empty.",
        parseSuggestion: "Include at least one question object in the JSON array.",
        parseWarnings: warnings,
      };
    }

    warnings.push(
      "Imported from a bare JSON question array. Add a reviewer title and optional subject in the preview below."
    );
    if (parsed.length > MAX_IMPORT_QUESTIONS) {
      warnings.push(
        `Detected ${parsed.length} questions — maximum ${MAX_IMPORT_QUESTIONS} questions can be imported per batch.`
      );
    }

    const questions = parsed.map((item, idx) =>
      normalizeJsonQuestionObject(item, idx + 1)
    );

    return {
      ok: true,
      detectedFormat: "json",
      schemaVersionDetected: UNIVERSAL_REVIEWER_SCHEMA_VERSION,
      draft: {
        schemaVersion: UNIVERSAL_REVIEWER_SCHEMA_VERSION,
        title: titleFromFileName(fileName),
        description: "",
        subject: "",
        tags: [],
        questions,
      },
      parseError: null,
      parseSuggestion: null,
      parseWarnings: warnings,
    };
  }

  return {
    ok: false,
    detectedFormat: "json",
    schemaVersionDetected: null,
    draft: null,
    parseError: "JSON root must be a reviewer object or an array of questions.",
    parseSuggestion:
      'Use `{ "schemaVersion": "1.0", "title": "...", "questions": [...] }` as the top-level JSON structure.',
    parseWarnings: warnings,
  };
}

function parseCsvImport(rawText: string, fileName?: string): ParseImportResult {
  const normalizedRaw = stripBomAndNormalizeNewlines(rawText);
  const csvCandidate = extractCsvCandidate(normalizedRaw);
  const normalized = csvCandidate ? csvCandidate.csvText : normalizedRaw;
  const extractedFromFence = csvCandidate?.extractedFromFence ?? false;
  const table = parseCsv(normalized);
  if (table.length < 2) {
    return {
      ok: false,
      detectedFormat: "csv",
      schemaVersionDetected: null,
      draft: null,
      parseError: "CSV must include a header row and at least one question row.",
      parseSuggestion:
        "Use columns such as: question,answer,distractor_1,distractor_2,distractor_3,explanation,difficulty,source_reference",
      parseWarnings: [],
    };
  }

  const headers = table[0]!.map((h) =>
    h.trim().toLowerCase().replace(/[\s-]+/g, "_")
  );
  const findCol = (...aliases: string[]) => {
    for (const alias of aliases) {
      const idx = headers.indexOf(alias);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const qIdx = findCol("question", "prompt", "front", "stem");
  const ansIdx = findCol(
    "answer",
    "correct_answer",
    "back",
    "correct",
    "correct_option"
  );
  const legacyAnswerJsonIdx = findCol("answer_json");
  const legacyChoicesJsonIdx = findCol("choices_json");
  const legacyTypeIdx = findCol("type");

  if (qIdx === -1 || (ansIdx === -1 && legacyAnswerJsonIdx === -1)) {
    return {
      ok: false,
      detectedFormat: "csv",
      schemaVersionDetected: null,
      draft: null,
      parseError:
        'CSV headers must include at least "question" and "answer" columns.',
      parseSuggestion:
        "Recommended CSV header: question,answer,distractor_1,distractor_2,distractor_3,explanation,difficulty,source_reference",
      parseWarnings: [],
    };
  }

  const d1Idx = findCol("distractor_1", "distractor1", "wrong_1", "wrong1");
  const d2Idx = findCol("distractor_2", "distractor2", "wrong_2", "wrong2");
  const d3Idx = findCol("distractor_3", "distractor3", "wrong_3", "wrong3");
  const dAllIdx = findCol("distractors", "wrong_answers", "incorrect_answers");
  const optAIdx = findCol("option_a", "choice_a", "a");
  const optBIdx = findCol("option_b", "choice_b", "b");
  const optCIdx = findCol("option_c", "choice_c", "c");
  const optDIdx = findCol("option_d", "choice_d", "d");

  const expIdx = findCol("explanation", "rationale", "notes");
  const diffIdx = findCol("difficulty", "level");
  const srcIdx = findCol("source_reference", "source", "reference");
  const tagsIdx = findCol("tags", "tag");
  const titleIdx = findCol("title", "reviewer_title");
  const subjectIdx = findCol("subject", "course");
  const descIdx = findCol("description", "summary");

  let detectedTitle = "";
  let detectedSubject = "";
  let detectedDesc = "";
  const allTags = new Set<string>();
  const questions: UniversalQuestionDraft[] = [];

  for (let rowIdx = 1; rowIdx < table.length; rowIdx += 1) {
    const cells = table[rowIdx]!;
    const getCell = (idx: number) => (idx >= 0 ? cells[idx] ?? "" : "");

    if (!detectedTitle && titleIdx >= 0) {
      detectedTitle = sanitizeImportedSingleLine(getCell(titleIdx));
    }
    if (!detectedSubject && subjectIdx >= 0) {
      detectedSubject = sanitizeImportedSingleLine(getCell(subjectIdx));
    }
    if (!detectedDesc && descIdx >= 0) {
      detectedDesc = sanitizeImportedText(getCell(descIdx));
    }

    const rowTags = sanitizeImportedTags(getCell(tagsIdx));
    for (const tag of rowTags) allTags.add(tag);

    // Legacy Folionz CSV support (`type,question,choices_json,answer_json,explanation`)
    if (legacyAnswerJsonIdx >= 0 && ansIdx === -1) {
      let parsedChoices: unknown = null;
      let parsedAnswer: unknown = null;
      try {
        const rawC = getCell(legacyChoicesJsonIdx).trim();
        parsedChoices = rawC ? JSON.parse(rawC) : null;
      } catch {
        parsedChoices = null;
      }
      try {
        const rawA = getCell(legacyAnswerJsonIdx).trim();
        parsedAnswer = rawA ? JSON.parse(rawA) : null;
      } catch {
        parsedAnswer = null;
      }
      questions.push(
        normalizeJsonQuestionObject(
          {
            type: getCell(legacyTypeIdx).trim(),
            question: getCell(qIdx),
            choices: parsedChoices,
            answer: parsedAnswer,
            explanation: getCell(expIdx),
            difficulty: getCell(diffIdx),
            sourceReference: getCell(srcIdx),
            tags: rowTags,
          },
          rowIdx
        )
      );
      continue;
    }

    const question = sanitizeImportedText(getCell(qIdx));
    let answer = sanitizeImportedText(getCell(ansIdx));
    let distractors: string[] = [];

    if (d1Idx >= 0 || d2Idx >= 0 || d3Idx >= 0) {
      distractors = [d1Idx, d2Idx, d3Idx]
        .filter((i) => i >= 0)
        .map((i) => sanitizeImportedText(getCell(i)))
        .filter(Boolean);
    } else if (dAllIdx >= 0) {
      distractors = extractStringArray(getCell(dAllIdx));
    } else if (optAIdx >= 0 && optBIdx >= 0) {
      const opts = [
        { letter: "A", text: sanitizeImportedText(getCell(optAIdx)) },
        { letter: "B", text: sanitizeImportedText(getCell(optBIdx)) },
        { letter: "C", text: sanitizeImportedText(getCell(optCIdx)) },
        { letter: "D", text: sanitizeImportedText(getCell(optDIdx)) },
      ].filter((o) => o.text.length > 0);

      const letterMatch = answer.match(/^([A-Da-d])(?:[).:\s-]+.*)?$/);
      let matchedIdx = -1;
      if (letterMatch) {
        matchedIdx = opts.findIndex(
          (o) => o.letter === letterMatch[1]!.toUpperCase()
        );
        if (matchedIdx >= 0) answer = opts[matchedIdx]!.text;
      } else {
        matchedIdx = opts.findIndex(
          (o) => o.text.toLowerCase() === answer.toLowerCase()
        );
      }
      if (matchedIdx >= 0) {
        distractors = opts.filter((_, i) => i !== matchedIdx).map((o) => o.text);
      }
    }

    questions.push({
      draftId: createDraftId("csv"),
      sourceIndex: rowIdx,
      question,
      answer,
      distractors,
      explanation: sanitizeImportedText(getCell(expIdx)),
      difficulty: normalizeDifficulty(getCell(diffIdx)),
      sourceReference: sanitizeImportedSingleLine(getCell(srcIdx)),
      tags: rowTags,
    });
  }

  const warnings: string[] = [];
  if (extractedFromFence) {
    warnings.push("Extracted CSV cleanly from surrounding Markdown code block.");
  }
  if (questions.length > MAX_IMPORT_QUESTIONS) {
    warnings.push(
      `Detected ${questions.length} rows — maximum ${MAX_IMPORT_QUESTIONS} questions can be imported per batch.`
    );
  }

  return {
    ok: true,
    detectedFormat: "csv",
    schemaVersionDetected: null,
    draft: {
      schemaVersion: UNIVERSAL_REVIEWER_SCHEMA_VERSION,
      title: detectedTitle || titleFromFileName(fileName),
      description: detectedDesc,
      subject: detectedSubject,
      tags: Array.from(allTags).slice(0, 10),
      questions,
    },
    parseError: null,
    parseSuggestion: null,
    parseWarnings: warnings,
  };
}

// ============================================================================
// STRUCTURED TEXT PARSER (HONEST, DETERMINISTIC — NEVER INVENTS ANSWERS)
// ============================================================================

const HEADER_TITLE_RE = /^(?:\*{0,2})title(?:\*{0,2})\s*:\s*(.+)$/i;
const HEADER_SUBJECT_RE = /^(?:\*{0,2})(?:subject|course)(?:\*{0,2})\s*:\s*(.+)$/i;
const HEADER_DESC_RE = /^(?:\*{0,2})(?:description|summary)(?:\*{0,2})\s*:\s*(.+)$/i;
const HEADER_TAGS_RE = /^(?:\*{0,2})tags?(?:\*{0,2})\s*:\s*(.+)$/i;

const QUESTION_START_RE =
  /^(?:(?:#{1,4}\s+)?(?:\*{0,2})(?:(?:question|q)\s*\d*\s*[:.)-]|\d+\s*[.):])\s*(?:\*{0,2}))(.*)$/i;
const OPTION_LINE_RE =
  /^(?:[-*•]\s*)?(\*?)\s*(?:\*{0,2})([A-Ha-h])(?:\*{0,2})\s*[).:-]\s+(.+)$/;
const ANSWER_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:correct\s+answer|answer|ans|key|a)(?:\*{0,2})\s*:\s*(.*)$/i;
const EXPLANATION_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:explanation|rationale|note|notes|why)(?:\*{0,2})\s*:\s*(.*)$/i;
const DIFFICULTY_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:difficulty|level)(?:\*{0,2})\s*:\s*(.*)$/i;
const SOURCE_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:source(?:\s+reference)?|reference|ref)(?:\*{0,2})\s*:\s*(.*)$/i;

interface MutableTextBlock {
  questionLines: string[];
  options: Array<{ letter: string; text: string; starred: boolean }>;
  answerLines: string[];
  explanationLines: string[];
  difficulty: string;
  sourceReference: string;
  activeField: "question" | "option" | "answer" | "explanation";
}

function finalizeTextBlock(
  block: MutableTextBlock,
  sourceIndex: number
): UniversalQuestionDraft {
  const question = sanitizeImportedText(block.questionLines.join("\n"));
  const rawAnswer = sanitizeImportedText(block.answerLines.join("\n"));
  const explanation = sanitizeImportedText(block.explanationLines.join("\n"));
  const difficulty = normalizeDifficulty(block.difficulty);
  const sourceReference = sanitizeImportedSingleLine(block.sourceReference);

  let resolvedAnswer = rawAnswer;
  let distractors: string[] = [];

  if (block.options.length > 0) {
    const cleanOptions = block.options
      .map((opt) => ({
        letter: opt.letter.toUpperCase(),
        text: sanitizeImportedText(opt.text),
        starred: opt.starred,
      }))
      .filter((o) => o.text.length > 0);

    let matchedIdx = -1;

    // 1. Explicit Answer line matching option letter (e.g., "B", "B)", "B) Mitochondrion")
    if (rawAnswer) {
      const letterMatch = rawAnswer.match(
        /^(?:option\s+)?([A-Ha-h])(?:\s*[).:-]\s*(.*))?$/i
      );
      if (letterMatch) {
        const targetLetter = letterMatch[1]!.toUpperCase();
        matchedIdx = cleanOptions.findIndex((o) => o.letter === targetLetter);
        if (matchedIdx >= 0) {
          resolvedAnswer = cleanOptions[matchedIdx]!.text;
        }
      }
      // 2. Exact case-insensitive text match with an option
      if (matchedIdx === -1) {
        const lowerAns = rawAnswer.toLowerCase();
        matchedIdx = cleanOptions.findIndex(
          (o) => o.text.toLowerCase() === lowerAns
        );
        if (matchedIdx >= 0) {
          resolvedAnswer = cleanOptions[matchedIdx]!.text;
        }
      }
    }

    // 3. Starred option marker (e.g., "*B) Mitochondrion") when explicit Answer line absent
    if (matchedIdx === -1 && !rawAnswer) {
      const starredIndices = cleanOptions
        .map((o, idx) => (o.starred ? idx : -1))
        .filter((idx) => idx >= 0);
      if (starredIndices.length === 1) {
        matchedIdx = starredIndices[0]!;
        resolvedAnswer = cleanOptions[matchedIdx]!.text;
      }
    }

    if (matchedIdx >= 0) {
      distractors = cleanOptions
        .filter((_, idx) => idx !== matchedIdx)
        .map((o) => o.text);
    } else if (rawAnswer) {
      // Explicit answer did not match any option text; preserve options as distractors
      // so the validator surfaces any mismatch clearly instead of silently dropping data.
      distractors = cleanOptions.map((o) => o.text);
    } else {
      // Missing answer — NEVER invent or pick a random option!
      distractors = cleanOptions.map((o) => o.text);
      resolvedAnswer = "";
    }
  }

  return {
    draftId: createDraftId("txt"),
    sourceIndex,
    question,
    answer: resolvedAnswer,
    distractors,
    explanation,
    difficulty,
    sourceReference,
    tags: [],
  };
}

function unwrapStructuredTextFence(normalized: string): string {
  const trimmed = normalized.trim();
  // Exact single fenced code block wrapping the entire text reviewer
  const exactFence = trimmed.match(
    /^```(?:text|txt|plain|plaintext|markdown|md)?\s*\n([\s\S]*?)\n?```$/i
  );
  if (exactFence?.[1]) {
    return exactFence[1].trim();
  }
  // Fenced text block embedded inside short AI intro/outro commentary
  const embeddedFence = trimmed.match(
    /```(?:text|txt|plain|plaintext|markdown|md)?\s*\n([\s\S]*?)```/i
  );
  if (
    embeddedFence?.[1] &&
    /(?:answer|ans|key)\s*:/i.test(embeddedFence[1])
  ) {
    return embeddedFence[1].trim();
  }
  return normalized;
}

function parseStructuredTextImport(
  rawText: string,
  fileName?: string
): ParseImportResult {
  const normalized = unwrapStructuredTextFence(stripBomAndNormalizeNewlines(rawText));
  const lines = normalized.split("\n");

  let title = "";
  let subject = "";
  let description = "";
  let tags: string[] = [];

  const blocks: MutableTextBlock[] = [];
  let current: MutableTextBlock | null = null;
  let seenAnyQuestion = false;

  const pushCurrent = () => {
    if (!current) return;
    const hasContent =
      current.questionLines.some((l) => l.trim().length > 0) ||
      current.answerLines.some((l) => l.trim().length > 0) ||
      current.options.length > 0;
    if (hasContent) {
      blocks.push(current);
    }
    current = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]!;
    const trimmed = rawLine.trim();

    if (!trimmed) {
      // Blank line terminates continuation into answer/explanation cleanly
      continue;
    }

    // Top-of-file metadata before first question
    if (!seenAnyQuestion) {
      const tMatch = trimmed.match(HEADER_TITLE_RE);
      if (tMatch?.[1]) {
        title = sanitizeImportedSingleLine(tMatch[1]);
        continue;
      }
      const sMatch = trimmed.match(HEADER_SUBJECT_RE);
      if (sMatch?.[1]) {
        subject = sanitizeImportedSingleLine(sMatch[1]);
        continue;
      }
      const dMatch = trimmed.match(HEADER_DESC_RE);
      if (dMatch?.[1]) {
        description = sanitizeImportedText(dMatch[1]);
        continue;
      }
      const tagMatch = trimmed.match(HEADER_TAGS_RE);
      if (tagMatch?.[1]) {
        tags = sanitizeImportedTags(tagMatch[1]);
        continue;
      }
    }

    // Check explicit field markers inside an active question first
    if (current) {
      const ansMatch = trimmed.match(ANSWER_LINE_RE);
      if (ansMatch) {
        current.activeField = "answer";
        const val = (ansMatch[1] ?? "").trim();
        if (val) current.answerLines.push(val);
        continue;
      }

      const expMatch = trimmed.match(EXPLANATION_LINE_RE);
      if (expMatch) {
        current.activeField = "explanation";
        const val = (expMatch[1] ?? "").trim();
        if (val) current.explanationLines.push(val);
        continue;
      }

      const diffMatch = trimmed.match(DIFFICULTY_LINE_RE);
      if (diffMatch) {
        current.difficulty = (diffMatch[1] ?? "").trim();
        continue;
      }

      const srcMatch = trimmed.match(SOURCE_LINE_RE);
      if (srcMatch) {
        current.sourceReference = (srcMatch[1] ?? "").trim();
        continue;
      }

      // Check multiple-choice option lines (only before answer/explanation starts)
      if (current.activeField === "question" || current.activeField === "option") {
        const optMatch = trimmed.match(OPTION_LINE_RE);
        if (optMatch && optMatch[2] && optMatch[3]) {
          // Guard against "A: ..." which is Answer, already matched above
          current.options.push({
            starred: optMatch[1] === "*",
            letter: optMatch[2].toUpperCase(),
            text: optMatch[3].trim(),
          });
          current.activeField = "option";
          continue;
        }
      }
    }

    // Check new numbered or Q-labeled question start
    const qStart = trimmed.match(QUESTION_START_RE);
    if (qStart) {
      // Avoid splitting a single question if "1." appeared inside an explanation list right after "Explanation:"
      const startText = (qStart[1] ?? "").trim();
      const isExplicitQPrefix = /^(?:#{1,4}\s+)?(?:\*{0,2})(?:question|q)\s*\d*\s*[:.)-]/i.test(
        trimmed
      );
      if (
        !current ||
        isExplicitQPrefix ||
        current.answerLines.length > 0 ||
        current.options.length > 0 ||
        (lines[i - 1]?.trim() === "" && current.questionLines.length > 0)
      ) {
        pushCurrent();
        seenAnyQuestion = true;
        current = {
          questionLines: startText ? [startText] : [],
          options: [],
          answerLines: [],
          explanationLines: [],
          difficulty: "",
          sourceReference: "",
          activeField: "question",
        };
        continue;
      }
    }

    // Handle bare "Question ...?" followed later by "Answer: ..." without numbering
    if (!current) {
      // Ignore horizontal rule dividers (---, ===)
      if (/^[-=*_]{3,}$/.test(trimmed)) continue;
      // Ignore top markdown heading if no title yet and followed by numbered questions
      const h1 = trimmed.match(/^#\s+(.+)$/);
      if (h1?.[1] && !title && !seenAnyQuestion) {
        title = sanitizeImportedSingleLine(h1[1]);
        continue;
      }
      seenAnyQuestion = true;
      current = {
        questionLines: [trimmed],
        options: [],
        answerLines: [],
        explanationLines: [],
        difficulty: "",
        sourceReference: "",
        activeField: "question",
      };
      continue;
    }

    // Continuation lines for multiline questions, options, answers, or explanations
    if (/^[-=*_]{3,}$/.test(trimmed)) {
      pushCurrent();
      continue;
    }

    if (current.activeField === "question") {
      current.questionLines.push(trimmed);
    } else if (current.activeField === "option" && current.options.length > 0) {
      const lastOpt = current.options[current.options.length - 1]!;
      lastOpt.text = `${lastOpt.text} ${trimmed}`.trim();
    } else if (current.activeField === "answer") {
      current.answerLines.push(trimmed);
    } else if (current.activeField === "explanation") {
      current.explanationLines.push(trimmed);
    }
  }

  pushCurrent();

  // Require at least one block with a clear Q&A structure (answer line, options, or explicit numbering)
  const hasStructuredSignal = blocks.some(
    (b) => b.answerLines.length > 0 || b.options.length >= 2
  );

  if (blocks.length === 0 || !hasStructuredSignal) {
    return {
      ok: false,
      detectedFormat: "text",
      schemaVersionDetected: null,
      draft: null,
      parseError:
        "Could not detect structured questions and answers in this text.",
      parseSuggestion:
        'Use numbered questions with explicit "Answer:" lines (and optional A)–D) choices), or use the Copy AI Prompt generator to get clean Folionz JSON.',
      parseWarnings: [],
    };
  }

  const questions = blocks.map((block, idx) => finalizeTextBlock(block, idx + 1));
  const warnings: string[] = [];
  if (questions.length > MAX_IMPORT_QUESTIONS) {
    warnings.push(
      `Detected ${questions.length} questions — maximum ${MAX_IMPORT_QUESTIONS} questions can be imported per batch.`
    );
  }

  return {
    ok: true,
    detectedFormat: "text",
    schemaVersionDetected: null,
    draft: {
      schemaVersion: UNIVERSAL_REVIEWER_SCHEMA_VERSION,
      title: title || titleFromFileName(fileName),
      description,
      subject,
      tags,
      questions,
    },
    parseError: null,
    parseSuggestion: null,
    parseWarnings: warnings,
  };
}

/**
 * Primary universal parser entry point shared by Upload File and Paste Text.
 * Never invents missing answers or distractors and never silently discards items.
 */
export function parseUniversalImport(
  rawText: string,
  options?: {
    fileName?: string;
    preferredFormat?: ImportFormat;
  }
): ParseImportResult {
  const trimmed = stripBomAndNormalizeNewlines(rawText).trim();
  if (!trimmed) {
    return {
      ok: false,
      detectedFormat: "unknown",
      schemaVersionDetected: null,
      draft: null,
      parseError: "No content to parse yet.",
      parseSuggestion:
        "Upload a .json or .txt file, or paste AI-generated JSON or Plain Text reviewer content.",
      parseWarnings: [],
    };
  }

  const format =
    options?.preferredFormat && options.preferredFormat !== "unknown"
      ? options.preferredFormat
      : detectImportFormat(trimmed, options?.fileName);

  if (format === "json") {
    return parseJsonImport(trimmed, options?.fileName);
  }
  if (format === "csv") {
    return parseCsvImport(trimmed, options?.fileName);
  }
  return parseStructuredTextImport(trimmed, options?.fileName);
}

function yieldToMainThread(): Promise<void> {
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.setTimeout(resolve, 0);
      });
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Non-blocking async wrapper around `parseUniversalImport` that yields a paint
 * frame before heavy parsing so mobile browsers render the loading state smoothly
 * without freezing touch/scroll responsiveness on large 200–500 question files.
 */
export async function parseUniversalImportAsync(
  rawText: string,
  options?: {
    fileName?: string;
    preferredFormat?: ImportFormat;
  }
): Promise<ParseImportResult> {
  await yieldToMainThread();
  return parseUniversalImport(rawText, options);
}
