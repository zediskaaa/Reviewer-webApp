export const QUESTION_TYPES = [
  "multiple_choice",
  "identification",
  "true_or_false",
  "modified_true_or_false",
  "enumeration",
  "matching",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: "Multiple Choice",
  identification: "Identification",
  true_or_false: "True or False",
  modified_true_or_false: "Modified True or False",
  enumeration: "Enumeration",
  matching: "Matching Type",
};

export interface SubjectRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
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
  created_at: string;
  updated_at: string;
}

export interface ReviewerRow extends ReviewerSummaryRow {
  content: string;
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

interface QuestionBase {
  id: string;
  user_id: string;
  topic_id: string;
  question: string;
  explanation: string | null;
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

export type QuestionRecord =
  | MultipleChoiceQuestion
  | IdentificationQuestion
  | TrueOrFalseQuestion
  | ModifiedTrueOrFalseQuestion
  | EnumerationQuestion
  | MatchingQuestion;

export interface RawQuestionRow {
  id: string;
  user_id: string;
  topic_id: string;
  type: string;
  question: string;
  choices: unknown;
  answer: unknown;
  explanation: string | null;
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
  latest_updated_at: string;
}

export interface CatalogSnapshot {
  userId: string;
  version: string;
  cachedAt: number;
  subjects: Pick<SubjectRow, "id" | "name" | "description" | "created_at" | "updated_at">[];
  topics: Pick<TopicRow, "id" | "subject_id" | "name" | "description" | "created_at" | "updated_at">[];
  reviewers: Pick<ReviewerSummaryRow, "id" | "topic_id" | "title" | "created_at" | "updated_at">[];
  questionStats: TopicQuestionStat[];
  totals: {
    subjects: number;
    topics: number;
    reviewers: number;
    questions: number;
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
