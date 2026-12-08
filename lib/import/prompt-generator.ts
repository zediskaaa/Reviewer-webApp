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

export interface AiPromptConfig {
  questionCount: number;
  difficulty: PromptDifficulty;
  language: string;
  coverage: PromptCoverage;
  questionStyle: PromptQuestionStyle;
  includeExplanations: boolean;
  includeDistractors: boolean;
  subjectHint: string;
}

export const DEFAULT_AI_PROMPT_CONFIG: AiPromptConfig = {
  questionCount: 20,
  difficulty: "mixed",
  language: "English",
  coverage: "exam_high_yield",
  questionStyle: "mixed",
  includeExplanations: true,
  includeDistractors: true,
  subjectHint: "",
};

const DIFFICULTY_INSTRUCTIONS: Record<PromptDifficulty, string> = {
  mixed:
    "Mix difficulty evenly across easy (foundational recall), medium (comprehension & comparisons), and hard (application, edge cases, and synthesis). Label each question as easy, medium, or hard.",
  easy:
    'Focus on clear foundational recall, core terminology, and key definitions. Set each question\'s "difficulty" to "easy".',
  medium:
    'Focus on conceptual understanding, relationships, and comparisons. Set each question\'s "difficulty" to "medium".',
  hard:
    'Focus on analytical application, clinical/practical scenarios, tricky distinctions, and multi-step reasoning. Set each question\'s "difficulty" to "hard".',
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

export function generateExternalAiPrompt(config: AiPromptConfig): string {
  const safeCount = Math.min(200, Math.max(1, Math.round(config.questionCount || 20)));
  const language = config.language.trim() || "English";
  const subjectHint = config.subjectHint.trim();

  const schemaExampleQuestion = config.includeDistractors
    ? `    {
      "question": "Clear, self-contained question strictly based on the attached material?",
      "answer": "Exact verified correct answer",
      "distractors": [
        "Plausible incorrect option 1",
        "Plausible incorrect option 2",
        "Plausible incorrect option 3"
      ]${
        config.includeExplanations
          ? ',\n      "explanation": "Concise explanation grounded in the source material."'
          : ""
      },
      "difficulty": "medium",
      "sourceReference": "Section / Slide / Page reference from the material"
    }`
    : `    {
      "question": "Clear, self-contained active-recall question strictly based on the attached material?",
      "answer": "Exact verified correct answer",
      "distractors": []${
        config.includeExplanations
          ? ',\n      "explanation": "Concise explanation grounded in the source material."'
          : ""
      },
      "difficulty": "medium",
      "sourceReference": "Section / Slide / Page reference from the material"
    }`;

  const distractorRules = config.includeDistractors
    ? [
        '- For EVERY question, provide `"distractors"` with EXACTLY 3 distinct, plausible incorrect answers.',
        "- None of the 3 distractors may duplicate each other or match the correct answer (even with different capitalization or punctuation).",
        '- Avoid weak giveaways like "All of the above", "None of the above", or obviously absurd jokes.',
        "- Keep distractor length and grammatical style consistent with the correct answer.",
      ].join("\n")
    : '- Set `"distractors": []` for every question (optimized for Flashcards and Memorize mode; do not fabricate multiple-choice options).';

  const explanationRule = config.includeExplanations
    ? '- Include a concise, source-grounded `"explanation"` (1–3 sentences) clarifying why the answer is correct.'
    : '- Omit `"explanation"` or leave it as an empty string `""`.';

  return [
    "You are an expert study designer creating a high-accuracy reviewer for Folionz.",
    "Analyze ONLY the learning materials I attach or paste below and generate a structured question bank in strict Folionz JSON format.",
    "",
    "### Configuration",
    `- Target question count: ${safeCount} unique questions${subjectHint ? `\n- Subject / topic focus: ${subjectHint}` : ""}`,
    `- Language: ${language}`,
    `- Difficulty: ${DIFFICULTY_INSTRUCTIONS[config.difficulty]}`,
    `- Coverage: ${COVERAGE_INSTRUCTIONS[config.coverage]}`,
    `- Question style: ${STYLE_INSTRUCTIONS[config.questionStyle]}`,
    "",
    "### Strict Quality & Accuracy Rules",
    "- Ground every question, answer, and explanation strictly in the provided source materials. Never invent unsupported facts or external trivia.",
    "- Every question must be unique (no duplicate prompts or trivial rewordings of the same fact).",
    "- Keep each question self-contained so it makes sense without seeing surrounding questions.",
    distractorRules,
    explanationRule,
    '- Include `"sourceReference"` (e.g., heading, slide number, or page) whenever identifiable from the material; otherwise use `""`.',
    "- Plain text only inside JSON string values — no raw HTML tags or script snippets.",
    "",
    "### Required Output Format (Strict Valid JSON)",
    `Return ONLY a single \`\`\`json code block matching Folionz Universal Reviewer Schema v${UNIVERSAL_REVIEWER_SCHEMA_VERSION} with zero commentary before or after the block, no trailing commas, and properly escaped quotes:`,
    "",
    "```json",
    "{",
    `  "schemaVersion": "${UNIVERSAL_REVIEWER_SCHEMA_VERSION}",`,
    '  "title": "Concise Reviewer Title",',
    '  "description": "1-2 sentence summary of what this reviewer covers.",',
    `  "subject": "${subjectHint || "Detected Subject Name"}",`,
    '  "tags": ["tag-one", "tag-two"],',
    '  "questions": [',
    schemaExampleQuestion,
    "  ]",
    "}",
    "```",
    "",
    "Wait for or use my attached slides, PDF, notes, or pasted study material below.",
  ].join("\n");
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

export interface SchemaFieldDoc {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export const SCHEMA_DOCUMENTATION_FIELDS: SchemaFieldDoc[] = [
  {
    name: "schemaVersion",
    type: `"${UNIVERSAL_REVIEWER_SCHEMA_VERSION}"`,
    required: true,
    description: "Version identifier used to validate import compatibility.",
  },
  {
    name: "title",
    type: "string (1–240 chars)",
    required: true,
    description: "Title of the imported reviewer.",
  },
  {
    name: "description",
    type: "string (optional)",
    required: false,
    description: "Short overview displayed at the top of the reviewer notes.",
  },
  {
    name: "subject",
    type: "string (optional)",
    required: false,
    description: "Suggested subject name when creating a new reviewer.",
  },
  {
    name: "tags",
    type: "string[] (max 10)",
    required: false,
    description: "Topic or exam tags applied to the reviewer and questions.",
  },
  {
    name: "questions[].question",
    type: "string (1–2000 chars)",
    required: true,
    description: "Question prompt used across Flashcards, Memorize, Quiz, and Exam.",
  },
  {
    name: "questions[].answer",
    type: "string (1–500 chars)",
    required: true,
    description: "Verified correct answer for all study modes.",
  },
  {
    name: "questions[].distractors",
    type: "string[] (3 distinct items)",
    required: false,
    description:
      "Three distinct wrong choices. Questions with 3 valid distractors unlock Practice Quiz & Exam; questions without them stay available for Flashcards & Memorize.",
  },
  {
    name: "questions[].explanation",
    type: "string (optional)",
    required: false,
    description: "Shown after revealing a flashcard or checking a quiz/exam answer.",
  },
  {
    name: "questions[].difficulty",
    type: '"easy" | "medium" | "hard"',
    required: false,
    description: "Optional difficulty metadata preserved cleanly as a study tag.",
  },
  {
    name: "questions[].sourceReference",
    type: "string (optional)",
    required: false,
    description: "Optional chapter, slide, or page reference appended for traceability.",
  },
];
