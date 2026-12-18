import {
  IMPORT_QUESTION_TYPES,
  IMPORT_QUESTION_TYPE_LABELS,
  UNIVERSAL_REVIEWER_SCHEMA_VERSION,
  type ImportQuestionType,
} from "@/lib/import/schema";

export type PromptQuestionType = ImportQuestionType;

/** Every format, in display order. */
export const PROMPT_QUESTION_TYPES: readonly PromptQuestionType[] = IMPORT_QUESTION_TYPES;

/** Multiple choice only by default; the other formats are opt-in. */
export const DEFAULT_PROMPT_QUESTION_TYPES: PromptQuestionType[] = ["multiple_choice"];

/** Keeps known types in canonical order; never returns an empty list. */
export function sanitizePromptQuestionTypes(raw: unknown): PromptQuestionType[] {
  if (!Array.isArray(raw)) return [...DEFAULT_PROMPT_QUESTION_TYPES];
  const picked = new Set(raw.filter((t): t is string => typeof t === "string"));
  const types = PROMPT_QUESTION_TYPES.filter((t) => picked.has(t));
  return types.length > 0 ? types : [...DEFAULT_PROMPT_QUESTION_TYPES];
}

/**
 * Splits the question count across the selected types as evenly as possible
 * (earlier types get the remainder). Types that would get 0 are dropped.
 */
export function distributePromptQuestionCount(
  count: number,
  types: readonly PromptQuestionType[]
): Array<{ type: PromptQuestionType; count: number }> {
  if (types.length === 0) return [];
  const base = Math.floor(count / types.length);
  const remainder = count % types.length;
  return types
    .map((type, idx) => ({ type, count: base + (idx < remainder ? 1 : 0) }))
    .filter((entry) => entry.count > 0);
}

export type PromptDifficulty = "mixed" | "easy" | "medium" | "hard";
export type PromptCoverage =
  | "balanced"
  | "key_concepts"
  | "exam_high_yield"
  | "comprehensive";
export type PromptQuestionStyle =
  | "mixed"
  | "conceptual"
  | "recall"
  | "scenario";

export type OutputDeliveryMode = "file" | "text";
export type OutputFormatId = "json" | "plainText";

export interface PromptOutputFormatsConfig {
  json: {
    enabled: boolean;
    delivery: OutputDeliveryMode;
  };
  plainText: {
    enabled: boolean;
  };
}

export interface AiPromptConfig {
  questionCount: number;
  difficulty: PromptDifficulty;
  language: string;
  coverage: PromptCoverage;
  questionStyle: PromptQuestionStyle;
  includeExplanations: boolean;
  includeDistractors: boolean;
  subjectHint: string;
  outputFormats?: PromptOutputFormatsConfig;
  /** Question formats to generate; defaults to multiple choice only. */
  questionTypes?: PromptQuestionType[];
}

export const MIN_PROMPT_QUESTION_COUNT = 1;
export const MAX_PROMPT_QUESTION_COUNT = 200;
export const MAX_PROMPT_QUESTION_DIGITS = 3;

export interface CustomQuestionCountValidationResult {
  displayValue: string;
  committedCount: number | null;
  warning: string | null;
}

/**
 * Enforces custom question count bounds (1–200) and a strict 3-digit ceiling:
 * - Allows typing up to 3 digits (so users can freely enter 100–200 or finish a 3-digit value).
 * - Blocks 4th-digit input completely (never allows 4+ digits).
 * - Shows a clear inline validation warning when a 3-digit entry exceeds 200 while keeping
 *   the committed prompt count safely capped at 200.
 * - Rejects zero and non-numeric characters.
 */
export function validateCustomQuestionCountInput(
  rawInput: string,
  previousText: string
): CustomQuestionCountValidationResult {
  const digitsOnly = rawInput.replace(/\D/g, "");

  if (digitsOnly.length === 0) {
    return {
      displayValue: "",
      committedCount: null,
      warning:
        rawInput.length > 0 && rawInput !== previousText
          ? `Enter numbers only (${MIN_PROMPT_QUESTION_COUNT}–${MAX_PROMPT_QUESTION_COUNT}).`
          : null,
    };
  }

  const stripped = digitsOnly.replace(/^0+/, "");
  if (stripped.length === 0) {
    return {
      displayValue: "",
      committedCount: null,
      warning: `Minimum is ${MIN_PROMPT_QUESTION_COUNT} question.`,
    };
  }

  let boundedDigits = stripped;
  let blockedFourthDigit = false;
  if (boundedDigits.length > MAX_PROMPT_QUESTION_DIGITS) {
    blockedFourthDigit = true;
    boundedDigits =
      previousText.length === MAX_PROMPT_QUESTION_DIGITS
        ? previousText
        : boundedDigits.slice(0, MAX_PROMPT_QUESTION_DIGITS);
  }

  const parsed = Number.parseInt(boundedDigits, 10);
  if (parsed > MAX_PROMPT_QUESTION_COUNT) {
    return {
      displayValue: boundedDigits,
      committedCount: MAX_PROMPT_QUESTION_COUNT,
      warning: `Maximum is ${MAX_PROMPT_QUESTION_COUNT} questions.`,
    };
  }

  return {
    displayValue: boundedDigits,
    committedCount: parsed,
    warning: blockedFourthDigit
      ? `Maximum is ${MAX_PROMPT_QUESTION_COUNT} questions.`
      : null,
  };
}

export const DEFAULT_OUTPUT_FORMATS: PromptOutputFormatsConfig = {
  json: { enabled: true, delivery: "file" },
  plainText: { enabled: false },
};

export const SELECT_ALL_OUTPUT_FORMATS: PromptOutputFormatsConfig = {
  json: { enabled: true, delivery: "file" },
  plainText: { enabled: true },
};

export const DEFAULT_AI_PROMPT_CONFIG: AiPromptConfig & {
  outputFormats: PromptOutputFormatsConfig;
} = {
  questionCount: 25,
  difficulty: "mixed",
  language: "English",
  coverage: "exam_high_yield",
  questionStyle: "mixed",
  includeExplanations: true,
  includeDistractors: true,
  subjectHint: "",
  outputFormats: DEFAULT_OUTPUT_FORMATS,
  questionTypes: DEFAULT_PROMPT_QUESTION_TYPES,
};

export interface SelectedOutputFormatDescriptor {
  id: OutputFormatId;
  delivery: OutputDeliveryMode;
  shortLabel: string;
  deliverableLabel: string;
}

type LegacyOutputFormatsInput = Partial<PromptOutputFormatsConfig> & {
  csv?: { enabled?: boolean; delivery?: OutputDeliveryMode };
};

export function sanitizeOutputFormats(
  raw?: LegacyOutputFormatsInput | null
): PromptOutputFormatsConfig {
  if (!raw || typeof raw !== "object") {
    return {
      json: { ...DEFAULT_OUTPUT_FORMATS.json },
      plainText: { ...DEFAULT_OUTPUT_FORMATS.plainText },
    };
  }

  const jsonEnabled =
    typeof raw.json?.enabled === "boolean"
      ? raw.json.enabled
      : DEFAULT_OUTPUT_FORMATS.json.enabled;
  const jsonDelivery: OutputDeliveryMode =
    raw.json?.delivery === "text" ? "text" : "file";
  const plainTextEnabled =
    typeof raw.plainText?.enabled === "boolean"
      ? raw.plainText.enabled
      : DEFAULT_OUTPUT_FORMATS.plainText.enabled;

  // Gracefully migrate legacy CSV-only saved preferences to the recommended JSON File default
  if (!jsonEnabled && !plainTextEnabled && raw.csv?.enabled === true) {
    return {
      json: { enabled: true, delivery: "file" },
      plainText: { enabled: false },
    };
  }

  return {
    json: {
      enabled: jsonEnabled,
      delivery: jsonDelivery,
    },
    plainText: {
      enabled: plainTextEnabled,
    },
  };
}

export function getSelectedOutputFormats(
  formats?: PromptOutputFormatsConfig | null
): SelectedOutputFormatDescriptor[] {
  const safe = sanitizeOutputFormats(formats);
  const selected: SelectedOutputFormatDescriptor[] = [];

  if (safe.json.enabled) {
    selected.push({
      id: "json",
      delivery: safe.json.delivery,
      shortLabel:
        safe.json.delivery === "file" ? "JSON File (.json)" : "JSON Text",
      deliverableLabel:
        safe.json.delivery === "file"
          ? "One downloadable `.json` file (`folionz-reviewer.json`)"
          : "One copyable JSON code block (` ```json `)",
    });
  }

  if (safe.plainText.enabled) {
    selected.push({
      id: "plainText",
      delivery: "text",
      shortLabel: "Plain Text",
      deliverableLabel:
        safe.json.enabled && safe.json.delivery === "text"
          ? "One separately identifiable, copyable structured Plain Text reviewer"
          : "One complete, copyable structured Plain Text reviewer",
    });
  }

  return selected;
}

export function hasAnySelectedOutputFormat(
  formats?: PromptOutputFormatsConfig | null
): boolean {
  return getSelectedOutputFormats(formats).length > 0;
}

export function areAllOutputFormatsSelected(
  formats?: PromptOutputFormatsConfig | null
): boolean {
  const safe = sanitizeOutputFormats(formats);
  return safe.json.enabled && safe.plainText.enabled;
}

export function formatOutputSelectionSummary(
  formats?: PromptOutputFormatsConfig | null
): string {
  const selected = getSelectedOutputFormats(formats);
  if (selected.length === 0) {
    return "No output format selected";
  }
  return selected.map((item) => item.shortLabel).join(" + ");
}

const DIFFICULTY_INSTRUCTIONS: Record<PromptDifficulty, string> = {
  mixed:
    'Mix difficulty evenly across easy (foundational recall), medium (comprehension & comparisons), and hard (application, edge cases, and synthesis). Label every question as "easy", "medium", or "hard".',
  easy:
    'Focus on clear foundational recall, core terminology, and key definitions. Label every question\'s difficulty as "easy".',
  medium:
    'Focus on conceptual understanding, relationships, and comparisons. Label every question\'s difficulty as "medium".',
  hard:
    'Focus on analytical application, practical/clinical scenarios, tricky distinctions, and multi-step reasoning. Label every question\'s difficulty as "hard".',
};

const COVERAGE_INSTRUCTIONS: Record<PromptCoverage, string> = {
  balanced:
    "Distribute questions evenly across all major headings, sections, and ideas in the attached materials.",
  key_concepts:
    "Prioritize core definitions, formulas, classifications, and essential vocabulary.",
  exam_high_yield:
    "Focus on the most testable, high-yield exam concepts, distinctions, exceptions, and cause-and-effect rules.",
  comprehensive:
    "Cover every distinct topic and subtopic thoroughly without leaving major sections untested.",
};

const STYLE_INSTRUCTIONS: Record<PromptQuestionStyle, string> = {
  mixed:
    "Blend concise definition checks, conceptual distinctions, and applied problem-solving questions.",
  conceptual:
    "Emphasize conceptual understanding, mechanisms, comparisons, and why/how reasoning rather than rote word matching.",
  recall:
    "Emphasize crisp active-recall prompts suited for rapid flashcard review and exact terminology retention.",
  scenario:
    "Frame questions around short realistic scenarios, examples, or case applications grounded in the source material.",
};

interface PromptTypePlan {
  /** Selected formats that will actually be generated. */
  types: PromptQuestionType[];
  distribution: Array<{ type: PromptQuestionType; count: number }>;
  includeMc: boolean;
  /** True when any non-multiple-choice format is requested. */
  hasTypedFormats: boolean;
  /** Legacy mode: plain question + answer flashcards without distractors. */
  flashcardOnly: boolean;
}

function resolvePromptTypePlan(config: AiPromptConfig, count: number): PromptTypePlan {
  let types = sanitizePromptQuestionTypes(config.questionTypes);
  // `includeDistractors: false` turns multiple choice off (kept for older saved settings).
  if (!config.includeDistractors) {
    types = types.filter((t) => t !== "multiple_choice");
  }
  const flashcardOnly = types.length === 0;
  return {
    types,
    distribution: distributePromptQuestionCount(count, types),
    includeMc: types.includes("multiple_choice"),
    hasTypedFormats: types.some((t) => t !== "multiple_choice"),
    flashcardOnly,
  };
}

function jsonExampleFor(
  type: PromptQuestionType | "flashcard",
  config: AiPromptConfig
): string {
  const explanationLine = config.includeExplanations
    ? ['      "explanation": "Why or how the answer is correct, adding something new — or \\"\\" when there is nothing to add.",']
    : [];
  const tail = [
    '      "difficulty": "medium",',
    '      "sourceReference": "Section / Slide / Page reference"',
  ];
  const lines: string[] = ["    {"];
  switch (type) {
    case "multiple_choice":
      lines.push(
        '      "type": "multiple_choice",',
        '      "question": "Clear, self-contained question strictly based on the material?",',
        '      "answer": "Exact verified correct answer (clean answer ONLY — no Answer: prefix, no explanation, no metadata)",',
        '      "answerType": "short_phrase",',
        '      "distractors": ["Plausible wrong choice 1", "Plausible wrong choice 2", "Plausible wrong choice 3"],'
      );
      break;
    case "identification":
      lines.push(
        '      "type": "identification",',
        '      "question": "Clue or description whose answer is one specific term, name, or value.",',
        '      "answer": "Exact term (1–4 words)",',
        '      "acceptedAnswers": ["Common abbreviation or alternate spelling"],'
      );
      break;
    case "modified_true_or_false":
      lines.push(
        '      "type": "modified_true_or_false",',
        '      "question": "A declarative statement that contains the underlined term.",',
        '      "underlinedTerm": "exact word or phrase copied from the statement",',
        '      "isTrue": false,',
        '      "corrections": ["1–4 word replacement for the underlined term that makes the statement true"],'
      );
      break;
    case "enumeration":
      lines.push(
        '      "type": "enumeration",',
        '      "question": "Enumerate the 4 … (state how many items are expected).",',
        '      "items": ["Item 1", "Item 2", "Item 3", "Item 4"],',
        '      "ordered": false,'
      );
      break;
    case "matching":
      lines.push(
        '      "type": "matching",',
        '      "question": "Match each <term> with its <description>.",',
        '      "pairs": [',
        '        { "prompt": "Term A", "match": "Description of A" },',
        '        { "prompt": "Term B", "match": "Description of B" },',
        '        { "prompt": "Term C", "match": "Description of C" }',
        "      ],"
      );
      break;
    case "flashcard":
      lines.push(
        '      "question": "Clear, self-contained active-recall question strictly based on the material?",',
        '      "answer": "Exact verified correct answer (clean answer ONLY — no Answer: prefix, no explanation, no metadata)",',
        '      "answerType": "short_phrase",',
        '      "distractors": [],'
      );
      break;
  }
  lines.push(...explanationLine, ...tail, "    }");
  return lines.join("\n");
}

function buildJsonSpecBlock(
  config: AiPromptConfig,
  delivery: OutputDeliveryMode,
  subjectHint: string,
  plan: PromptTypePlan
): string {
  const exampleTypes: Array<PromptQuestionType | "flashcard"> = plan.flashcardOnly
    ? ["flashcard"]
    : plan.types;
  const exampleQuestions = exampleTypes
    .map((type) => jsonExampleFor(type, config))
    .join(",\n");

  const deliveryDirective =
    delivery === "file"
      ? [
          "#### JSON Deliverable (Downloadable `.json` File)",
          `- Create and provide an actual downloadable UTF-8 \`.json\` file (e.g., \`folionz-reviewer.json\`) strictly matching Folionz Universal Reviewer Schema v${UNIVERSAL_REVIEWER_SCHEMA_VERSION}.`,
          "- Do NOT display the complete JSON content in the conversation when the downloadable file is created.",
        ]
      : [
          "#### JSON Deliverable (Copyable JSON Text)",
          `- Return valid, copyable JSON strictly matching Folionz Universal Reviewer Schema v${UNIVERSAL_REVIEWER_SCHEMA_VERSION} inside a single \`\`\`json code block, with no trailing commas and properly escaped quotes.`,
          "- Do NOT create a downloadable `.json` file.",
        ];

  return [
    ...deliveryDirective,
    plan.flashcardOnly
      ? "Required JSON structure:"
      : "Required JSON structure (one example per requested question type; every question object MUST include its `\"type\"`):",
    "```json",
    "{",
    `  "schemaVersion": "${UNIVERSAL_REVIEWER_SCHEMA_VERSION}",`,
    '  "title": "Concise Reviewer Title",',
    '  "description": "1-2 sentence summary of the reviewer.",',
    `  "subject": "${subjectHint || "Detected Subject Name"}",`,
    '  "tags": ["tag-one", "tag-two"],',
    '  "questions": [',
    exampleQuestions,
    "  ]",
    "}",
    "```",
    ...(plan.hasTypedFormats
      ? [
          "Field rules:",
          '- Use ONLY the fields shown for each type. Do not add `"sequence"`, `"options"`, or `"choices"` — lists belong in Enumeration `"items"` and pairs in Matching `"pairs"`.',
          '- `"acceptedAnswers"` (Multiple Choice and Identification only): genuine equivalent variants of the answer (e.g., `["<= 4°C", "4°C or below"]`); omit it when there are none.',
          '- `"answerType"` (optional, Multiple Choice only): one of `"single_word"`, `"short_phrase"`, `"numerical"`, `"definition"`, `"long_explanation"`.',
        ]
      : [
          'Optional structured fields (include ONLY when genuinely supported by the source material):',
          '- `"answerType"`: one of `"single_word"`, `"short_phrase"`, `"numerical"`, `"definition"`, `"long_explanation"`, `"enumeration"`, `"ordered_sequence"`, `"procedure"`, `"unordered_list"`.',
          '- `"acceptedAnswers"`: array of equivalent acceptable short variants (e.g., `["<= 4°C", "4°C or below"]`).',
          '- `"sequence"`: `{ "items": ["Step 1", "Step 2", "..."], "ordered": true }` — ONLY for genuine ordered procedures, stages, timelines (`ordered: true`) or unordered enumerations/classifications (`ordered: false`). NEVER add `sequence` to single answers, numerical values, definitions, or prose explanations.',
        ]),
  ].join("\n");
}

function plainTextExampleFor(
  type: PromptQuestionType | "flashcard",
  number: number,
  config: AiPromptConfig,
  labelTypes: boolean
): string[] {
  const typeLine = (label: string) => (labelTypes ? [`Type: ${label}`] : []);
  const lines: string[] = [];
  switch (type) {
    case "multiple_choice":
      lines.push(
        `${number}. Clear, self-contained question strictly based on the material?`,
        ...typeLine("Multiple Choice"),
        "A) Plausible wrong choice 1",
        "B) Exact verified correct answer",
        "C) Plausible wrong choice 2",
        "D) Plausible wrong choice 3",
        "Answer: B"
      );
      break;
    case "identification":
      lines.push(
        `${number}. Clue or description whose answer is one specific term.`,
        ...typeLine("Identification"),
        "Answer: Exact term",
        "Accepted Answers: Abbreviation | Alternate spelling"
      );
      break;
    case "modified_true_or_false":
      lines.push(
        `${number}. A declarative statement that contains the underlined term.`,
        ...typeLine("Modified True or False"),
        "Underlined: exact word or phrase copied from the statement",
        "Answer: False",
        "Correction: Word that replaces the underlined term to make the statement true"
      );
      break;
    case "enumeration":
      lines.push(
        `${number}. Enumerate the 3 … (state how many items are expected).`,
        ...typeLine("Enumeration"),
        "Sequence: Item 1 | Item 2 | Item 3",
        "Ordered: false"
      );
      break;
    case "matching":
      lines.push(
        `${number}. Match each <term> with its <description>.`,
        ...typeLine("Matching"),
        "Pairs: Term A = Description of A | Term B = Description of B | Term C = Description of C"
      );
      break;
    case "flashcard":
      lines.push(
        `${number}. Clear, self-contained active-recall question strictly based on the material?`,
        "Answer: Exact verified correct answer"
      );
      break;
  }
  if (config.includeExplanations) {
    lines.push("Explanation: Why or how the answer is correct, adding something new (omit this line when there is nothing to add)");
  }
  lines.push("Difficulty: medium", "Source: Section / Slide / Page reference");
  return lines;
}

function buildPlainTextSpecBlock(config: AiPromptConfig, plan: PromptTypePlan): string {
  const exampleTypes: Array<PromptQuestionType | "flashcard"> = plan.flashcardOnly
    ? ["flashcard"]
    : plan.types;
  const labelTypes = !plan.flashcardOnly;
  const exampleLines = [
    "Title: Concise Reviewer Title",
    "Subject: Detected Subject Name",
    "Description: 1-2 sentence summary of the reviewer.",
    "Tags: tag-one, tag-two",
    "",
  ];
  exampleTypes.forEach((type, idx) => {
    if (idx > 0) exampleLines.push("");
    exampleLines.push(...plainTextExampleFor(type, idx + 1, config, labelTypes));
  });

  const formatRules: string[] = [];
  if (plan.flashcardOnly) {
    formatRules.push(
      "- Follow every question directly with an explicit `Answer:` line (do not fabricate A–D choices)."
    );
  } else {
    formatRules.push(
      "- Start each question's details with a `Type:` line (`Multiple Choice`, `Identification`, `Modified True or False`, `Enumeration`, or `Matching`), exactly as in the template."
    );
    if (plan.includeMc) {
      formatRules.push(
        "- Multiple Choice: list 4 labeled options (`A)` through `D)`) containing the 1 correct answer and 3 distinct distractors, followed by an explicit `Answer:` line (matching the correct option letter, e.g., `Answer: B`)."
      );
    }
    if (plan.types.includes("identification")) {
      formatRules.push(
        "- Identification: `Answer:` with the exact term; optional `Accepted Answers:` separated by `|`."
      );
    }
    if (plan.types.includes("modified_true_or_false")) {
      formatRules.push(
        "- Modified True or False: `Underlined:` (copied exactly from the statement), `Answer: True` or `Answer: False`, and a `Correction:` line whenever the answer is False."
      );
    }
    if (plan.types.includes("enumeration")) {
      formatRules.push(
        "- Enumeration: `Sequence:` with every expected item separated by `|`, then `Ordered: true` only when the order matters (otherwise `Ordered: false`). No `Answer:` line."
      );
    }
    if (plan.types.includes("matching")) {
      formatRules.push(
        "- Matching: one `Pairs:` line listing every `item = match` pair separated by `|`. No `Answer:` line."
      );
    }
  }

  return [
    "#### Plain Text Deliverable (Copyable Structured Text)",
    "- Provide a clean, human-readable, copyable reviewer formatted strictly so Folionz's plain-text importer parses every field accurately.",
    "- Include top metadata lines (`Title:`, `Subject:`, `Description:`, `Tags:`), then number every question (`1.`, `2.`, ...) separated by a blank line.",
    ...formatRules,
    config.includeExplanations
      ? "- Include `Explanation:` (only when it adds something new), `Difficulty:` (`easy`, `medium`, or `hard`), and `Source:` lines after the answer fields."
      : "- Include `Difficulty:` (`easy`, `medium`, or `hard`) and `Source:` lines after the answer fields (omit `Explanation:`).",
    ...(plan.hasTypedFormats
      ? [
          "- Use only the lines shown for each type, and keep every label (`Type:`, `Answer:`, `Accepted Answers:`, `Underlined:`, `Correction:`, `Sequence:`, `Ordered:`, `Pairs:`, `Explanation:`, `Difficulty:`, `Source:`) in English exactly as written.",
        ]
      : [
          "- Optional: Include `Answer Type:` (`single_word`, `short_phrase`, `numerical`, `definition`, `long_explanation`, `enumeration`, `ordered_sequence`, `procedure`, or `unordered_list`). For genuine ordered procedures or enumerations ONLY, add `Sequence: Item 1 | Item 2 | Item 3` and `Ordered: true` (or `false`). Never invent sequence data for normal questions.",
        ]),
    "- Keep `Answer:` strictly to the clean correct answer with no raw Markdown markers (`**`, `*`), no repeated labels, and no merged explanation/metadata.",
    "Required Plain Text template:",
    "```text",
    ...exampleLines,
    "```",
  ].join("\n");
}

const QUESTION_TYPE_RULES: Record<PromptQuestionType, string> = {
  multiple_choice:
    '- Multiple Choice (`"type": "multiple_choice"`): a question with one verified `answer` and EXACTLY 3 distinct, plausible incorrect `distractors`.',
  identification:
    '- Identification (`"type": "identification"`): a clue, definition, or description that points to exactly ONE answer — never something several terms could answer. `answer` is that term, name, or value in 1–4 words, because students type it. Add `acceptedAnswers` for genuine equivalents (abbreviations, alternate spellings). No distractors.',
  modified_true_or_false:
    '- Modified True or False (`"type": "modified_true_or_false"`): `question` is one declarative statement (not a question). `underlinedTerm` is the single key word or short phrase being judged, copied verbatim and appearing exactly once in the statement. `isTrue` is true or false. When false, `corrections` lists the 1–4 word replacement(s) for the underlined term that make the statement true; when true, use `"corrections": []`. Only the underlined term may be wrong — the rest of the statement must be accurate. Make roughly half of these statements true and half false. No distractors.',
  enumeration:
    '- Enumeration (`"type": "enumeration"`): the question states exactly how many items are expected (e.g., "Enumerate the 4 …"), and that number must equal the length of `items`. `items` lists every expected item (2–15), each 1–5 words and distinct. Set `ordered: true` only when the order matters (steps, stages, sequences). Only ask for complete lists the source actually gives. No distractors.',
  matching:
    '- Matching Type (`"type": "matching"`): the question is a unique instruction naming what to match (e.g., "Match each OSI layer with its main function."). `pairs` holds 3–8 `{ "prompt", "match" }` objects from the same topic; every prompt and every match is distinct, each `match` fits only its own prompt, and matches stay under about 12 words. No distractors.',
};

/**
 * Dynamically compiles a concise, zero-redundancy external AI prompt strictly matching
 * the user's selected JSON and/or Plain Text output configuration. Returns an empty string
 * when no output format is selected.
 */
export function generateExternalAiPrompt(config: AiPromptConfig): string {
  const formats = sanitizeOutputFormats(config.outputFormats);
  const selected = getSelectedOutputFormats(formats);
  if (selected.length === 0) {
    return "";
  }

  const safeCount = Math.min(200, Math.max(1, Math.round(config.questionCount || 25)));
  const language = config.language.trim() || "English";
  const subjectHint = config.subjectHint.trim();
  const plan = resolvePromptTypePlan(config, safeCount);

  const jsonFileSelected = formats.json.enabled && formats.json.delivery === "file";
  const jsonTextSelected = formats.json.enabled && formats.json.delivery === "text";
  const plainTextSelected = formats.plainText.enabled;
  const hasMultipleFormats = selected.length > 1;

  const distractorRules = plan.includeMc
    ? [
        ...(plan.hasTypedFormats
          ? []
          : [
              "- For EVERY question, provide EXACTLY 3 distinct, plausible incorrect distractors so it works seamlessly across Flashcards, Memorize, Practice Quiz, and Exam.",
            ]),
        "- No distractor may duplicate another distractor or match the correct answer (even with different capitalization or punctuation).",
        '- Avoid weak giveaways like "All of the above", "None of the above", or jokes, and match the length/style of the correct answer.',
      ].join("\n")
    : plan.flashcardOnly
      ? "- Do NOT generate multiple-choice distractors (Flashcards & Memorize mode only; never fabricate wrong choices)."
      : "";

  const explanationRule = config.includeExplanations
    ? [
        "- Explanations must teach something the question and answer do not already say: the reason or mechanism behind it, how it differs from a commonly confused term, a concrete example, or its effect. Keep each to 1–3 clear sentences grounded in the source.",
        "- NEVER restate or reword the question and answer as an explanation. Bad — Question: \"Which malware secretly collects information about users?\" Answer: \"Spyware\" Explanation: \"Spyware secretly gathers information about users.\" Good (when the source supports it) — \"It runs in the background without consent and sends data such as keystrokes to an attacker, while adware mainly shows unwanted ads.\"",
        "- Not every question needs an explanation. When the source gives nothing more to add (what an acronym stands for, simple terms, names, dates, or plain recall), leave the explanation blank (`\"\"` in JSON, or omit the `Explanation:` line in Plain Text) instead of writing filler.",
        "- Before finalizing, recheck every explanation: if removing the words already in the question and answer leaves nothing useful, rewrite it or leave it blank.",
      ].join("\n")
    : "- Omit explanations completely.";

  const typeMixLine = plan.flashcardOnly
    ? []
    : [
        plan.distribution.length === 1
          ? `- Question type: ${IMPORT_QUESTION_TYPE_LABELS[plan.distribution[0]!.type]} only`
          : `- Question types (exactly ${safeCount} in total): ${plan.distribution
              .map((d) => `${d.count} ${IMPORT_QUESTION_TYPE_LABELS[d.type]}`)
              .join(", ")}`,
      ];

  const sections: string[] = [
    "You are an expert study designer creating a high-accuracy reviewer for Folionz.",
    `Analyze ONLY the learning materials I attach or paste below and produce the exact requested Folionz output${hasMultipleFormats ? "s" : ""}.`,
    "",
    "### Configuration",
    `- Target question count: ${safeCount} unique questions${subjectHint ? `\n- Subject / topic focus: ${subjectHint}` : ""}`,
    ...typeMixLine,
    `- Language: ${language}`,
    `- Difficulty: ${DIFFICULTY_INSTRUCTIONS[config.difficulty]}`,
    `- Coverage: ${COVERAGE_INSTRUCTIONS[config.coverage]}`,
    `- Question style: ${STYLE_INSTRUCTIONS[config.questionStyle]}`,
    "",
    "### Strict Quality & Accuracy Rules",
    "- Ground every question, answer, and explanation strictly in the provided source materials. Never invent unsupported facts.",
    "- Every question must be unique and self-contained (no duplicate prompts or trivial rewordings).",
    "- Every question must have a verified, unambiguous correct answer.",
    "- Keep fields strictly separated: NEVER combine the correct answer, explanation, difficulty, or source reference into one field, and NEVER prepend labels like `Answer:` inside JSON values.",
    ...(plan.hasTypedFormats
      ? []
      : [
          "- Only attach structured `sequence` items when the source genuinely establishes an enumeration, classification list, or ordered procedure — never fabricate steps from paragraphs or single answers.",
        ]),
    ...(distractorRules ? [distractorRules] : []),
    explanationRule,
    "- Include a concise source reference (heading, slide, or page) whenever identifiable from the material; otherwise leave it blank.",
    `- Write all question content in ${language}, but keep JSON keys, \`"type"\` values, \`"difficulty"\` values, true/false values, and Plain Text labels in English exactly as shown in the templates.`,
    "- Clean plain text values only — avoid raw Markdown formatting symbols (`**`, `*`, `#`) and never output HTML tags or script snippets, while preserving exact scientific notation, formulas, units, and inequalities (e.g., `4°C or below`, `CO2`, `H2O`, `<=`).",
  ];

  if (!plan.flashcardOnly && (plan.hasTypedFormats || plan.types.length > 1)) {
    sections.push(
      "",
      "### Question Type Rules",
      "- Generate exactly the number of questions listed for each type, and label every question with its type.",
      ...(plan.types.length > 1
        ? [
            `- Group the questions by type in this order: ${plan.types
              .map((t) => IMPORT_QUESTION_TYPE_LABELS[t])
              .join(", then ")}.`,
          ]
        : []),
      ...plan.types.map((t) => QUESTION_TYPE_RULES[t])
    );
  }

  // Unified Question Bank (only when both JSON and Plain Text are selected)
  if (hasMultipleFormats) {
    sections.push(
      "",
      "### Unified Question Bank (Single Source of Truth)",
      `- Generate ONE canonical question bank of exactly ${safeCount} unique questions first, then serialize that EXACT same dataset into both requested formats below.`,
      `- Both outputs must preserve identical question counts (${safeCount}), question order, question wording, correct answers${plan.includeMc ? ", distractors" : ""}${config.includeExplanations ? ", explanations" : ""}, difficulty labels, source references, and reviewer metadata.`,
      "- NEVER generate independent question banks or different answer mappings for separate formats."
    );
  }

  // Exact Requested Deliverables & Redundancy Prevention
  sections.push(
    "",
    "### Exact Deliverables & Output Rules",
    `Provide ONLY the following output${hasMultipleFormats ? "s" : ""}:`,
    ...selected.map((item, idx) => `${idx + 1}. ${item.deliverableLabel}`)
  );

  if (jsonFileSelected && !plainTextSelected) {
    sections.push(
      "- Do NOT print the complete JSON content in the conversation when the downloadable file is created. Provide only the downloadable `.json` file and a minimal completion message.",
      "- File creation fallback: Prioritize creating an actual downloadable `.json` file. If your platform cannot generate downloadable files, explicitly disclose that limitation and provide valid, copyable JSON inside a single ```json code block as a fallback. Never fabricate download links or output both a downloadable file and its full inline JSON."
    );
  } else if (jsonFileSelected && plainTextSelected) {
    sections.push(
      "- Do NOT additionally display raw JSON content in the conversation when the downloadable `.json` file is created — deliver only the downloadable `.json` file and the copyable Plain Text reviewer.",
      "- File creation fallback: Prioritize creating an actual downloadable `.json` file. If your platform cannot generate downloadable files, explicitly disclose that limitation and provide valid, copyable JSON inside a single ```json code block alongside the Plain Text reviewer. Never fabricate download links."
    );
  } else if (jsonTextSelected && plainTextSelected) {
    sections.push(
      "- Present the JSON code block and the Plain Text reviewer as two clearly separated, copyable sections.",
      "- Do NOT create downloadable files."
    );
  } else if (jsonTextSelected) {
    sections.push(
      "- Return ONLY the valid, copyable JSON inside a single ```json code block with no unnecessary explanations or surrounding commentary.",
      "- Do NOT create a downloadable file."
    );
  } else if (plainTextSelected) {
    sections.push(
      "- Return ONLY the copyable structured Plain Text reviewer with no unnecessary surrounding commentary and no downloadable files."
    );
  }

  // Format-specific specifications — strictly ONLY for selected formats
  sections.push("", "### Format Specifications");

  if (formats.json.enabled) {
    sections.push(buildJsonSpecBlock(config, formats.json.delivery, subjectHint, plan));
  }
  if (formats.plainText.enabled) {
    if (formats.json.enabled) sections.push("");
    sections.push(buildPlainTextSpecBlock(config, plan));
  }

  sections.push(
    "",
    "### Completeness",
    `- Deliver all ${safeCount} questions. Never stop early, skip numbers, or use placeholders such as "...", "etc.", or "and so on".`,
    "- If you reach an output limit, stop only after a complete question, keep the output valid (close every bracket and brace), and state how many questions were delivered so I can ask for the rest.",
    "",
    "### Final Check Before Responding",
    plan.flashcardOnly || plan.distribution.length === 1
      ? `- The total is exactly ${safeCount} questions.`
      : `- The count for each type matches the list above (${plan.distribution
          .map((d) => `${d.count} ${IMPORT_QUESTION_TYPE_LABELS[d.type]}`)
          .join(", ")}) and the total is exactly ${safeCount}.`,
    ...(plan.includeMc
      ? ["- Every multiple-choice question has exactly 3 distractors, none equal to the answer or to each other."]
      : []),
    ...(plan.types.includes("modified_true_or_false")
      ? ["- Every Modified True or False underlined term appears exactly once in its statement, and every false item has a correction."]
      : []),
    ...(plan.types.includes("enumeration")
      ? ["- Every Enumeration question states a number that equals its item count."]
      : []),
    ...(plan.types.includes("matching")
      ? ["- Every Matching Type question has distinct prompts and distinct matches."]
      : []),
    ...(formats.json.enabled
      ? ["- The JSON parses as-is: double quotes only, no comments, no trailing commas."]
      : []),
    "- No two questions ask the same thing.",
    "",
    "Wait for or use my attached slides, PDF, notes, or pasted study material below."
  );

  return sections.join("\n");
}

export const SAMPLE_UNIVERSAL_REVIEWER_OBJECT = {
  schemaVersion: UNIVERSAL_REVIEWER_SCHEMA_VERSION,
  title: "Cell Biology — Cellular Respiration & ATP",
  description:
    "Core bioenergetics concepts covering glycolysis, the citric acid cycle, oxidative phosphorylation, and enzyme regulation.",
  subject: "Biology",
  tags: ["biology", "respiration", "midterms"],
  questions: [
    {
      question:
        "Which organelle synthesizes most cellular ATP via oxidative phosphorylation in eukaryotic cells?",
      answer: "Mitochondrion",
      distractors: [
        "Golgi apparatus",
        "Smooth endoplasmic reticulum",
        "Peroxisome",
      ],
      explanation:
        "The inner mitochondrial membrane houses the electron transport chain and ATP synthase complexes that drive chemiosmosis.",
      difficulty: "easy",
      sourceReference: "Chapter 9 — Cellular Respiration, p. 174",
    },
    {
      question:
        "Where does glycolysis take place inside both prokaryotic and eukaryotic cells?",
      answer: "Cytosol",
      distractors: [
        "Mitochondrial matrix",
        "Thylakoid lumen",
        "Nuclear envelope",
      ],
      explanation:
        "Glycolysis is an anaerobic ten-step pathway occurring in the cytosol that converts glucose into two pyruvate molecules.",
      difficulty: "easy",
      sourceReference: "Chapter 9 — Glycolysis Overview, p. 176",
    },
    {
      question:
        "What is the final electron acceptor at the end of the aerobic mitochondrial electron transport chain?",
      answer: "Molecular oxygen (O2)",
      distractors: ["NAD+", "Pyruvate", "Carbon dioxide (CO2)"],
      explanation:
        "Oxygen accepts low-energy electrons and combines with hydrogen ions to form water (H2O), sustaining electron flow.",
      difficulty: "medium",
      sourceReference: "Chapter 9 — Oxidative Phosphorylation, p. 183",
    },
    {
      question:
        "Which enzyme is the primary allosteric pacemaker controlling the rate of glycolysis?",
      answer: "Phosphofructokinase (PFK-1)",
      distractors: ["ATP synthase", "Rubisco", "DNA polymerase III"],
      explanation:
        "PFK-1 catalyzes the committed step of glycolysis and is inhibited by high ATP and citrate levels while activated by AMP.",
      difficulty: "hard",
      sourceReference: "Chapter 9 — Metabolic Regulation, p. 188",
    },
  ],
};

export const SAMPLE_UNIVERSAL_REVIEWER_JSON = JSON.stringify(
  SAMPLE_UNIVERSAL_REVIEWER_OBJECT,
  null,
  2
);

export const SAMPLE_UNIVERSAL_REVIEWER_TXT = [
  "Title: Cell Biology — Cellular Respiration & ATP",
  "Subject: Biology",
  "Description: Core bioenergetics concepts covering glycolysis, oxidative phosphorylation, and metabolic regulation.",
  "Tags: biology, respiration, midterms",
  "",
  "1. Which organelle synthesizes most cellular ATP via oxidative phosphorylation in eukaryotic cells?",
  "A) Golgi apparatus",
  "B) Mitochondrion",
  "C) Smooth endoplasmic reticulum",
  "D) Peroxisome",
  "Answer: B",
  "Explanation: The inner mitochondrial membrane houses the electron transport chain and ATP synthase complexes that drive chemiosmosis.",
  "Difficulty: easy",
  "Source: Chapter 9 — Cellular Respiration, p. 174",
  "",
  "2. Where does glycolysis take place inside both prokaryotic and eukaryotic cells?",
  "A) Mitochondrial matrix",
  "B) Thylakoid lumen",
  "C) Cytosol",
  "D) Nuclear envelope",
  "Answer: C",
  "Explanation: Glycolysis is an anaerobic ten-step pathway occurring in the cytosol that converts glucose into two pyruvate molecules.",
  "Difficulty: easy",
  "Source: Chapter 9 — Glycolysis Overview, p. 176",
  "",
  "3. What is the final electron acceptor at the end of the aerobic mitochondrial electron transport chain?",
  "A) Molecular oxygen (O2)",
  "B) NAD+",
  "C) Pyruvate",
  "D) Carbon dioxide (CO2)",
  "Answer: A",
  "Explanation: Oxygen accepts low-energy electrons and combines with hydrogen ions to form water (H2O), sustaining electron flow.",
  "Difficulty: medium",
  "Source: Chapter 9 — Oxidative Phosphorylation, p. 183",
].join("\n");
