import type { ActiveQuizSession, QuizResultSummary } from "@/types/quiz";
import type {
  BookmarkQuestionEntry,
  BookmarkReviewerEntry,
  FlashcardProgressEntry,
  FlashcardStatus,
  LocalStudyExportPayload,
  MistakeEntry,
  QuizPreferences,
  RecentReviewerEntry,
  ThemePreference,
} from "@/types/storage";
import { localStudyExportSchema } from "@/lib/validation/schemas";

const PREFIX = "reviewer_app:v1:";

export const STORAGE_KEYS = {
  theme: `${PREFIX}theme`,
  sidebarCollapsed: `${PREFIX}sidebar_collapsed`,
  quizPreferences: `${PREFIX}quiz_preferences`,
  bookmarkedReviewers: `${PREFIX}bookmarked_reviewers`,
  bookmarkedQuestions: `${PREFIX}bookmarked_questions`,
  mistakes: `${PREFIX}mistakes`,
  flashcardProgress: `${PREFIX}flashcard_progress`,
  recentReviewers: `${PREFIX}recent_reviewers`,
  quizHistory: `${PREFIX}quiz_history`,
  activeQuiz: `${PREFIX}active_quiz`,
} as const;

export const MAX_QUIZ_HISTORY = 30;
export const MAX_RECENT_REVIEWERS = 12;

export const DEFAULT_QUIZ_PREFERENCES: QuizPreferences = {
  defaultMode: "practice",
  defaultQuestionCount: 10,
  randomizeOrder: true,
  shuffleChoices: true,
  defaultTimeLimitMinutes: null,
};

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStorageJson<T>(key: string, fallback: T): T {
  const storage = getStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    // Gracefully recover from corrupted JSON
    try {
      storage.removeItem(key);
    } catch {
      // Ignore removal errors
    }
    return fallback;
  }
}

export function writeStorageJson<T>(key: string, value: T): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    dispatchStudyStoreUpdate(key);
    return true;
  } catch {
    // Handle QuotaExceededError or private browsing restrictions gracefully
    return false;
  }
}

export function removeStorageKey(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
    dispatchStudyStoreUpdate(key);
  } catch {
    // Ignore storage unavailability
  }
}

export const STUDY_STORE_EVENT = "reviewer-study-store-change";

function dispatchStudyStoreUpdate(key: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(STUDY_STORE_EVENT, { detail: { key } }));
}

// Theme
export function getThemePreference(): ThemePreference {
  const value = readStorageJson<string>(STORAGE_KEYS.theme, "system");
  if (value === "light" || value === "dark" || value === "system") return value;
  return "system";
}

export function setThemePreference(theme: ThemePreference): void {
  writeStorageJson(STORAGE_KEYS.theme, theme);
}

// Sidebar collapsed state
export function getSidebarCollapsed(): boolean {
  return Boolean(readStorageJson<boolean>(STORAGE_KEYS.sidebarCollapsed, false));
}

export function setSidebarCollapsed(collapsed: boolean): void {
  writeStorageJson(STORAGE_KEYS.sidebarCollapsed, collapsed);
}

// Quiz preferences
export function getQuizPreferences(): QuizPreferences {
  const stored = readStorageJson<Partial<QuizPreferences>>(
    STORAGE_KEYS.quizPreferences,
    DEFAULT_QUIZ_PREFERENCES
  );
  return {
    defaultMode: stored.defaultMode === "exam" ? "exam" : "practice",
    defaultQuestionCount:
      typeof stored.defaultQuestionCount === "number" &&
      stored.defaultQuestionCount >= 1 &&
      stored.defaultQuestionCount <= 100
        ? Math.floor(stored.defaultQuestionCount)
        : DEFAULT_QUIZ_PREFERENCES.defaultQuestionCount,
    randomizeOrder:
      typeof stored.randomizeOrder === "boolean"
        ? stored.randomizeOrder
        : DEFAULT_QUIZ_PREFERENCES.randomizeOrder,
    shuffleChoices:
      typeof stored.shuffleChoices === "boolean"
        ? stored.shuffleChoices
        : DEFAULT_QUIZ_PREFERENCES.shuffleChoices,
    defaultTimeLimitMinutes:
      typeof stored.defaultTimeLimitMinutes === "number" &&
      stored.defaultTimeLimitMinutes >= 1 &&
      stored.defaultTimeLimitMinutes <= 180
        ? Math.floor(stored.defaultTimeLimitMinutes)
        : null,
  };
}

export function setQuizPreferences(prefs: QuizPreferences): void {
  writeStorageJson(STORAGE_KEYS.quizPreferences, prefs);
}

// Bookmarked reviewers
export function getBookmarkedReviewers(): BookmarkReviewerEntry[] {
  const list = readStorageJson<unknown>(STORAGE_KEYS.bookmarkedReviewers, []);
  return Array.isArray(list) ? (list as BookmarkReviewerEntry[]) : [];
}

export function toggleReviewerBookmark(entry: Omit<BookmarkReviewerEntry, "savedAt">): boolean {
  const current = getBookmarkedReviewers();
  const exists = current.some((item) => item.reviewerId === entry.reviewerId);
  if (exists) {
    writeStorageJson(
      STORAGE_KEYS.bookmarkedReviewers,
      current.filter((item) => item.reviewerId !== entry.reviewerId)
    );
    return false;
  }
  const next: BookmarkReviewerEntry[] = [
    { ...entry, savedAt: Date.now() },
    ...current,
  ];
  writeStorageJson(STORAGE_KEYS.bookmarkedReviewers, next);
  return true;
}

// Bookmarked questions
export function getBookmarkedQuestions(): BookmarkQuestionEntry[] {
  const list = readStorageJson<unknown>(STORAGE_KEYS.bookmarkedQuestions, []);
  return Array.isArray(list) ? (list as BookmarkQuestionEntry[]) : [];
}

export function toggleQuestionBookmark(entry: Omit<BookmarkQuestionEntry, "savedAt">): boolean {
  const current = getBookmarkedQuestions();
  const exists = current.some((item) => item.questionId === entry.questionId);
  if (exists) {
    writeStorageJson(
      STORAGE_KEYS.bookmarkedQuestions,
      current.filter((item) => item.questionId !== entry.questionId)
    );
    return false;
  }
  const next: BookmarkQuestionEntry[] = [
    { ...entry, savedAt: Date.now() },
    ...current,
  ];
  writeStorageJson(STORAGE_KEYS.bookmarkedQuestions, next);
  return true;
}

// Mistakes (deduplicated by questionId)
export function getMistakes(): MistakeEntry[] {
  const list = readStorageJson<unknown>(STORAGE_KEYS.mistakes, []);
  return Array.isArray(list) ? (list as MistakeEntry[]) : [];
}

export function recordMistakes(
  entries: Array<{ questionId: string; topicId: string; subjectId: string }>
): MistakeEntry[] {
  if (entries.length === 0) return getMistakes();
  const existing = getMistakes();
  const map = new Map<string, MistakeEntry>();
  for (const item of existing) {
    map.set(item.questionId, item);
  }
  const now = Date.now();
  for (const incoming of entries) {
    const prev = map.get(incoming.questionId);
    if (prev) {
      map.set(incoming.questionId, {
        ...prev,
        topicId: incoming.topicId,
        subjectId: incoming.subjectId,
        wrongCount: prev.wrongCount + 1,
        lastMissedAt: now,
        status: "needs_review",
      });
    } else {
      map.set(incoming.questionId, {
        questionId: incoming.questionId,
        topicId: incoming.topicId,
        subjectId: incoming.subjectId,
        wrongCount: 1,
        lastMissedAt: now,
        status: "needs_review",
      });
    }
  }
  const merged = Array.from(map.values()).sort(
    (a, b) => b.lastMissedAt - a.lastMissedAt
  );
  writeStorageJson(STORAGE_KEYS.mistakes, merged);
  return merged;
}

export function removeMistake(questionId: string): void {
  const next = getMistakes().filter((item) => item.questionId !== questionId);
  writeStorageJson(STORAGE_KEYS.mistakes, next);
}

export function clearMistakes(): void {
  writeStorageJson(STORAGE_KEYS.mistakes, []);
}

// Flashcard progress
export function getFlashcardProgress(): Record<string, FlashcardProgressEntry> {
  const raw = readStorageJson<unknown>(STORAGE_KEYS.flashcardProgress, {});
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, FlashcardProgressEntry>;
}

export function setFlashcardCardStatus(
  questionId: string,
  status: FlashcardStatus
): void {
  const current = getFlashcardProgress();
  current[questionId] = { status, updatedAt: Date.now() };
  writeStorageJson(STORAGE_KEYS.flashcardProgress, current);
}

// Recently opened reviewers (bounded & deduplicated)
export function getRecentReviewers(): RecentReviewerEntry[] {
  const list = readStorageJson<unknown>(STORAGE_KEYS.recentReviewers, []);
  return Array.isArray(list) ? (list as RecentReviewerEntry[]) : [];
}

export function recordRecentReviewer(
  entry: Omit<RecentReviewerEntry, "openedAt">
): void {
  const current = getRecentReviewers().filter(
    (item) => item.reviewerId !== entry.reviewerId
  );
  const next: RecentReviewerEntry[] = [
    { ...entry, openedAt: Date.now() },
    ...current,
  ].slice(0, MAX_RECENT_REVIEWERS);
  writeStorageJson(STORAGE_KEYS.recentReviewers, next);
}

// Bounded quiz history
export function getQuizHistory(): QuizResultSummary[] {
  const list = readStorageJson<unknown>(STORAGE_KEYS.quizHistory, []);
  return Array.isArray(list) ? (list as QuizResultSummary[]) : [];
}

export function appendQuizHistory(summary: QuizResultSummary): QuizResultSummary[] {
  const current = getQuizHistory().filter((item) => item.id !== summary.id);
  const next = [summary, ...current].slice(0, MAX_QUIZ_HISTORY);
  writeStorageJson(STORAGE_KEYS.quizHistory, next);
  return next;
}

// Ongoing quiz session (preserved across refreshes)
export function getActiveQuizSession(): ActiveQuizSession | null {
  const session = readStorageJson<ActiveQuizSession | null>(
    STORAGE_KEYS.activeQuiz,
    null
  );
  if (
    !session ||
    typeof session !== "object" ||
    !Array.isArray(session.questions) ||
    session.questions.length === 0
  ) {
    return null;
  }
  return session;
}

export function saveActiveQuizSession(session: ActiveQuizSession | null): void {
  if (!session) {
    removeStorageKey(STORAGE_KEYS.activeQuiz);
    return;
  }
  writeStorageJson(STORAGE_KEYS.activeQuiz, session);
}

// Export / Import / Reset local study progress
export function exportLocalStudyData(): LocalStudyExportPayload {
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    theme: getThemePreference(),
    quizPreferences: getQuizPreferences(),
    bookmarkedReviewers: getBookmarkedReviewers(),
    bookmarkedQuestions: getBookmarkedQuestions(),
    mistakes: getMistakes(),
    flashcardProgress: getFlashcardProgress(),
    recentReviewers: getRecentReviewers(),
    quizHistory: getQuizHistory(),
    activeQuiz: null,
  };
}

export function importLocalStudyData(
  rawJson: string
): { ok: true; data: LocalStudyExportPayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "File does not contain valid JSON." };
  }

  const validated = localStudyExportSchema.safeParse(parsed);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0];
    return {
      ok: false,
      error: firstIssue
        ? `Invalid study backup (${firstIssue.path.join(".") || "root"}): ${firstIssue.message}`
        : "Invalid study backup structure.",
    };
  }

  const data = validated.data as LocalStudyExportPayload;
  setThemePreference(data.theme);
  setQuizPreferences(data.quizPreferences);
  writeStorageJson(STORAGE_KEYS.bookmarkedReviewers, data.bookmarkedReviewers);
  writeStorageJson(STORAGE_KEYS.bookmarkedQuestions, data.bookmarkedQuestions);
  writeStorageJson(STORAGE_KEYS.mistakes, data.mistakes);
  writeStorageJson(STORAGE_KEYS.flashcardProgress, data.flashcardProgress);
  writeStorageJson(STORAGE_KEYS.recentReviewers, data.recentReviewers.slice(0, MAX_RECENT_REVIEWERS));
  writeStorageJson(STORAGE_KEYS.quizHistory, data.quizHistory.slice(0, MAX_QUIZ_HISTORY));

  return { ok: true, data };
}

export function resetLocalStudyProgress(): void {
  removeStorageKey(STORAGE_KEYS.bookmarkedReviewers);
  removeStorageKey(STORAGE_KEYS.bookmarkedQuestions);
  removeStorageKey(STORAGE_KEYS.mistakes);
  removeStorageKey(STORAGE_KEYS.flashcardProgress);
  removeStorageKey(STORAGE_KEYS.recentReviewers);
  removeStorageKey(STORAGE_KEYS.quizHistory);
  removeStorageKey(STORAGE_KEYS.activeQuiz);
}
