"use client";

import * as React from "react";
import {
  DEFAULT_IMPORT_PROMPT_PREFERENCES,
  DEFAULT_QUIZ_PREFERENCES,
  DEFAULT_SOUND_PREFERENCES,
  getActiveMemorizeSession,
  getActiveQuizSession,
  getBookmarkedQuestions,
  getBookmarkedReviewers,
  getFlashcardProgress,
  getImportPromptPreferences,
  getMemorizeCustomItems,
  getMemorizePreferences,
  getMemorizeProgress,
  getMistakes,
  getQuestionHistory,
  getQuizHistory,
  getQuizPreferences,
  getRecentReviewers,
  getRecentSubjects,
  getSoundPreferences,
  getSrsProgress,
  STUDY_STORE_EVENT,
} from "@/lib/storage/local-store";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import type { ActiveQuizSession, QuizResultSummary } from "@/types/quiz";
import {
  DEFAULT_MEMORIZE_PREFERENCES,
  type MemorizeCustomItem,
  type MemorizePreferences,
  type MemorizeProgressRecord,
  type MemorizeSession,
} from "@/types/memorize";
import type {
  BookmarkQuestionEntry,
  BookmarkReviewerEntry,
  FlashcardProgressEntry,
  ImportPromptPreferences,
  MistakeEntry,
  QuestionAnswerHistoryEntry,
  QuizPreferences,
  RecentReviewerEntry,
  RecentSubjectEntry,
  SoundPreferences,
  SrsCardState,
} from "@/types/storage";

export interface LocalStudySnapshot {
  hydrated: boolean;
  userId: string;
  quizPreferences: QuizPreferences;
  soundPreferences: SoundPreferences;
  memorizePreferences: MemorizePreferences;
  importPromptPreferences: ImportPromptPreferences;
  bookmarkedReviewers: BookmarkReviewerEntry[];
  bookmarkedQuestions: BookmarkQuestionEntry[];
  mistakes: MistakeEntry[];
  questionHistory: Record<string, QuestionAnswerHistoryEntry>;
  flashcardProgress: Record<string, FlashcardProgressEntry>;
  srsProgress: Record<string, SrsCardState>;
  memorizeProgress: Record<string, MemorizeProgressRecord>;
  memorizeCustomItems: MemorizeCustomItem[];
  activeMemorizeSession: MemorizeSession | null;
  recentReviewers: RecentReviewerEntry[];
  recentSubjects: RecentSubjectEntry[];
  quizHistory: QuizResultSummary[];
  activeQuiz: ActiveQuizSession | null;
}

const SERVER_SNAPSHOT: LocalStudySnapshot = {
  hydrated: false,
  userId: "",
  quizPreferences: DEFAULT_QUIZ_PREFERENCES,
  soundPreferences: DEFAULT_SOUND_PREFERENCES,
  memorizePreferences: DEFAULT_MEMORIZE_PREFERENCES,
  importPromptPreferences: DEFAULT_IMPORT_PROMPT_PREFERENCES,
  bookmarkedReviewers: [],
  bookmarkedQuestions: [],
  mistakes: [],
  questionHistory: {},
  flashcardProgress: {},
  srsProgress: {},
  memorizeProgress: {},
  memorizeCustomItems: [],
  activeMemorizeSession: null,
  recentReviewers: [],
  recentSubjects: [],
  quizHistory: [],
  activeQuiz: null,
};

const snapshotCache = new Map<string, LocalStudySnapshot>();

function buildClientSnapshot(userId: string): LocalStudySnapshot {
  return {
    hydrated: true,
    userId,
    quizPreferences: getQuizPreferences(userId),
    soundPreferences: getSoundPreferences(userId),
    memorizePreferences: getMemorizePreferences(userId),
    importPromptPreferences: getImportPromptPreferences(userId),
    bookmarkedReviewers: getBookmarkedReviewers(userId),
    bookmarkedQuestions: getBookmarkedQuestions(userId),
    mistakes: getMistakes(userId),
    questionHistory: getQuestionHistory(userId),
    flashcardProgress: getFlashcardProgress(userId),
    srsProgress: getSrsProgress(userId),
    memorizeProgress: getMemorizeProgress(userId),
    memorizeCustomItems: getMemorizeCustomItems(userId),
    activeMemorizeSession: getActiveMemorizeSession(userId),
    recentReviewers: getRecentReviewers(userId),
    recentSubjects: getRecentSubjects(userId),
    quizHistory: getQuizHistory(userId),
    activeQuiz: getActiveQuizSession(userId),
  };
}

function getClientSnapshotForUser(userId: string): LocalStudySnapshot {
  let cached = snapshotCache.get(userId);
  if (!cached) {
    cached = buildClientSnapshot(userId);
    snapshotCache.set(userId, cached);
  }
  return cached;
}

export function useLocalStudy(): LocalStudySnapshot {
  const { userId } = useWorkspaceAuth();

  const subscribe = React.useCallback(
    (onStoreChange: () => void) => {
      const handleChange = () => {
        snapshotCache.set(userId, buildClientSnapshot(userId));
        onStoreChange();
      };
      window.addEventListener(STUDY_STORE_EVENT, handleChange);
      window.addEventListener("storage", handleChange);
      return () => {
        window.removeEventListener(STUDY_STORE_EVENT, handleChange);
        window.removeEventListener("storage", handleChange);
      };
    },
    [userId]
  );

  const getSnapshot = React.useCallback(
    () => getClientSnapshotForUser(userId),
    [userId]
  );

  return React.useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => SERVER_SNAPSHOT
  );
}
