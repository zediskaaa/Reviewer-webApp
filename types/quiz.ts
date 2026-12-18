import type { QuestionRecord, QuestionType } from "@/types/database";

export type QuizMode = "practice" | "exam";

export type QuizSelectionMode =
  | "randomized"
  | "unseen_first"
  | "mistakes_first"
  | "balanced_coverage";

export interface QuizConfig {
  subjectId: string | "all";
  topicIds: string[];
  questionTypes: QuestionType[];
  questionCount: number;
  selectionMode?: QuizSelectionMode;
  randomizeOrder: boolean;
  shuffleChoices: boolean;
  timeLimitMinutes: number | null;
  mode: QuizMode;
}

export type QuizUserAnswer =
  | { type: "multiple_choice"; choiceId: string }
  | { type: "identification"; text: string }
  | { type: "true_or_false"; value: boolean }
  | { type: "modified_true_or_false"; isTrue: boolean; correction: string }
  | { type: "enumeration"; entries: string[] }
  | { type: "matching"; pairs: Record<string, string> };

export interface QuestionCheckResult {
  questionId: string;
  isAnswered: boolean;
  isCorrect: boolean;
  correctSummary: string;
  userSummary: string;
  itemResults?: boolean[];
  /** Enumeration: indexes of the required items the learner did not give. */
  missedItems?: number[];
  pairResults?: Record<string, boolean>;
}

export interface ActiveQuizSession {
  id: string;
  startedAt: number;
  /** Active foreground study seconds accumulated during this attempt (excludes away/closed/idle time). */
  elapsedSeconds?: number;
  config: QuizConfig;
  questions: QuestionRecord[];
  answers: Record<string, QuizUserAnswer>;
  checkedIds: string[];
  /** Question IDs already recorded into per-user answer history during this attempt (prevents double-counting). */
  recordedHistoryIds?: string[];
  currentIndex: number;
  remainingSeconds: number | null;
  sourceLabel?: string;
  /**
   * Practice "Retake missed": a wrong answer sends the question back to the end
   * of the session (answer cleared) until it is answered correctly.
   */
  repeatUntilCorrect?: boolean;
}

export interface QuizResultSummary {
  id: string;
  completedAt: number;
  mode: QuizMode;
  subjectLabel: string;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  percentage: number;
  durationSeconds: number;
  incorrectQuestionIds: string[];
}

export interface CompletedQuizReport {
  summary: QuizResultSummary;
  questions: QuestionRecord[];
  answers: Record<string, QuizUserAnswer>;
  results: Record<string, QuestionCheckResult>;
  config: QuizConfig;
}
