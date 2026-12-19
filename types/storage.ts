import type { ActiveQuizSession, QuizMode, QuizResultSummary } from "@/types/quiz";
import type {
  MemorizeCustomItem,
  MemorizePreferences,
  MemorizeProgressRecord,
  MemorizeSession,
} from "@/types/memorize";

import type {
  PromptCoverage,
  PromptDifficulty,
  PromptOutputFormatsConfig,
  PromptQuestionStyle,
  PromptQuestionType,
} from "@/lib/import/prompt-generator";

export type ThemePreference = "light" | "dark" | "system";

export interface ImportPromptPreferences {
  questionCount: number;
  difficulty: PromptDifficulty;
  language: string;
  coverage: PromptCoverage;
  questionStyle: PromptQuestionStyle;
  includeExplanations: boolean;
  includeDistractors: boolean;
  outputFormats: PromptOutputFormatsConfig;
  /** Question formats to request (missing in settings saved before this existed). */
  questionTypes?: PromptQuestionType[];
}

export interface QuizPreferences {
  defaultMode: QuizMode;
  defaultQuestionCount: number;
  randomizeOrder: boolean;
  shuffleChoices: boolean;
  defaultTimeLimitMinutes: number | null;
  smartAutoScroll: boolean;
  /** Show the choices of multiple choice questions on flashcards (off: question, then answer). */
  flashcardChoices: boolean;
  /** Show explanations and card notes with the answer on flashcards. */
  flashcardExplanations: boolean;
}

export interface SoundPreferences {
  enabled: boolean;
  /** Master volume percentage (0..100) */
  volume: number;
  startupSound: boolean;
  studyFeedback: boolean;
  interfaceSounds: boolean;
  cardTransitions: boolean;
  timerWarnings: boolean;
}

export interface MistakeEntry {
  questionId: string;
  topicId: string;
  subjectId: string;
  wrongCount: number;
  lastMissedAt: number;
  status: "needs_review" | "reviewing";
}

export interface BookmarkReviewerEntry {
  reviewerId: string;
  topicId: string;
  subjectId: string;
  savedAt: number;
}

export interface BookmarkQuestionEntry {
  questionId: string;
  topicId: string;
  subjectId: string;
  savedAt: number;
}

export interface RecentReviewerEntry {
  reviewerId: string;
  topicId: string;
  subjectId: string;
  title: string;
  openedAt: number;
}

export interface RecentSubjectEntry {
  subjectId: string;
  openedAt: number;
}

export type FlashcardStatus = "learning" | "known";

export interface FlashcardProgressEntry {
  status: FlashcardStatus;
  updatedAt: number;
}

export type SrsRating = "again" | "hard" | "good" | "easy";
export type SrsMasteryState = "new" | "learning" | "review" | "mastered";

export interface SrsCardState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: number;
  lastReviewedAt: number;
  mastery: SrsMasteryState;
}

export interface QuestionAnswerHistoryEntry {
  topicId: string;
  subjectId: string;
  attempts: number;
  correctCount: number;
  incorrectCount: number;
  lastAnsweredAt: number;
  lastOutcome: "correct" | "incorrect";
}

export interface LocalStudyExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  theme: ThemePreference;
  quizPreferences: QuizPreferences;
  soundPreferences?: SoundPreferences;
  memorizePreferences?: MemorizePreferences;
  importPromptPreferences?: ImportPromptPreferences;
  bookmarkedReviewers: BookmarkReviewerEntry[];
  bookmarkedQuestions: BookmarkQuestionEntry[];
  mistakes: MistakeEntry[];
  questionHistory?: Record<string, QuestionAnswerHistoryEntry>;
  flashcardProgress: Record<string, FlashcardProgressEntry>;
  srsProgress?: Record<string, SrsCardState>;
  memorizeProgress?: Record<string, MemorizeProgressRecord>;
  memorizeCustomItems?: MemorizeCustomItem[];
  activeMemorizeSession?: MemorizeSession | null;
  recentReviewers: RecentReviewerEntry[];
  recentSubjects?: RecentSubjectEntry[];
  quizHistory: QuizResultSummary[];
  activeQuiz: ActiveQuizSession | null;
}
