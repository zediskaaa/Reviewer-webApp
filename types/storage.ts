import type { ActiveQuizSession, QuizMode, QuizResultSummary } from "@/types/quiz";

export type ThemePreference = "light" | "dark" | "system";

export interface QuizPreferences {
  defaultMode: QuizMode;
  defaultQuestionCount: number;
  randomizeOrder: boolean;
  shuffleChoices: boolean;
  defaultTimeLimitMinutes: number | null;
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

export type FlashcardStatus = "learning" | "known";

export interface FlashcardProgressEntry {
  status: FlashcardStatus;
  updatedAt: number;
}

export interface LocalStudyExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  theme: ThemePreference;
  quizPreferences: QuizPreferences;
  bookmarkedReviewers: BookmarkReviewerEntry[];
  bookmarkedQuestions: BookmarkQuestionEntry[];
  mistakes: MistakeEntry[];
  flashcardProgress: Record<string, FlashcardProgressEntry>;
  recentReviewers: RecentReviewerEntry[];
  quizHistory: QuizResultSummary[];
  activeQuiz: ActiveQuizSession | null;
}
