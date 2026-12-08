export type MemorizeMode =
  | "progressive"
  | "first_letter"
  | "type_memory"
  | "sequence"
  | "guided";

export type MemorizeConcreteMode =
  | "progressive"
  | "first_letter"
  | "type_memory"
  | "sequence";

export type ProgressiveHideLevel = 0 | 25 | 50 | 75 | 100;

export type MemorizeDifficultySetting = "adaptive" | ProgressiveHideLevel;

export type MemorizeMaskStrategy = "random" | "keywords" | "adaptive";

export type MemorizeEvaluationKind = "self_reported" | "evaluated";

export type FirstLetterClueLevel = "full" | "keywords" | "minimal";

export type TypeCheckMethod = "exact" | "keywords";

export type MemorizeAnswerType =
  | "single_word"
  | "short_phrase"
  | "numerical"
  | "definition"
  | "long_explanation"
  | "enumeration"
  | "ordered_sequence"
  | "procedure"
  | "unordered_list"
  | "passage";

export type MemorizeContentScope =
  | "answer_only"
  | "explanation_only"
  | "answer_and_explanation";

export type MemorizeDifficultyBadge = "easy" | "medium" | "hard";

export interface MemorizePreferences {
  smartShuffle: boolean;
  maskStrategy: MemorizeMaskStrategy;
  adaptiveFirstLetter: boolean;
  guidedAutoAdjust: boolean;
  /** Which field(s) to memorize when studying structured Q&A reviewers (default: "answer_only") */
  contentScope?: MemorizeContentScope;
}

export type MemorizeLearningState =
  | "new"
  | "learning"
  | "difficult"
  | "reviewing"
  | "mastered";

export type MemorizeSourceKind =
  | "selection"
  | "paragraph"
  | "section"
  | "reviewer"
  | "reviewers"
  | "topics"
  | "subjects"
  | "manual";

export type MemorizeSessionStrategy =
  | "due"
  | "continue"
  | "difficult"
  | "new"
  | "random"
  | "selected";

export type MemorizeItemKind =
  | "passage"
  | "definition"
  | "sequence"
  | "enumeration";

export type GuidedStage =
  | "study"
  | "progressive"
  | "progressive_25"
  | "progressive_50"
  | "progressive_75"
  | "first_letter"
  | "type_memory"
  | "review_mistakes"
  | "complete";

export interface MemorizeItem {
  /** Stable deterministic ID derived from source + section/index or custom UUID */
  id: string;
  title: string;
  /** Clean primary memorization text ONLY (never includes metadata, Answer: prefixes, or explanations by default) */
  text: string;
  /** Deterministic content fingerprint used to detect reviewer edits */
  contentHash: string;
  kind: MemorizeItemKind;
  /** True when extracted from a structured Q&A reviewer item (question prompt + separated answer) */
  isQuestionItem?: boolean;
  /** Separated clean answer text (mirrors `text` for Q&A items) */
  answer?: string;
  /** Optional acceptable equivalent answer variants for deterministic Type checking */
  acceptedAnswers?: string[];
  /** Supplementary explanation (displayed after reveal/evaluation unless opted into Memorization Content) */
  explanation?: string;
  /** Supplementary difficulty label (never part of recall exercises) */
  difficulty?: MemorizeDifficultyBadge;
  /** Supplementary source reference (never part of recall exercises) */
  sourceReference?: string;
  /** Explicit structured answer classification when provided or detected from authentic list structure */
  answerType?: MemorizeAnswerType;
  /** True ONLY when `sequenceItems` came from an authentic structured list/enumeration/procedure */
  hasExplicitSequence?: boolean;
  /** Populated ONLY for genuine sequence/enumeration items */
  sequenceItems?: string[];
  /** True for ordered steps/layers/timelines; false for unordered enumerations */
  orderRequired?: boolean;
  /** Optional column header names when extracted from a structured table (never mixed into sequence items) */
  tableHeaders?: string[];
  /** Auto-extracted or user-defined keywords for Keywords-only checking & priority hiding */
  keywords: string[];
  sourceKind: MemorizeSourceKind;
  reviewerId?: string;
  reviewerTitle?: string;
  topicId?: string;
  topicName?: string;
  subjectId?: string;
  subjectName?: string;
  sectionIndex?: number;
  createdAt?: number;
}

export interface MemorizeCustomItem {
  id: string;
  title: string;
  text: string;
  kind: MemorizeItemKind;
  sequenceItems?: string[];
  orderRequired?: boolean;
  keywords?: string[];
  subjectId?: string;
  topicId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemorizeTypeCheckOptions {
  method: TypeCheckMethod;
  ignoreCase: boolean;
  ignorePunctuation: boolean;
  allowMinorSpelling: boolean;
  customKeywords?: string[];
}

export interface MemorizeConfig {
  mode: MemorizeMode;
  difficulty: MemorizeDifficultySetting;
  keywordPriorityHiding: boolean;
  smartShuffle?: boolean;
  maskStrategy?: MemorizeMaskStrategy;
  adaptiveFirstLetter?: boolean;
  guidedAutoAdjust?: boolean;
  /** Defaults to `"answer_only"` so Memorize focuses cleanly on the answer unless opted in */
  contentScope?: MemorizeContentScope;
  firstLetterClueLevel: FirstLetterClueLevel;
  checking: MemorizeTypeCheckOptions;
  strategy: MemorizeSessionStrategy;
  sessionSize: number;
  orderRequiredOverride?: boolean;
}

export interface MemorizeProgressRecord {
  itemId: string;
  title: string;
  sourceLabel?: string;
  reviewerId?: string;
  topicId?: string;
  subjectId?: string;
  contentHash: string;
  contentChanged?: boolean;
  state: MemorizeLearningState;
  lastMode: MemorizeConcreteMode;
  recommendedHideLevel: ProgressiveHideLevel;
  attempts: number;
  independentRecalls: number;
  assistedRecalls: number;
  incorrectAttempts: number;
  consecutiveIndependent: number;
  totalHintsUsed: number;
  lastAccuracy: number;
  bestAccuracy: number;
  intervalDays: number;
  lastReviewedAt: number;
  lastIndependentAt: number;
  nextReviewAt: number;
  startedAt: number;
  /** Normalized word keys that the learner struggled with (hinted or missed) */
  struggledWords?: Record<string, number>;
  /** Distinguishes self-reported ratings from automatically evaluated recall */
  lastEvaluationKind?: MemorizeEvaluationKind;
  /** True when the most recent recorded recall relied on hints, reveal, or answer bank */
  lastRecallWasAssisted?: boolean;
  /** Focused mistake-practice count tracked separately from full independent recall */
  focusedPracticeCount?: number;
}

export interface MemorizeRecallOutcome {
  mode: MemorizeConcreteMode;
  /** 0..100 accuracy */
  accuracy: number;
  hintsUsed: number;
  /** True ONLY when the user genuinely recalled without revealing everything passively */
  wasIndependent: boolean;
  /** True when user clicked Reveal All passively without attempting recall */
  wasPassiveReveal?: boolean;
  /** Optional difficulty level used in Progressive Hiding */
  hideLevel?: ProgressiveHideLevel;
  /** Distinguishes self-reported ratings from automatically evaluated written/sequence recall */
  evaluationKind?: MemorizeEvaluationKind;
  /** True for focused mistake-only drills — kept strictly separate from full recall & mastery */
  isFocusedPractice?: boolean;
  /** Normalized word keys missed or hinted during this attempt (feeds Adaptive masking) */
  struggledWordKeys?: string[];
  /** Normalized word keys recalled cleanly (decays old struggle scores for balanced coverage) */
  recalledWordKeys?: string[];
}

export interface MemorizeSessionLiveState {
  itemId: string;
  itemContentHash: string;
  activeMode: MemorizeConcreteMode;
  preferredMode?: MemorizeConcreteMode;
  contentScope?: MemorizeContentScope;
  hideLevel: ProgressiveHideLevel;
  smartShuffle: boolean;
  maskStrategy: MemorizeMaskStrategy;
  /** Exact active hidden word indices — persisted so restoring never randomly regenerates */
  hiddenWordIndices: number[];
  revealedWordHints: number[];
  revealAll: boolean;
  usedRevealAll: boolean;
  hintsUsed: number;
  shuffleNonce: number;
  clueLevel: FirstLetterClueLevel;
  adaptiveFirstLetter: boolean;
  firstLetterHints: number[];
  typePhase: "study" | "recall" | "result" | "focused_practice";
  typedDraft: string;
  focusedDraft?: string;
  typeCheckMethod: TypeCheckMethod;
  editableKeywords: string[];
  orderRequired: boolean;
  sequenceInputStyle: "drag" | "tap";
  sequenceOrder: number[];
  initialSequenceOrder: number[];
  tapPlacedSlots: Array<number | null>;
  enumRecallMode: "independent" | "assisted";
  enumEntries: string[];
  enumBankSelected: string[];
  enumRevealedHints: string[];
}

export interface MemorizeSession {
  id: string;
  startedAt: number;
  updatedAt: number;
  config: MemorizeConfig;
  sourceLabel: string;
  items: MemorizeItem[];
  currentIndex: number;
  completedItemIds: string[];
  /** Item IDs queued to reappear later in this session after an incorrect attempt */
  requeueCounts: Record<string, number>;
  /** Guided flow stage per active item */
  guidedStage: GuidedStage;
  /** Exact recoverable live workspace state (hidden pattern, reveals, drafts, order) */
  liveState?: MemorizeSessionLiveState;
}

export interface MemorizePendingLaunch {
  sourceKind: MemorizeSourceKind;
  title?: string;
  selectedText?: string;
  reviewerId?: string;
  topicId?: string;
  subjectId?: string;
  preferredMode?: MemorizeMode;
  autoOpenConfig?: boolean;
  createdAt: number;
}

export const MEMORIZE_MODE_LABELS: Record<MemorizeMode, string> = {
  progressive: "Progressive hiding",
  first_letter: "First letter",
  type_memory: "Type from memory",
  sequence: "Sequence",
  guided: "Guided flow",
};

export const MEMORIZE_STATE_LABELS: Record<MemorizeLearningState, string> = {
  new: "New",
  learning: "Learning",
  difficult: "Difficult",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

export const MEMORIZE_CONTENT_SCOPE_LABELS: Record<
  MemorizeContentScope,
  string
> = {
  answer_only: "Answer only",
  explanation_only: "Explanation only",
  answer_and_explanation: "Answer and explanation",
};

export const DEFAULT_MEMORIZE_PREFERENCES: MemorizePreferences = {
  smartShuffle: true,
  maskStrategy: "adaptive",
  adaptiveFirstLetter: true,
  guidedAutoAdjust: true,
  contentScope: "answer_only",
};

export const DEFAULT_MEMORIZE_CONFIG: MemorizeConfig = {
  mode: "progressive",
  difficulty: "adaptive",
  keywordPriorityHiding: true,
  smartShuffle: true,
  maskStrategy: "adaptive",
  adaptiveFirstLetter: true,
  guidedAutoAdjust: true,
  contentScope: "answer_only",
  firstLetterClueLevel: "full",
  checking: {
    method: "exact",
    ignoreCase: true,
    ignorePunctuation: true,
    allowMinorSpelling: false,
  },
  strategy: "due",
  sessionSize: 5,
};
