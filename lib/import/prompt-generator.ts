import { UNIVERSAL_REVIEWER_SCHEMA_VERSION } from "@/lib/import/schema";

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
export type OutputFormatId = "json" | "csv" | "plainText";

export interface PromptOutputFormatsConfig {
  json: {
    enabled: boolean;
    delivery: OutputDeliveryMode;
  };
  csv: {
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
}

export const DEFAULT_OUTPUT_FORMATS: PromptOutputFormatsConfig = {
  json: { enabled: true, delivery: "file" },
  csv: { enabled: false, delivery: "file" },
  plainText: { enabled: false },
};

export const SELECT_ALL_OUTPUT_FORMATS: PromptOutputFormatsConfig = {
  json: { enabled: true, delivery: "file" },
  csv: { enabled: true, delivery: "file" },
  plainText: { enabled: true },
};

export const DEFAULT_AI_PROMPT_CONFIG: AiPromptConfig & {
  outputFormats: PromptOutputFormatsConfig;
} = {
  questionCount: 20,
  difficulty: "mixed",
  language: "English",
  coverage: "exam_high_yield",
  questionStyle: "mixed",
  includeExplanations: true,
  includeDistractors: true,
  subjectHint: "",
  outputFormats: DEFAULT_OUTPUT_FORMATS,
};

export interface SelectedOutputFormatDescriptor {
  id: OutputFormatId;
  delivery: OutputDeliveryMode;
  shortLabel: string;
  deliverableLabel: string;
}

export function sanitizeOutputFormats(
  raw?: Partial<PromptOutputFormatsConfig> | null
): PromptOutputFormatsConfig {
  if (!raw || typeof raw !== "object") {
    return {
      json: { ...DEFAULT_OUTPUT_FORMATS.json },
      csv: { ...DEFAULT_OUTPUT_FORMATS.csv },
      plainText: { ...DEFAULT_OUTPUT_FORMATS.plainText },
    };
  }
  return {
    json: {
      enabled:
        typeof raw.json?.enabled === "boolean"
          ? raw.json.enabled
          : DEFAULT_OUTPUT_FORMATS.json.enabled,
      delivery: raw.json?.delivery === "text" ? "text" : "file",
    },
    csv: {
      enabled:
        typeof raw.csv?.enabled === "boolean"
          ? raw.csv.enabled
          : DEFAULT_OUTPUT_FORMATS.csv.enabled,
      delivery: raw.csv?.delivery === "text" ? "text" : "file",
    },
    plainText: {
      enabled:
        typeof raw.plainText?.enabled === "boolean"
          ? raw.plainText.enabled
          : DEFAULT_OUTPUT_FORMATS.plainText.enabled,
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
      shortLabel: safe.json.delivery === "file" ? "JSON file (.json)" : "JSON text",
      deliverableLabel:
        safe.json.delivery === "file"
          ? "One downloadable `.json` file (`folionz-reviewer.json`)"
          : "One copyable JSON code block (` ```json `)",
    });
  }

  if (safe.csv.enabled) {
    selected.push({
      id: "csv",
      delivery: safe.csv.delivery,
      shortLabel: safe.csv.delivery === "file" ? "CSV file (.csv)" : "CSV text",
      deliverableLabel:
        safe.csv.delivery === "file"
          ? "One downloadable `.csv` file (`folionz-reviewer.csv`)"
          : "One copyable CSV code block (` ```csv `)",
    });
  }

  if (safe.plainText.enabled) {
    selected.push({
      id: "plainText",
      delivery: "text",
      shortLabel: "Plain Text",
      deliverableLabel: "One copyable structured Plain Text reviewer",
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
  return safe.json.enabled && safe.csv.enabled && safe.plainText.enabled;
}

export function formatOutputSelectionSummary(
  formats?: PromptOutputFormatsConfig | null
): string {
  const selected = getSelectedOutputFormats(formats);
  if (selected.length === 0) {
    return "No output format selected";
  }
  return selected.map((item) => item.shortLabel).join(" · ");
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

function buildJsonSpecBlock(
  config: AiPromptConfig,
  delivery: OutputDeliveryMode,
  subjectHint: string
): string {
  const exampleQuestion = config.includeDistractors
    ? [
        "    {",
        '      "question": "Clear, self-contained question strictly based on the material?",',
        '      "answer": "Exact verified correct answer",',
        '      "distractors": ["Plausible wrong choice 1", "Plausible wrong choice 2", "Plausible wrong choice 3"],',
        ...(config.includeExplanations
          ? ['      "explanation": "Concise source-grounded explanation.",']
          : []),
        '      "difficulty": "medium",',
        '      "sourceReference": "Section / Slide / Page reference"',
        "    }",
      ].join("\n")
    : [
        "    {",
        '      "question": "Clear, self-contained active-recall question strictly based on the material?",',
        '      "answer": "Exact verified correct answer",',
        '      "distractors": [],',
        ...(config.includeExplanations
          ? ['      "explanation": "Concise source-grounded explanation.",']
          : []),
        '      "difficulty": "medium",',
        '      "sourceReference": "Section / Slide / Page reference"',
        "    }",
      ].join("\n");

  const deliveryDirective =
    delivery === "file"
      ? [
          "#### JSON Deliverable (Downloadable `.json` File)",
          `- Create and provide an actual downloadable UTF-8 \`.json\` file (e.g., \`folionz-reviewer.json\`) strictly matching Folionz Universal Reviewer Schema v${UNIVERSAL_REVIEWER_SCHEMA_VERSION}.`,
          "- Do NOT print the complete JSON content in the conversation when the downloadable file is created.",
        ]
      : [
          "#### JSON Deliverable (Copyable JSON Text)",
          `- Return valid, copyable JSON strictly matching Folionz Universal Reviewer Schema v${UNIVERSAL_REVIEWER_SCHEMA_VERSION} inside a single \`\`\`json code block, with zero unnecessary commentary, no trailing commas, and properly escaped quotes.`,
          "- Do NOT create a downloadable `.json` file.",
        ];

  return [
    ...deliveryDirective,
    "Required JSON structure:",
    "```json",
    "{",
    `  "schemaVersion": "${UNIVERSAL_REVIEWER_SCHEMA_VERSION}",`,
    '  "title": "Concise Reviewer Title",',
    '  "description": "1-2 sentence summary of the reviewer.",',
    `  "subject": "${subjectHint || "Detected Subject Name"}",`,
    '  "tags": ["tag-one", "tag-two"],',
    '  "questions": [',
    exampleQuestion,
    "  ]",
    "}",
    "```",
  ].join("\n");
}

function buildCsvSpecBlock(
  config: AiPromptConfig,
  delivery: OutputDeliveryMode
): string {
  const columns = [
    "title",
    "subject",
    "description",
    "question",
    "answer",
    ...(config.includeDistractors
      ? ["distractor_1", "distractor_2", "distractor_3"]
      : []),
    ...(config.includeExplanations ? ["explanation"] : []),
    "difficulty",
    "source_reference",
    "tags",
  ];
  const headerLine = columns.join(",");

  const deliveryDirective =
    delivery === "file"
      ? [
          "#### CSV Deliverable (Downloadable `.csv` File)",
          "- Create and provide an actual downloadable UTF-8 `.csv` file (e.g., `folionz-reviewer.csv`) following Folionz's exact CSV schema.",
          "- Do NOT print the complete CSV content in the conversation when the downloadable file is created.",
        ]
      : [
          "#### CSV Deliverable (Copyable CSV Text)",
          "- Return valid, copyable UTF-8 CSV inside a single ```csv code block, with zero unnecessary commentary.",
          "- Do NOT create a downloadable `.csv` file.",
        ];

  return [
    ...deliveryDirective,
    `- Exact header row: \`${headerLine}\``,
    "- Encoding & escaping: UTF-8, comma-delimited (RFC 4180). Wrap any cell containing commas, double quotes, or line breaks in double quotes (`\"...\"`) and escape internal quotes by doubling them (`\"\"`).",
    '- Repeat the same `title`, `subject`, and `description` values on every row, and separate multiple tags with `|` (e.g., `"biology|midterms"`).',
    config.includeDistractors
      ? "- Fill `distractor_1`, `distractor_2`, and `distractor_3` on every row with 3 distinct incorrect answers."
      : "- Do not add distractor columns; keep each row focused on Question + Answer for Flashcards & Memorize.",
  ].join("\n");
}

function buildPlainTextSpecBlock(config: AiPromptConfig): string {
  const exampleLines = config.includeDistractors
    ? [
        "Title: Concise Reviewer Title",
        "Subject: Detected Subject Name",
        "Description: 1-2 sentence summary of the reviewer.",
        "Tags: tag-one, tag-two",
        "",
        "1. Clear, self-contained question strictly based on the material?",
        "A) Plausible wrong choice 1",
        "B) Exact verified correct answer",
        "C) Plausible wrong choice 2",
        "D) Plausible wrong choice 3",
        "Answer: B",
        ...(config.includeExplanations
          ? ["Explanation: Concise source-grounded explanation."]
          : []),
        "Difficulty: medium",
        "Source: Section / Slide / Page reference",
      ]
    : [
        "Title: Concise Reviewer Title",
        "Subject: Detected Subject Name",
        "Description: 1-2 sentence summary of the reviewer.",
        "Tags: tag-one, tag-two",
        "",
        "1. Clear, self-contained active-recall question strictly based on the material?",
        "Answer: Exact verified correct answer",
        ...(config.includeExplanations
          ? ["Explanation: Concise source-grounded explanation."]
          : []),
        "Difficulty: medium",
        "Source: Section / Slide / Page reference",
      ];

  return [
    "#### Plain Text Deliverable (Copyable Structured Text)",
    "- Provide a clean, human-readable, copyable reviewer formatted strictly so Folionz's text importer parses every field accurately.",
    "- Include top metadata lines (`Title:`, `Subject:`, `Description:`, `Tags:`), then number every question (`1.`, `2.`, ...) separated by a blank line.",
    config.includeDistractors
      ? "- For every question, list 4 labeled options (`A)` through `D)`) containing the 1 correct answer and 3 distinct distractors, followed by an explicit `Answer:` line (matching the correct option letter, e.g., `Answer: B`)."
      : "- Follow every question directly with an explicit `Answer:` line (do not fabricate A–D choices).",
    config.includeExplanations
      ? "- Include `Explanation:`, `Difficulty:` (`easy`, `medium`, or `hard`), and `Source:` lines after `Answer:`."
      : "- Include `Difficulty:` (`easy`, `medium`, or `hard`) and `Source:` lines after `Answer:` (omit `Explanation:`).",
    "Required Plain Text template:",
    "```text",
    ...exampleLines,
    "```",
  ].join("\n");
}

/**
 * Dynamically compiles a concise, zero-redundancy external AI prompt strictly matching
 * the user's selected output formats and delivery preferences. Returns an empty string
 * when no output format is selected.
 */
export function generateExternalAiPrompt(config: AiPromptConfig): string {
  const formats = sanitizeOutputFormats(config.outputFormats);
  const selected = getSelectedOutputFormats(formats);
  if (selected.length === 0) {
    return "";
  }

  const safeCount = Math.min(200, Math.max(1, Math.round(config.questionCount || 20)));
  const language = config.language.trim() || "English";
  const subjectHint = config.subjectHint.trim();

  const hasFileOutput = selected.some((item) => item.delivery === "file");
  const hasMultipleFormats = selected.length > 1;
  const isSingleTextOnly =
    selected.length === 1 && selected[0]!.delivery === "text";

  const distractorRules = config.includeDistractors
    ? [
        "- For EVERY question, provide EXACTLY 3 distinct, plausible incorrect distractors so it works seamlessly across Flashcards, Memorize, Practice Quiz, and Exam.",
        "- No distractor may duplicate another distractor or match the correct answer (even with different capitalization or punctuation).",
        '- Avoid weak giveaways like "All of the above", "None of the above", or jokes, and match the length/style of the correct answer.',
      ].join("\n")
    : "- Do NOT generate multiple-choice distractors (Flashcards & Memorize mode only; never fabricate wrong choices).";

  const explanationRule = config.includeExplanations
    ? "- Include a concise, source-grounded explanation (1–3 sentences) clarifying why the answer is correct."
    : "- Omit explanations completely.";

  const sections: string[] = [
    "You are an expert study designer creating a high-accuracy reviewer for Folionz.",
    `Analyze ONLY the learning materials I attach or paste below and produce the exact requested Folionz output${hasMultipleFormats ? "s" : ""}.`,
    "",
    "### Configuration",
    `- Target question count: ${safeCount} unique questions${subjectHint ? `\n- Subject / topic focus: ${subjectHint}` : ""}`,
    `- Language: ${language}`,
    `- Difficulty: ${DIFFICULTY_INSTRUCTIONS[config.difficulty]}`,
    `- Coverage: ${COVERAGE_INSTRUCTIONS[config.coverage]}`,
    `- Question style: ${STYLE_INSTRUCTIONS[config.questionStyle]}`,
    "",
    "### Strict Quality & Accuracy Rules",
    "- Ground every question, answer, and explanation strictly in the provided source materials. Never invent unsupported facts.",
    "- Every question must be unique and self-contained (no duplicate prompts or trivial rewordings).",
    "- Every question must have a verified, unambiguous correct answer.",
    distractorRules,
    explanationRule,
    "- Include a concise source reference (heading, slide, or page) whenever identifiable from the material; otherwise leave it blank.",
    "- Plain text values only — never output raw HTML tags or script snippets.",
  ];

  // Single Source of Truth (only when 2+ formats are selected)
  if (hasMultipleFormats) {
    sections.push(
      "",
      "### Single Source of Truth (Multi-Format Consistency)",
      `- Generate ONE canonical question bank of exactly ${safeCount} unique questions first, then serialize that EXACT same dataset into every requested format below.`,
      `- All ${selected.length} outputs must share identical question counts (${safeCount}), question wording, correct answers${config.includeDistractors ? ", distractors" : ""}${config.includeExplanations ? ", explanations" : ""}, difficulty labels, source references, and reviewer metadata.`,
      "- NEVER independently regenerate different questions or different answer mappings for separate formats."
    );
  }

  // Exact Requested Deliverables & Redundancy Prevention
  sections.push(
    "",
    "### Exact Deliverables & Redundancy Rules",
    "Provide ONLY the following output" + (hasMultipleFormats ? "s" : "") + ":",
    ...selected.map((item, idx) => `${idx + 1}. ${item.deliverableLabel}`)
  );

  if (hasFileOutput) {
    sections.push(
      "- Do NOT print the full contents of any downloadable file inline in the conversation. Deliver the file only — never output both a downloadable file and its full inline text.",
      "- File creation fallback: Prioritize creating real downloadable file(s). If your platform cannot generate real downloadable files, clearly disclose that limitation and provide the exact corresponding import-compatible fenced code block as a fallback. Never fabricate download links or pretend a file was created."
    );
  }

  if (isSingleTextOnly) {
    sections.push(
      "- Return ONLY the requested copyable output with no extra introductory or closing commentary and no downloadable file."
    );
  }

  // Format-specific specifications — strictly ONLY for selected formats
  sections.push("", "### Format Specifications");

  if (formats.json.enabled) {
    sections.push(buildJsonSpecBlock(config, formats.json.delivery, subjectHint));
  }
  if (formats.csv.enabled) {
    if (formats.json.enabled) sections.push("");
    sections.push(buildCsvSpecBlock(config, formats.csv.delivery));
  }
  if (formats.plainText.enabled) {
    if (formats.json.enabled || formats.csv.enabled) sections.push("");
    sections.push(buildPlainTextSpecBlock(config));
  }

  sections.push(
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

export const SAMPLE_UNIVERSAL_REVIEWER_CSV = [
  "title,subject,question,answer,distractor_1,distractor_2,distractor_3,explanation,difficulty,source_reference,tags",
  '"Cell Biology — Cellular Respiration & ATP","Biology","Which organelle synthesizes most cellular ATP via oxidative phosphorylation?","Mitochondrion","Golgi apparatus","Smooth endoplasmic reticulum","Peroxisome","The inner mitochondrial membrane houses the electron transport chain and ATP synthase.","easy","Chapter 9, p. 174","biology|respiration"',
  '"Cell Biology — Cellular Respiration & ATP","Biology","Where does glycolysis occur in eukaryotic cells?","Cytosol","Mitochondrial matrix","Thylakoid lumen","Lysosome","Glycolysis occurs in the cytosol without requiring oxygen.","easy","Chapter 9, p. 176","biology|respiration"',
  '"Cell Biology — Cellular Respiration & ATP","Biology","Define chemiosmosis in one concise statement.","The coupling of proton gradient flow across a membrane to ATP synthesis via ATP synthase.",,,,"Open-ended flashcard item without distractors — ready for Flashcards and Memorize.","medium","Chapter 9, p. 184","biology|respiration"',
].join("\n");

export const SAMPLE_UNIVERSAL_REVIEWER_TXT = [
  "Title: Cell Biology — Quick Review",
  "Subject: Biology",
  "Tags: biology, respiration",
  "",
  "1. Which organelle synthesizes most cellular ATP via oxidative phosphorylation?",
  "A) Golgi apparatus",
  "B) Mitochondrion",
  "C) Smooth endoplasmic reticulum",
  "D) Peroxisome",
  "Answer: B",
  "Explanation: The inner mitochondrial membrane contains the electron transport chain and ATP synthase.",
  "Difficulty: easy",
  "Source: Chapter 9, p. 174",
  "",
  "2. What is the net ATP gain from glycolysis per molecule of glucose?",
  "Answer: 2 ATP",
  "Explanation: Glycolysis invests 2 ATP and generates 4 ATP, leaving a net yield of 2 ATP plus 2 NADH.",
  "Difficulty: medium",
  "Source: Chapter 9, p. 177",
].join("\n");
