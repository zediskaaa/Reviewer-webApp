"use client";

import * as React from "react";
import {
  DEFAULT_QUIZ_PREFERENCES,
  getActiveQuizSession,
  getBookmarkedQuestions,
  getBookmarkedReviewers,
  getFlashcardProgress,
  getMistakes,
  getQuizHistory,
  getQuizPreferences,
  getRecentReviewers,
  STUDY_STORE_EVENT,
} from "@/lib/storage/local-store";
import type { ActiveQuizSession, QuizResultSummary } from "@/types/quiz";
import type {
  BookmarkQuestionEntry,
  BookmarkReviewerEntry,
  FlashcardProgressEntry,
  MistakeEntry,
  QuizPreferences,
  RecentReviewerEntry,
} from "@/types/storage";

export interface LocalStudySnapshot {
  hydrated: boolean;
  quizPreferences: QuizPreferences;
  bookmarkedReviewers: BookmarkReviewerEntry[];
  bookmarkedQuestions: BookmarkQuestionEntry[];
  mistakes: MistakeEntry[];
  flashcardProgress: Record<string, FlashcardProgressEntry>;
  recentReviewers: RecentReviewerEntry[];
  quizHistory: QuizResultSummary[];
  activeQuiz: ActiveQuizSession | null;
}

const SERVER_SNAPSHOT: LocalStudySnapshot = {
  hydrated: false,
  quizPreferences: DEFAULT_QUIZ_PREFERENCES,
  bookmarkedReviewers: [],
  bookmarkedQuestions: [],
  mistakes: [],
  flashcardProgress: {},
  recentReviewers: [],
  quizHistory: [],
  activeQuiz: null,
};

let cachedClientSnapshot: LocalStudySnapshot | null = null;

function buildClientSnapshot(): LocalStudySnapshot {
  return {
    hydrated: true,
    quizPreferences: getQuizPreferences(),
    bookmarkedReviewers: getBookmarkedReviewers(),
    bookmarkedQuestions: getBookmarkedQuestions(),
    mistakes: getMistakes(),
    flashcardProgress: getFlashcardProgress(),
    recentReviewers: getRecentReviewers(),
    quizHistory: getQuizHistory(),
    activeQuiz: getActiveQuizSession(),
  };
}

function getClientSnapshot(): LocalStudySnapshot {
  if (!cachedClientSnapshot) {
    cachedClientSnapshot = buildClientSnapshot();
  }
  return cachedClientSnapshot;
}

function subscribeLocalStudy(onStoreChange: () => void): () => void {
  const handleChange = () => {
    cachedClientSnapshot = buildClientSnapshot();
    onStoreChange();
  };
  window.addEventListener(STUDY_STORE_EVENT, handleChange);
  window.addEventListener("storage", handleChange);
  return () => {
    window.removeEventListener(STUDY_STORE_EVENT, handleChange);
    window.removeEventListener("storage", handleChange);
  };
}

export function useLocalStudy(): LocalStudySnapshot {
  return React.useSyncExternalStore(
    subscribeLocalStudy,
    getClientSnapshot,
    () => SERVER_SNAPSHOT
  );
}
