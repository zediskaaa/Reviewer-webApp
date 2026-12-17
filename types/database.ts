export const QUESTION_TYPES = [
  "multiple_choice",
  "identification",
  "true_or_false",
  "modified_true_or_false",
  "enumeration",
  "matching",
] as const;

export const QUIZ_QUESTION_TYPES = QUESTION_TYPES;

/**
 * Types offered when picking, filtering or creating questions. Plain True or
 * False is retired: existing questions of that type still load, play and grade,
 * but it is no longer offered anywhere.
 */
export const SELECTABLE_QUESTION_TYPES = QUESTION_TYPES.filter(
  (t) => t !== "true_or_false"
) as Exclude<(typeof QUESTION_TYPES)[number], "true_or_false">[];

export const FLASHCARD_ONLY_TYPES = [
  "flashcard_basic",
  "flashcard_cloze",
  "flashcard_occlusion",
] as const;

export const STUDY_ITEM_TYPES = [
  ...QUESTION_TYPES,
  ...FLASHCARD_ONLY_TYPES,
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];
export type FlashcardOnlyType = (typeof FLASHCARD_ONLY_TYPES)[number];
export type StudyItemType = (typeof STUDY_ITEM_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: "Multiple Choice",
  identification: "Identification",
  true_or_false: "True or False",
  modified_true_or_false: "Modified True or False",
  enumeration: "Enumeration",
  matching: "Matching Type",
};

export const FLASHCARD_ONLY_TYPE_LABELS: Record<FlashcardOnlyType, string> = {
  flashcard_basic: "Flashcard",
  flashcard_cloze: "Cloze Deletion",
  flashcard_occlusion: "Image Occlusion",
};

export const STUDY_ITEM_TYPE_LABELS: Record<StudyItemType, string> = {
  ...QUESTION_TYPE_LABELS,
  ...FLASHCARD_ONLY_TYPE_LABELS,
};

// ============================================================================
// STRUCTURED RICH-TEXT JSON TYPES (ALLOWLISTED TIPTAP SCHEMA)
// ============================================================================

export type HighlightPresetId =
  | "yellow"
  | "green"
  | "blue"
  | "pink"
  | "purple"
  | "orange";

export type CalloutTone = "info" | "tip" | "warning" | "note";

export type ImageAlignment = "left" | "center" | "right";

export interface RichTextMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface RichTextNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
  marks?: RichTextMark[];
  text?: string;
}

export interface RichTextDoc {
  type: "doc";
  content: RichTextNode[];
}

export type MediaAssetStatus = "pending" | "ready" | "failed" | "deleted";
export type MediaStorageProvider = "r2" | "supabase_legacy";
export type MediaAssetKind = "image" | "document" | "audio";

export interface MediaAssetRow {
  id: string;
  user_id: string;
  object_key: string;
  storage_provider: MediaStorageProvider;
  asset_kind: MediaAssetKind;
  original_filename: string | null;
  mime_type: "image/jpeg" | "image/png" | "image/webp";
  size_bytes: number;
  width: number | null;
  height: number | null;
  sha256: string | null;
  alt_text: string | null;
  status: MediaAssetStatus;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

/** @deprecated Alias kept for backward compatibility with existing UI references */
export interface StudyImageRow {
  id: string;
  user_id: string;
  storage_path: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp";
  byte_size: number;
  width: number;
  height: number;
  sha256: string | null;
  alt_text: string | null;
  created_at: string;
}

export interface SubjectRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  color?: string | null;
  cover_image_id: string | null;
  cover_position_x: number;
  cover_position_y: number;
  created_at: string;
  updated_at: string;
}

export interface TopicRow {
  id: string;
  user_id: string;
  subject_id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewerSummaryRow {
  id: string;
  user_id: string;
  topic_id: string;
  title: string;
  tags?: string[];
  created_at: string;
  updated_at: string;
}

export interface ReviewerRow extends ReviewerSummaryRow {
  content: string;
  content_json?: RichTextDoc | null;
}

export interface MultipleChoiceOption {
  id: string;
  text: string;
}

export interface MatchingItem {
  id: string;
  text: string;
}

export interface MatchingChoices {
  prompts: MatchingItem[];
  options: MatchingItem[];
}

export interface ModifiedTrueOrFalseChoices {
  underlinedTerm?: string;
}

export interface MultipleChoiceAnswer {
  correctChoiceId: string;
}

export interface IdentificationAnswer {
  acceptedAnswers: string[];
  caseSensitive?: boolean;
}

export interface TrueOrFalseAnswer {
  correct: boolean;
}

export interface ModifiedTrueOrFalseAnswer {
  isTrue: boolean;
  acceptedCorrections?: string[];
  caseSensitive?: boolean;
}

export interface EnumerationItem {
  accepted: string[];
}

export interface EnumerationAnswer {
  items: EnumerationItem[];
  ordered: boolean;
  caseSensitive?: boolean;
}

export interface MatchingAnswer {
  pairs: Record<string, string>;
}

// Flashcard-only payload contracts (stored in `public.questions` without polluting quiz modes)
export interface FlashcardBasicChoices {
  reversible: boolean;
}

export interface FlashcardBasicAnswer {
  backText: string;
  backJson: RichTextDoc | null;
}

export interface FlashcardClozeGroup {
  group: number;
  hint?: string | null;
  answers: string[];
}

export interface FlashcardClozeAnswer {
  groups: FlashcardClozeGroup[];
}

export interface ImageOcclusionMask {
  id: string;
  /** Normalized coordinates [0..1] relative to image intrinsic dimensions */
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  answer?: string;
}

export interface FlashcardOcclusionAnswer {
  imageId: string;
  masks: ImageOcclusionMask[];
  mode: "hide_all_guess_one" | "hide_all_reveal_all";
}

interface QuestionBase {
  id: string;
  user_id: string;
  topic_id: string;
  question: string;
  question_json?: RichTextDoc | null;
  explanation: string | null;
  explanation_json?: RichTextDoc | null;
  tags?: string[];
  created_at: string;
  updated_at: string;
}

export interface MultipleChoiceQuestion extends QuestionBase {
  type: "multiple_choice";
  choices: MultipleChoiceOption[];
  answer: MultipleChoiceAnswer;
}

export interface IdentificationQuestion extends QuestionBase {
  type: "identification";
  choices: null;
  answer: IdentificationAnswer;
}

export interface TrueOrFalseQuestion extends QuestionBase {
  type: "true_or_false";
  choices: null;
  answer: TrueOrFalseAnswer;
}

export interface ModifiedTrueOrFalseQuestion extends QuestionBase {
  type: "modified_true_or_false";
  choices: ModifiedTrueOrFalseChoices | null;
  answer: ModifiedTrueOrFalseAnswer;
}

export interface EnumerationQuestion extends QuestionBase {
  type: "enumeration";
  choices: null;
  answer: EnumerationAnswer;
}

export interface MatchingQuestion extends QuestionBase {
  type: "matching";
  choices: MatchingChoices;
  answer: MatchingAnswer;
}

export interface FlashcardBasicRecord extends QuestionBase {
  type: "flashcard_basic";
  choices: FlashcardBasicChoices;
  answer: FlashcardBasicAnswer;
}

export interface FlashcardClozeRecord extends QuestionBase {
  type: "flashcard_cloze";
  choices: null;
  answer: FlashcardClozeAnswer;
}

export interface FlashcardOcclusionRecord extends QuestionBase {
  type: "flashcard_occlusion";
  choices: null;
  answer: FlashcardOcclusionAnswer;
}

export type QuestionRecord =
  | MultipleChoiceQuestion
  | IdentificationQuestion
  | TrueOrFalseQuestion
  | ModifiedTrueOrFalseQuestion
  | EnumerationQuestion
  | MatchingQuestion;

export type FlashcardRecord =
  | FlashcardBasicRecord
  | FlashcardClozeRecord
  | FlashcardOcclusionRecord;

export type StudyItemRecord = QuestionRecord | FlashcardRecord;

export interface RawQuestionRow {
  id: string;
  user_id: string;
  topic_id: string;
  type: string;
  question: string;
  question_json?: unknown;
  choices: unknown;
  answer: unknown;
  explanation: string | null;
  explanation_json?: unknown;
  tags?: unknown;
  created_at: string;
  updated_at: string;
}

export interface CatalogVersionInfo {
  catalog_version: string;
  subject_count: number;
  topic_count: number;
  reviewer_count: number;
  question_count: number;
}

export interface TopicQuestionStat {
  topic_id: string;
  question_count: number;
  flashcard_count?: number;
  latest_updated_at: string;
}

export interface CatalogSnapshot {
  userId: string;
  version: string;
  cachedAt: number;
  subjects: Pick<
    SubjectRow,
    | "id"
    | "name"
    | "description"
    | "color"
    | "cover_image_id"
    | "cover_position_x"
    | "cover_position_y"
    | "created_at"
    | "updated_at"
  >[];
  topics: Pick<TopicRow, "id" | "subject_id" | "name" | "description" | "created_at" | "updated_at">[];
  reviewers: Pick<ReviewerSummaryRow, "id" | "topic_id" | "title" | "tags" | "created_at" | "updated_at">[];
  questionStats: TopicQuestionStat[];
  totals: {
    subjects: number;
    topics: number;
    reviewers: number;
    questions: number;
    flashcards?: number;
  };
}

export interface CatalogSearchResult {
  entity_type: "subject" | "topic" | "reviewer" | "question";
  entity_id: string;
  title: string;
  subtitle: string;
  subject_id: string;
  topic_id: string | null;
}

export function isQuizQuestionRecord(
  item: StudyItemRecord
): item is QuestionRecord {
  return (QUESTION_TYPES as readonly string[]).includes(item.type);
}

export function isFlashcardOnlyRecord(
  item: StudyItemRecord
): item is FlashcardRecord {
  return (FLASHCARD_ONLY_TYPES as readonly string[]).includes(item.type);
}
