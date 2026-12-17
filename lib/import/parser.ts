import { parseCsv } from "@/lib/validation/bulk-import";
import {
  MAX_IMPORT_QUESTIONS,
  SUPPORTED_SCHEMA_VERSIONS,
  UNIVERSAL_REVIEWER_SCHEMA_VERSION,
  applyImportQuestionType,
  cleanEducationalText,
  normalizeDifficulty,
  normalizeImportAnswerType,
  normalizeImportQuestionType,
  sanitizeAcceptedAnswers,
  sanitizeImportSequenceData,
  sanitizeImportedSingleLine,
  sanitizeImportedTags,
  sanitizeImportedText,
  separateEmbeddedQuestionMetadata,
  stripDecorativeMarkdown,
  type ImportAnswerType,
  type ImportFormat,
  type ImportSequenceData,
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
    answerType: "",
    acceptedAnswers: [],
    sequence: null,
  };

  if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
    return base;
  }

  const obj = rawItem as Record<string, unknown>;

  const question = cleanEducationalText(
    obj.question ?? obj.prompt ?? obj.front ?? "",
    "question"
  );
  const rawExplanation = cleanEducationalText(
    obj.explanation ?? obj.rationale ?? obj.notes ?? "",
    "explanation"
  );
  const rawDifficulty = normalizeDifficulty(obj.difficulty ?? obj.level);
  const rawSourceReference = sanitizeImportedSingleLine(
    cleanEducationalText(
      obj.sourceReference ?? obj.source_reference ?? obj.source ?? obj.reference ?? "",
      "source"
    )
  );
  const rawAnswerType = normalizeImportAnswerType(
    obj.answerType ?? obj.answer_type
  );
  const tags = sanitizeImportedTags(obj.tags);
  let sequence: ImportSequenceData | null = sanitizeImportSequenceData(
    obj.sequence ??
      (Array.isArray(obj.sequenceItems ?? obj.sequence_items)
        ? {
            items: obj.sequenceItems ?? obj.sequence_items,
            ordered: obj.ordered ?? obj.orderRequired ?? obj.order_required ?? true,
          }
        : null)
  );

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
        const text = cleanEducationalText(c.text);
        if (!text) continue;
        if (String(c.id ?? "") === correctChoiceId) {
          resolvedAnswer = text;
        } else {
          distractors.push(text);
        }
      }
      const separated = separateEmbeddedQuestionMetadata({
        answer: resolvedAnswer,
        explanation: rawExplanation,
        difficulty: rawDifficulty,
        sourceReference: rawSourceReference,
        answerType: rawAnswerType,
      });
      return {
        ...base,
        question,
        answer: separated.answer,
        distractors,
        explanation: separated.explanation,
        difficulty: separated.difficulty,
        sourceReference: separated.sourceReference,
        answerType: separated.answerType,
        acceptedAnswers: sanitizeAcceptedAnswers(
          obj.acceptedAnswers ?? obj.accepted_answers,
          separated.answer
        ),
        sequence,
        tags,
      };
    }

    if (legacyType === "identification" && Array.isArray(ansObj.acceptedAnswers)) {
      const allAccepted = ansObj.acceptedAnswers
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => cleanEducationalText(v, "answer"))
        .filter(Boolean);
      const first = allAccepted[0] ?? "";
      const separated = separateEmbeddedQuestionMetadata({
        answer: first,
        explanation: rawExplanation,
        difficulty: rawDifficulty,
        sourceReference: rawSourceReference,
        answerType: rawAnswerType,
      });
      return {
        ...base,
        question,
        answer: separated.answer,
        explanation: separated.explanation,
        difficulty: separated.difficulty,
        sourceReference: separated.sourceReference,
        answerType: separated.answerType,
        acceptedAnswers: sanitizeAcceptedAnswers(
          allAccepted.slice(1),
          separated.answer
        ),
        sequence,
        tags,
        questionType: "identification",
      };
    }

    if (legacyType === "modified_true_or_false" && "isTrue" in ansObj) {
      const choicesObj =
        obj.choices && typeof obj.choices === "object" && !Array.isArray(obj.choices)
          ? (obj.choices as Record<string, unknown>)
          : {};
      const separated = separateEmbeddedQuestionMetadata({
        answer: "",
        explanation: rawExplanation,
        difficulty: rawDifficulty,
        sourceReference: rawSourceReference,
        answerType: rawAnswerType,
      });
      return applyImportQuestionType(
        {
          ...base,
          question,
          explanation: separated.explanation,
          difficulty: separated.difficulty,
          sourceReference: separated.sourceReference,
          tags,
        },
        {
          questionType: "modified_true_or_false",
          isTrue: ansObj.isTrue,
          underlinedTerm: choicesObj.underlinedTerm,
          corrections: ansObj.acceptedCorrections,
        }
      );
    }

    if (
      legacyType === "matching" &&
      ansObj.pairs &&
      typeof ansObj.pairs === "object" &&
      obj.choices &&
      typeof obj.choices === "object"
    ) {
      const choicesObj = obj.choices as {
        prompts?: Array<{ id?: unknown; text?: unknown }>;
        options?: Array<{ id?: unknown; text?: unknown }>;
      };
      const optionText = new Map(
        (choicesObj.options ?? []).map((o) => [String(o.id ?? ""), o.text])
      );
      const pairMap = ansObj.pairs as Record<string, unknown>;
      const pairs = (choicesObj.prompts ?? []).map((p) => ({
        prompt: p.text,
        match: optionText.get(String(pairMap[String(p.id ?? "")] ?? "")),
      }));
      const separated = separateEmbeddedQuestionMetadata({
        answer: "",
        explanation: rawExplanation,
        difficulty: rawDifficulty,
        sourceReference: rawSourceReference,
        answerType: rawAnswerType,
      });
      return applyImportQuestionType(
        {
          ...base,
          question,
          explanation: separated.explanation,
          difficulty: separated.difficulty,
          sourceReference: separated.sourceReference,
          tags,
        },
        { questionType: "matching", matchingPairs: pairs }
      );
    }

    if (legacyType === "enumeration" && Array.isArray(ansObj.items)) {
      const enumItems = ansObj.items
        .map((entry) => {
          if (typeof entry === "string") return cleanEducationalText(entry);
          if (
            entry &&
            typeof entry === "object" &&
            Array.isArray((entry as { accepted?: unknown }).accepted)
          ) {
            const first = (entry as { accepted: unknown[] }).accepted.find(
              (v): v is string => typeof v === "string" && v.trim().length > 0
            );
            return first ? cleanEducationalText(first) : "";
          }
          return "";
        })
        .filter(Boolean);
      const ordered = ansObj.ordered === true;
      const seqData = sanitizeImportSequenceData({ items: enumItems, ordered });
      const answerText = enumItems.join(ordered ? " → " : ", ");
      const separated = separateEmbeddedQuestionMetadata({
        answer: answerText,
        explanation: rawExplanation,
        difficulty: rawDifficulty,
        sourceReference: rawSourceReference,
        answerType: rawAnswerType || (ordered ? "ordered_sequence" : "enumeration"),
      });
      return {
        ...base,
        question,
        answer: separated.answer,
        explanation: separated.explanation,
        difficulty: separated.difficulty,
        sourceReference: separated.sourceReference,
        answerType: separated.answerType,
        sequence: seqData,
        tags,
        questionType: "enumeration",
      };
    }

    if (legacyType === "true_or_false" && typeof ansObj.correct === "boolean") {
      const separated = separateEmbeddedQuestionMetadata({
        answer: ansObj.correct ? "True" : "False",
        explanation: rawExplanation,
        difficulty: rawDifficulty,
        sourceReference: rawSourceReference,
        answerType: rawAnswerType || "single_word",
      });
      return {
        ...base,
        question,
        answer: separated.answer,
        explanation: separated.explanation,
        difficulty: separated.difficulty,
        sourceReference: separated.sourceReference,
        answerType: separated.answerType,
        tags,
      };
    }

    if (legacyType === "flashcard_basic" && typeof ansObj.backText === "string") {
      const separated = separateEmbeddedQuestionMetadata({
        answer: ansObj.backText,
        explanation: rawExplanation,
        difficulty: rawDifficulty,
        sourceReference: rawSourceReference,
        answerType: rawAnswerType,
      });
      return {
        ...base,
        question,
        answer: separated.answer,
        explanation: separated.explanation,
        difficulty: separated.difficulty,
        sourceReference: separated.sourceReference,
        answerType: separated.answerType,
        acceptedAnswers: sanitizeAcceptedAnswers(
          obj.acceptedAnswers ?? obj.accepted_answers,
          separated.answer
        ),
        sequence,
        tags,
      };
    }
  }

  // Universal schema question object
  let rawAnswer = cleanEducationalText(
    obj.answer ?? obj.correctAnswer ?? obj.correct_answer ?? obj.back ?? "",
    "answer"
  );
  let distractors = extractStringArray(
    obj.distractors ?? obj.wrongAnswers ?? obj.wrong_answers ?? obj.incorrectAnswers
  )
    .map((d) => cleanEducationalText(d))
    .filter(Boolean);

  // Also support AI outputs that returned `options`/`choices` array + `answer` (letter or text)
  if (distractors.length === 0 && Array.isArray(obj.options ?? obj.choices)) {
    const rawOptions = (obj.options ?? obj.choices) as unknown[];
    const parsedOptions = rawOptions
      .map((opt, idx) => {
        if (typeof opt === "string") {
          const cleaned = cleanEducationalText(opt).replace(/^[A-Ha-h][).:-]\s+/, "");
          return { letter: String.fromCharCode(65 + idx), text: cleaned };
        }
        if (opt && typeof opt === "object") {
          const rec = opt as Record<string, unknown>;
          return {
            letter: String(rec.id ?? String.fromCharCode(65 + idx)).trim().toUpperCase(),
            text: cleanEducationalText(rec.text ?? rec.label ?? ""),
          };
        }
        return null;
      })
      .filter((x): x is { letter: string; text: string } => Boolean(x && x.text));

    if (parsedOptions.length >= 2 && rawAnswer) {
      const letterMatch = rawAnswer.match(/^([A-Ha-h])(?:[).:\s-]+(.*))?$/);
      let matchedIndex = -1;

      if (letterMatch) {
        const targetLetter = letterMatch[1]!.toUpperCase();
        matchedIndex = parsedOptions.findIndex((o) => o.letter === targetLetter);
        if (matchedIndex >= 0) {
          rawAnswer = parsedOptions[matchedIndex]!.text;
        }
      }
      if (matchedIndex === -1) {
        const lowerAns = rawAnswer.toLowerCase();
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

  const separated = separateEmbeddedQuestionMetadata({
    answer: rawAnswer,
    explanation: rawExplanation,
    difficulty: rawDifficulty,
    sourceReference: rawSourceReference,
    answerType: rawAnswerType,
  });

  // If no explicit `sequence` was provided but `answer` itself is an explicit multiline list, extract it conservatively
  if (!sequence) {
    sequence = extractExplicitListFromAnswerLines(separated.answer);
  }

  const explicitType = normalizeImportQuestionType(
    obj.type ?? obj.questionType ?? obj.question_type
  );

  const universalDraft: UniversalQuestionDraft = {
    ...base,
    question,
    answer: separated.answer,
    distractors,
    explanation: separated.explanation,
    difficulty: separated.difficulty,
    sourceReference: separated.sourceReference,
    answerType: separated.answerType,
    acceptedAnswers: sanitizeAcceptedAnswers(
      obj.acceptedAnswers ?? obj.accepted_answers,
      separated.answer
    ),
    sequence,
    tags,
  };

  return applyImportQuestionType(universalDraft, {
    questionType: explicitType,
    isTrue:
      obj.isTrue ??
      obj.is_true ??
      (typeof obj.answer === "boolean" ? obj.answer : undefined),
    underlinedTerm: obj.underlinedTerm ?? obj.underlined_term ?? obj.underlined,
    corrections:
      obj.corrections ??
      obj.correction ??
      obj.acceptedCorrections ??
      obj.accepted_corrections,
    matchingPairs: obj.pairs ?? obj.matchingPairs ?? obj.matching_pairs ?? obj.matches,
    enumerationItems:
      obj.items ??
      obj.entries ??
      (Array.isArray(obj.answer)
        ? obj.answer
        : Array.isArray(obj.answers)
          ? obj.answers
          : undefined),
    ordered: obj.ordered ?? obj.orderRequired ?? obj.order_required,
  });
}

function extractExplicitListFromAnswerLines(
  answerText: string
): ImportSequenceData | null {
  const lines = answerText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const numbered = lines.filter((l) =>
    /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+)/i.test(l)
  );
  if (numbered.length === lines.length) {
    return sanitizeImportSequenceData({
      items: lines,
      ordered: true,
    });
  }

  const bulleted = lines.filter((l) => /^[-*•▪▸]\s+/.test(l));
  if (bulleted.length === lines.length) {
    return sanitizeImportSequenceData({
      items: lines,
      ordered: false,
    });
  }

  return null;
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

const HEADER_TITLE_RE = /^(?:\*{0,2})(?:reviewer\s+)?title(?:\*{0,2})\s*:\*{0,2}\s*(.+)$/i;
const HEADER_SUBJECT_RE = /^(?:\*{0,2})(?:subject|course|category|topic)(?:\*{0,2})\s*:\*{0,2}\s*(.+)$/i;
const HEADER_DESC_RE = /^(?:\*{0,2})(?:description|summary|overview)(?:\*{0,2})\s*:\*{0,2}\s*(.+)$/i;
const HEADER_TAGS_RE = /^(?:\*{0,2})tags?(?:\*{0,2})\s*:\*{0,2}\s*(.+)$/i;

const QUESTION_START_RE =
  /^(?:(?:#{1,4}\s+)?(?:\*{0,2})(?:(?:question|q)\s*\d*\s*[:.)-]|\d+\s*[.):])\*{0,2}\s*)(.*)$/i;
const OPTION_LINE_RE =
  /^(?:[-*•]\s*)?(\*?)\s*(?:\*{0,2})([A-Ha-h])(?:\*{0,2})\s*[).:-]\*{0,2}\s+(.+)$/;
const ANSWER_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:correct\s+answer|answer|ans|key|a)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const ANSWER_TYPE_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:answer\s+type|type)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const ACCEPTED_ANSWERS_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:accepted\s+(?:answers?|variants?)|variants?)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const SEQUENCE_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:sequence(?:\s+items)?|steps|enumeration(?:\s+items)?)(?:\s*\((ordered|order\s+required|any\s+order|unordered)\))?(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const UNDERLINED_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:underlined(?:\s+(?:term|word|phrase))?|underline)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const CORRECTION_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:corrections?|corrected\s+(?:term|word|answer))(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const PAIRS_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:pairs?(?:\s*\d+)?|matching(?:\s+pairs)?|matches)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const ORDER_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:order(?:\s+required)?|ordered)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const DISTRACTORS_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:distractors?|wrong\s+(?:answers?|choices?|options?)|incorrect\s+(?:answers?|choices?|options?))(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const DISTRACTOR_SINGLE_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})distractor\s*\d+(?:\*{0,2})\s*:\*{0,2}\s*(.+)$/i;
const EXPLANATION_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:explanation|rationale|note|notes|why)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const DIFFICULTY_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:difficulty|level)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;
const SOURCE_LINE_RE =
  /^(?:[-*•]\s*)?(?:\*{0,2})(?:source(?:\s+reference)?|reference|ref)(?:\*{0,2})\s*:\*{0,2}\s*(.*)$/i;

interface MutableTextBlock {
  questionLines: string[];
  options: Array<{ letter: string; text: string; starred: boolean }>;
  explicitDistractors: string[];
  answerLines: string[];
  sequenceLines: string[];
  sequenceOrdered: boolean | null;
  acceptedAnswersRaw: string[];
  answerTypeRaw: string;
  /** A bare `Type:` line naming a question format (e.g. Matching). */
  questionTypeRaw: string;
  underlinedRaw: string;
  correctionsRaw: string[];
  pairsRaw: string[];
  explanationLines: string[];
  difficulty: string;
  sourceReference: string;
  activeField:
    | "question"
    | "option"
    | "answer"
    | "distractors"
    | "sequence"
    | "explanation";
  hadBlankSinceFieldStart: boolean;
}

function tryParseCombinedMetaSegments(
  line: string,
  target: MutableTextBlock
): boolean {
  const unwrapped = stripDecorativeMarkdown(line).trim();
  if (!unwrapped) return false;
  if (!/(?:difficulty|level|source|reference|type)\s*:/i.test(unwrapped)) {
    return false;
  }
  const parts = unwrapped.split(/\s*(?:·|\||•)\s*/);
  if (parts.length < 2) return false;

  let matched = 0;
  for (const part of parts) {
    const s = part.trim();
    const diffM = s.match(/^(?:difficulty|level)\s*:\s*(.+)$/i);
    if (diffM?.[1]) {
      target.difficulty = diffM[1].trim();
      matched += 1;
      continue;
    }
    const srcM = s.match(/^(?:source(?:\s+reference)?|reference|ref)\s*:\s*(.+)$/i);
    if (srcM?.[1]) {
      target.sourceReference = srcM[1].trim();
      matched += 1;
      continue;
    }
    const typeM = s.match(/^(answer\s+type|type)\s*:\s*(.+)$/i);
    if (typeM?.[2]) {
      const val = typeM[2].trim();
      if (!/^answer/i.test(typeM[1]!) && normalizeImportQuestionType(val)) {
        target.questionTypeRaw = val;
      } else {
        target.answerTypeRaw = val;
      }
      matched += 1;
      continue;
    }
  }
  return matched > 0;
}

function finalizeTextBlock(
  block: MutableTextBlock,
  sourceIndex: number
): UniversalQuestionDraft {
  const question = cleanEducationalText(block.questionLines.join("\n"), "question");
  const rawAnswerJoined = cleanEducationalText(block.answerLines.join("\n"), "answer");
  const rawExplanation = cleanEducationalText(
    block.explanationLines.join("\n"),
    "explanation"
  );
  const rawDifficulty = normalizeDifficulty(block.difficulty);
  const rawSourceReference = sanitizeImportedSingleLine(
    cleanEducationalText(block.sourceReference, "source")
  );
  const rawAnswerType: ImportAnswerType | "" = normalizeImportAnswerType(
    block.answerTypeRaw
  );

  let resolvedAnswer = rawAnswerJoined;
  let distractors: string[] = block.explicitDistractors
    .map((d) => cleanEducationalText(d))
    .filter(Boolean);

  if (block.options.length > 0) {
    const cleanOptions = block.options
      .map((opt) => ({
        letter: opt.letter.toUpperCase(),
        text: cleanEducationalText(opt.text),
        starred: opt.starred,
      }))
      .filter((o) => o.text.length > 0);

    let matchedIdx = -1;

    // 1. Explicit Answer line matching option letter (e.g., "B", "B)", "B) Mitochondrion")
    if (rawAnswerJoined) {
      const letterMatch = rawAnswerJoined.match(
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
        const lowerAns = rawAnswerJoined.toLowerCase();
        matchedIdx = cleanOptions.findIndex(
          (o) => o.text.toLowerCase() === lowerAns
        );
        if (matchedIdx >= 0) {
          resolvedAnswer = cleanOptions[matchedIdx]!.text;
        }
      }
    }

    // 3. Starred option marker (e.g., "*B) Mitochondrion") when explicit Answer line absent
    if (matchedIdx === -1 && !rawAnswerJoined) {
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
    } else if (rawAnswerJoined) {
      distractors = cleanOptions.map((o) => o.text);
    } else {
      distractors = cleanOptions.map((o) => o.text);
      resolvedAnswer = "";
    }
  }

  let sequence: ImportSequenceData | null = null;
  if (block.sequenceLines.length >= 2) {
    const inferredOrdered =
      block.sequenceOrdered !== null
        ? block.sequenceOrdered
        : block.sequenceLines.every((l) =>
            /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+)/i.test(l.trim())
          );
    sequence = sanitizeImportSequenceData({
      items: block.sequenceLines,
      ordered: inferredOrdered,
    });
  } else {
    sequence = extractExplicitListFromAnswerLines(resolvedAnswer);
    if (sequence && block.sequenceOrdered !== null) {
      sequence = { ...sequence, ordered: block.sequenceOrdered };
    }
  }

  const separated = separateEmbeddedQuestionMetadata({
    answer:
      resolvedAnswer ||
      (sequence ? sequence.items.join(sequence.ordered ? " → " : ", ") : ""),
    explanation: rawExplanation,
    difficulty: rawDifficulty,
    sourceReference: rawSourceReference,
    answerType: rawAnswerType,
  });

  const acceptedAnswers = sanitizeAcceptedAnswers(
    block.acceptedAnswersRaw,
    separated.answer
  );

  const draft: UniversalQuestionDraft = {
    draftId: createDraftId("txt"),
    sourceIndex,
    question,
    answer: separated.answer,
    distractors,
    explanation: separated.explanation,
    difficulty: separated.difficulty,
    sourceReference: separated.sourceReference,
    answerType: separated.answerType,
    acceptedAnswers,
    sequence,
    tags: [],
  };

  return applyImportQuestionType(draft, {
    questionType: normalizeImportQuestionType(block.questionTypeRaw),
    underlinedTerm: block.underlinedRaw,
    corrections: block.correctionsRaw,
    matchingPairs: block.pairsRaw,
    ordered: block.sequenceOrdered ?? undefined,
  });
}

function unwrapStructuredTextFence(normalized: string): string {
  const trimmed = normalized.trim();
  const exactFence = trimmed.match(
    /^```(?:text|txt|plain|plaintext|markdown|md)?\s*\n([\s\S]*?)\n?```$/i
  );
  if (exactFence?.[1]) {
    return exactFence[1].trim();
  }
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
  const descriptionLines: string[] = [];
  let tags: string[] = [];

  // Detect whether this document uses explicit numbered/Q-labeled question boundaries.
  // When true, ANY pre-question heading, summary, or intro paragraph stays strictly
  // in document metadata (title/description) and NEVER becomes Question #1.
  const hasExplicitQuestionMarkers = lines.some((l) =>
    QUESTION_START_RE.test(l.trim())
  );

  const blocks: MutableTextBlock[] = [];
  let current: MutableTextBlock | null = null;
  let seenAnyQuestion = false;
  let inHeaderDescription = false;

  const pushCurrent = () => {
    if (!current) return;
    const hasContent =
      current.questionLines.some((l) => l.trim().length > 0) ||
      current.answerLines.some((l) => l.trim().length > 0) ||
      current.options.length > 0 ||
      current.pairsRaw.length > 0;
    if (hasContent) {
      blocks.push(current);
    }
    current = null;
  };

  const startNewBlock = (initialQuestionLine: string): MutableTextBlock => ({
    questionLines: initialQuestionLine ? [initialQuestionLine] : [],
    options: [],
    explicitDistractors: [],
    answerLines: [],
    sequenceLines: [],
    sequenceOrdered: null,
    acceptedAnswersRaw: [],
    answerTypeRaw: "",
    questionTypeRaw: "",
    underlinedRaw: "",
    correctionsRaw: [],
    pairsRaw: [],
    explanationLines: [],
    difficulty: "",
    sourceReference: "",
    activeField: "question",
    hadBlankSinceFieldStart: false,
  });

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]!;
    const trimmed = rawLine.trim();

    if (!trimmed) {
      inHeaderDescription = false;
      if (current) {
        current.hadBlankSinceFieldStart = true;
      }
      continue;
    }

    // Top-of-file metadata & introductory preamble before first question
    if (!seenAnyQuestion) {
      if (/^[-=*_]{3,}$/.test(trimmed)) {
        inHeaderDescription = false;
        continue;
      }
      const tMatch = trimmed.match(HEADER_TITLE_RE);
      if (tMatch?.[1]) {
        title = sanitizeImportedSingleLine(cleanEducationalText(tMatch[1]));
        inHeaderDescription = false;
        continue;
      }
      const sMatch = trimmed.match(HEADER_SUBJECT_RE);
      if (sMatch?.[1]) {
        if (!subject) {
          subject = sanitizeImportedSingleLine(cleanEducationalText(sMatch[1]));
        }
        inHeaderDescription = false;
        continue;
      }
      const dMatch = trimmed.match(HEADER_DESC_RE);
      if (dMatch?.[1]) {
        descriptionLines.push(cleanEducationalText(dMatch[1]));
        inHeaderDescription = true;
        continue;
      }
      const tagMatch = trimmed.match(HEADER_TAGS_RE);
      if (tagMatch?.[1]) {
        tags = sanitizeImportedTags(cleanEducationalText(tagMatch[1]));
        inHeaderDescription = false;
        continue;
      }
      // Markdown H1 title or blockquote description preamble
      const h1 = trimmed.match(/^#\s+(.+)$/);
      if (h1?.[1] && !title) {
        title = sanitizeImportedSingleLine(cleanEducationalText(h1[1]));
        inHeaderDescription = false;
        continue;
      }
      if (trimmed.startsWith(">")) {
        const quoted = cleanEducationalText(trimmed.replace(/^>\s*/, ""));
        if (quoted) descriptionLines.push(quoted);
        continue;
      }
      if (inHeaderDescription && !QUESTION_START_RE.test(trimmed)) {
        descriptionLines.push(cleanEducationalText(trimmed));
        continue;
      }
      // If explicit numbered/labeled questions exist later in the file, treat pre-question
      // headings/intro paragraphs strictly as reviewer preamble — NEVER as Question #1!
      if (hasExplicitQuestionMarkers && !QUESTION_START_RE.test(trimmed)) {
        if (/^#{2,6}\s+/.test(trimmed)) {
          if (!title) {
            title = sanitizeImportedSingleLine(
              cleanEducationalText(trimmed.replace(/^#{2,6}\s+/, ""))
            );
          }
          continue;
        }
        const introLine = cleanEducationalText(trimmed);
        if (introLine) descriptionLines.push(introLine);
        continue;
      }
    }

    // Check explicit field markers inside an active question first
    if (current) {
      if (tryParseCombinedMetaSegments(trimmed, current)) {
        continue;
      }

      const ansTypeMatch = trimmed.match(ANSWER_TYPE_LINE_RE);
      if (ansTypeMatch) {
        const val = (ansTypeMatch[1] ?? "").trim();
        // "Type: Matching" names the question format; "Answer Type: …" describes the answer.
        const isBareTypeLabel = !/^(?:[-*•]\s*)?(?:\*{0,2})answer/i.test(trimmed);
        if (isBareTypeLabel && normalizeImportQuestionType(val)) {
          current.questionTypeRaw = val;
        } else {
          current.answerTypeRaw = val;
        }
        continue;
      }

      const underlinedMatch = trimmed.match(UNDERLINED_LINE_RE);
      if (underlinedMatch) {
        current.underlinedRaw = (underlinedMatch[1] ?? "").trim();
        continue;
      }

      const correctionMatch = trimmed.match(CORRECTION_LINE_RE);
      if (correctionMatch) {
        const val = (correctionMatch[1] ?? "").trim();
        if (val) {
          current.correctionsRaw.push(
            ...val
              .split(/\s*[|;]\s*/)
              .map((s) => s.trim())
              .filter(Boolean)
          );
        }
        continue;
      }

      const pairsMatch = trimmed.match(PAIRS_LINE_RE);
      if (pairsMatch) {
        const val = (pairsMatch[1] ?? "").trim();
        if (val) {
          current.pairsRaw.push(
            ...val
              .split(/\s*[|;]\s*/)
              .map((s) => s.trim())
              .filter(Boolean)
          );
        }
        continue;
      }

      const accMatch = trimmed.match(ACCEPTED_ANSWERS_LINE_RE);
      if (accMatch) {
        const val = (accMatch[1] ?? "").trim();
        if (val) {
          current.acceptedAnswersRaw.push(
            ...val
              .split(/\s*[|;]\s*/)
              .map((s) => s.trim())
              .filter(Boolean)
          );
        }
        continue;
      }

      const orderMatch = trimmed.match(ORDER_LINE_RE);
      if (orderMatch) {
        const val = (orderMatch[1] ?? "").trim().toLowerCase();
        if (val === "true" || val === "yes" || val === "required" || val === "ordered") {
          current.sequenceOrdered = true;
        } else if (val === "false" || val === "no" || val === "any" || val === "unordered") {
          current.sequenceOrdered = false;
        }
        continue;
      }

      const seqMatch = trimmed.match(SEQUENCE_LINE_RE);
      if (seqMatch) {
        current.activeField = "sequence";
        current.hadBlankSinceFieldStart = false;
        const parenOrder = (seqMatch[1] ?? "").trim().toLowerCase();
        if (parenOrder === "ordered" || parenOrder === "order required") {
          current.sequenceOrdered = true;
        } else if (parenOrder === "any order" || parenOrder === "unordered") {
          current.sequenceOrdered = false;
        }
        const val = (seqMatch[2] ?? "").trim();
        if (val) {
          const inlineParts = val.includes("|")
            ? val.split("|")
            : val.includes(";")
              ? val.split(";")
              : [val];
          for (const p of inlineParts) {
            if (p.trim()) current.sequenceLines.push(p.trim());
          }
        }
        continue;
      }

      const distSingleMatch = trimmed.match(DISTRACTOR_SINGLE_LINE_RE);
      if (distSingleMatch?.[1]) {
        current.activeField = "distractors";
        current.hadBlankSinceFieldStart = false;
        current.explicitDistractors.push(distSingleMatch[1].trim());
        continue;
      }

      const distHeaderMatch = trimmed.match(DISTRACTORS_LINE_RE);
      if (distHeaderMatch) {
        current.activeField = "distractors";
        current.hadBlankSinceFieldStart = false;
        const val = (distHeaderMatch[1] ?? "").trim();
        if (val) {
          const parts = val.includes("|")
            ? val.split("|")
            : val.includes(";")
              ? val.split(";")
              : [val];
          for (const p of parts) {
            if (p.trim()) current.explicitDistractors.push(p.trim());
          }
        }
        continue;
      }

      const ansMatch = trimmed.match(ANSWER_LINE_RE);
      if (ansMatch) {
        current.activeField = "answer";
        current.hadBlankSinceFieldStart = false;
        const val = (ansMatch[1] ?? "").trim();
        if (val) current.answerLines.push(val);
        continue;
      }

      const expMatch = trimmed.match(EXPLANATION_LINE_RE);
      if (expMatch) {
        current.activeField = "explanation";
        current.hadBlankSinceFieldStart = false;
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
          current.options.push({
            starred: optMatch[1] === "*",
            letter: optMatch[2].toUpperCase(),
            text: optMatch[3].trim(),
          });
          current.activeField = "option";
          current.hadBlankSinceFieldStart = false;
          continue;
        }
      }
    }

    // Check bulleted/numbered distractor items when inside a `Distractors:` section
    if (current && current.activeField === "distractors") {
      const distBullet = trimmed.match(/^(?:[-*•▪▸]|\d+[.)])\s+(.+)$/);
      if (distBullet?.[1] && !current.hadBlankSinceFieldStart) {
        current.explicitDistractors.push(distBullet[1].trim());
        continue;
      }
    }

    // Check numbered/bulleted sub-list items belonging to an active Answer or Sequence block
    if (
      current &&
      (current.activeField === "sequence" ||
        (current.activeField === "answer" &&
          !current.hadBlankSinceFieldStart &&
          (current.answerLines.length === 0 || current.sequenceLines.length > 0)))
    ) {
      const isBulletItem = /^[-*•▪▸]\s+\S/.test(trimmed);
      const isNumberedSubItem =
        /^(?:\d+[.)]\s+|step\s+\d+[:.)-]?\s+)\S/i.test(trimmed) &&
        !current.hadBlankSinceFieldStart;
      if (isBulletItem || isNumberedSubItem) {
        current.sequenceLines.push(trimmed);
        if (isNumberedSubItem && current.sequenceOrdered === null) {
          current.sequenceOrdered = true;
        } else if (isBulletItem && current.sequenceOrdered === null) {
          current.sequenceOrdered = false;
        }
        continue;
      }
    }

    // Check new numbered or Q-labeled question start
    const qStart = trimmed.match(QUESTION_START_RE);
    if (qStart) {
      const startText = (qStart[1] ?? "").trim();
      const isExplicitQPrefix = /^(?:#{1,4}\s+)?(?:\*{0,2})(?:question|q)\s*\d*\s*[:.)-]/i.test(
        trimmed
      );
      if (
        !current ||
        isExplicitQPrefix ||
        current.answerLines.length > 0 ||
        current.sequenceLines.length > 0 ||
        current.options.length > 0 ||
        (lines[i - 1]?.trim() === "" && current.questionLines.length > 0)
      ) {
        pushCurrent();
        seenAnyQuestion = true;
        current = startNewBlock(startText);
        continue;
      }
    }

    // Handle bare "Question ...?" followed later by "Answer: ..." without numbering
    if (!current) {
      if (/^[-=*_]{3,}$/.test(trimmed)) continue;
      if (/^#{1,6}\s+/.test(trimmed)) {
        if (!title) {
          title = sanitizeImportedSingleLine(
            cleanEducationalText(trimmed.replace(/^#{1,6}\s+/, ""))
          );
        }
        continue;
      }
      seenAnyQuestion = true;
      current = startNewBlock(trimmed);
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
    } else if (current.activeField === "sequence") {
      current.sequenceLines.push(trimmed);
    } else if (current.activeField === "explanation") {
      current.explanationLines.push(trimmed);
    }
  }

  pushCurrent();

  // Filter out stray non-question prose/metadata blocks when real Q&A blocks were detected
  const structuredBlocks = blocks.filter(
    (b) =>
      b.answerLines.length > 0 ||
      b.sequenceLines.length >= 2 ||
      b.options.length >= 2 ||
      b.pairsRaw.length >= 2
  );
  const effectiveBlocks =
    structuredBlocks.length > 0 ? structuredBlocks : blocks;

  const hasStructuredSignal = structuredBlocks.length > 0;

  if (effectiveBlocks.length === 0 || !hasStructuredSignal) {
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

  const questions = effectiveBlocks.map((block, idx) =>
    finalizeTextBlock(block, idx + 1)
  );
  const description = descriptionLines.join("\n\n").trim();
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
