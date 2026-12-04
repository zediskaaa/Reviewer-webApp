import { questionInputSchema, type QuestionInput } from "@/lib/validation/schemas";
import { buildQuestionDuplicateSignature } from "@/lib/validation/duplicates";

function flagInBatchDuplicateRows(
  rows: BulkImportRowResult[]
): BulkImportRowResult[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    if (!row.valid || !row.data) return row;
    const sig = `${row.data.topic_id}::${buildQuestionDuplicateSignature(row.data)}`;
    const firstRowIndex = seen.get(sig);
    if (firstRowIndex !== undefined) {
      return {
        ...row,
        valid: false,
        data: undefined,
        errors: [
          ...row.errors,
          `Duplicate of row #${firstRowIndex} in this import.`,
        ],
      };
    }
    seen.set(sig, row.index);
    return row;
  });
}

export interface BulkImportRowResult {
  index: number;
  valid: boolean;
  data?: QuestionInput;
  errors: string[];
  rawPreview: string;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        currentRow.push(currentField);
        currentField = "";
      } else if (ch === "\r" && next === "\n") {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
        i++;
      } else if (ch === "\n") {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function tryParseJson(
  raw: string | undefined
): { ok: true; value: unknown } | { ok: false } {
  if (!raw || !raw.trim()) return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

export function validateBulkJsonImport(
  rawText: string,
  defaultTopicId?: string
): { rows: BulkImportRowResult[]; parseError?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      rows: [],
      parseError: "Invalid JSON syntax. Provide an array of question objects.",
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      rows: [],
      parseError: "JSON root must be an array of question objects.",
    };
  }

  if (parsed.length === 0) {
    return { rows: [], parseError: "JSON array is empty." };
  }

  const rows: BulkImportRowResult[] = parsed.map((item, idx) => {
    const obj =
      item && typeof item === "object"
        ? {
            ...(item as Record<string, unknown>),
            topic_id:
              (item as Record<string, unknown>).topic_id || defaultTopicId || "",
          }
        : item;

    const preview =
      obj &&
      typeof obj === "object" &&
      typeof (obj as Record<string, unknown>).question === "string"
        ? String((obj as Record<string, unknown>).question).slice(0, 90)
        : `Item #${idx + 1}`;

    const result = questionInputSchema.safeParse(obj);
    if (result.success) {
      return {
        index: idx + 1,
        valid: true,
        data: result.data,
        errors: [],
        rawPreview: preview,
      };
    }
    return {
      index: idx + 1,
      valid: false,
      errors: result.error.issues.map(
        (issue) => `${issue.path.join(".") || "row"}: ${issue.message}`
      ),
      rawPreview: preview,
    };
  });

  return { rows: flagInBatchDuplicateRows(rows) };
}

/**
 * Expected CSV headers:
 * type, question, choices_json, answer_json, explanation (optional: topic_id)
 */
export function validateBulkCsvImport(
  rawText: string,
  defaultTopicId?: string
): { rows: BulkImportRowResult[]; parseError?: string } {
  const table = parseCsv(rawText);
  if (table.length < 2) {
    return {
      rows: [],
      parseError:
        "CSV must include a header row and at least one data row (headers: type, question, choices_json, answer_json, explanation).",
    };
  }

  const headers = table[0]!.map((h) => h.trim().toLowerCase());
  const indexOf = (name: string) => headers.indexOf(name);

  if (
    indexOf("type") === -1 ||
    indexOf("question") === -1 ||
    indexOf("answer_json") === -1
  ) {
    return {
      rows: [],
      parseError:
        "CSV requires at minimum the columns: type, question, answer_json (optional: topic_id, choices_json, explanation).",
    };
  }

  const rows: BulkImportRowResult[] = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i]!;
    const getCell = (col: string) => {
      const idx = indexOf(col);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };

    const rawChoices = getCell("choices_json");
    const rawAnswer = getCell("answer_json");
    const choicesParsed = tryParseJson(rawChoices);
    const answerParsed = tryParseJson(rawAnswer);
    const questionText = getCell("question");
    const preview = questionText.slice(0, 90) || `Row ${i + 1}`;

    const errors: string[] = [];
    if (!choicesParsed.ok) errors.push("choices_json: Invalid JSON");
    if (!answerParsed.ok || answerParsed.value === null) {
      errors.push("answer_json: Invalid or missing JSON object");
    }

    if (errors.length > 0 || !choicesParsed.ok || !answerParsed.ok) {
      rows.push({ index: i, valid: false, errors, rawPreview: preview });
      continue;
    }

    const candidate = {
      topic_id: getCell("topic_id") || defaultTopicId || "",
      type: getCell("type"),
      question: questionText,
      choices: choicesParsed.value,
      answer: answerParsed.value,
      explanation: getCell("explanation") || null,
    };

    const validated = questionInputSchema.safeParse(candidate);
    if (validated.success) {
      rows.push({
        index: i,
        valid: true,
        data: validated.data,
        errors: [],
        rawPreview: preview,
      });
    } else {
      rows.push({
        index: i,
        valid: false,
        errors: validated.error.issues.map(
          (issue) => `${issue.path.join(".") || "row"}: ${issue.message}`
        ),
        rawPreview: preview,
      });
    }
  }

  return { rows: flagInBatchDuplicateRows(rows) };
}
