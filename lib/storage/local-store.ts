import type {
  ActiveQuizSession,
  CompletedQuizReport,
  QuizResultSummary,
} from "@/types/quiz";
import {
  DEFAULT_MEMORIZE_PREFERENCES,
  type MemorizeCustomItem,
  type MemorizeItem,
  type MemorizePendingLaunch,
  type MemorizePreferences,
  type MemorizeProgressRecord,
  type MemorizeRecallOutcome,
  type MemorizeSession,
} from "@/types/memorize";
import { recordMemorizeOutcome } from "@/lib/memorize/scheduler";
import type {
  BookmarkQuestionEntry,
  BookmarkReviewerEntry,
  FlashcardProgressEntry,
  FlashcardStatus,
  ImportPromptPreferences,
  LocalStudyExportPayload,
  MistakeEntry,
  QuestionAnswerHistoryEntry,
  QuizPreferences,
  RecentReviewerEntry,
  RecentSubjectEntry,
  SoundPreferences,
  SrsCardState,
  SrsRating,
  ThemePreference,
} from "@/types/storage";
import { localStudyExportSchema } from "@/lib/validation/schemas";
import { reviewSrsCard } from "@/lib/study/spaced-repetition";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  DEFAULT_PROMPT_QUESTION_TYPES,
  sanitizePromptQuestionTypes,
  sanitizeOutputFormats,
} from "@/lib/import/prompt-generator";
import { normalizeSubjectHexColor } from "@/lib/subjects/colors";

const GLOBAL_PREFIX = "reviewer_app:v2:";

export const GLOBAL_STORAGE_KEYS = {
  theme: `${GLOBAL_PREFIX}theme`,
  sidebarCollapsed: `${GLOBAL_PREFIX}sidebar_collapsed`,
} as const;

export function getUserStorageKeys(userId: string) {
  const p = `${GLOBAL_PREFIX}u:${userId}:`;
  return {
    quizPreferences: `${p}quiz_preferences`,
    soundPreferences: `${p}sound_preferences`,
    memorizePreferences: `${p}memorize_preferences`,
    importPromptPreferences: `${p}import_prompt_preferences`,
    bookmarkedReviewers: `${p}bookmarked_reviewers`,
    bookmarkedQuestions: `${p}bookmarked_questions`,
    mistakes: `${p}mistakes`,
    questionHistory: `${p}question_history`,
    flashcardProgress: `${p}flashcard_progress`,
    srsProgress: `${p}srs_progress`,
    memorizeProgress: `${p}memorize_progress`,
    memorizeCustomItems: `${p}memorize_custom_items`,
    activeMemorizeSession: `${p}active_memorize_session`,
    recentReviewers: `${p}recent_reviewers`,
    recentSubjects: `${p}recent_subjects`,
    subjectColors: `${p}subject_colors`,
    quizHistory: `${p}quiz_history`,
    quizReports: `${p}quiz_reports`,
    activeQuiz: `${p}active_quiz`,
  } as const;
}

export const MAX_QUIZ_HISTORY = 30;
/** Full reports (questions + answers) kept for reviewing recent sessions. */
export const MAX_QUIZ_REPORTS = 10;
export const MAX_RECENT_REVIEWERS = 12;
export const MAX_RECENT_SUBJECTS = 20;

export const DEFAULT_QUIZ_PREFERENCES: QuizPreferences = {
  defaultMode: "practice",
  defaultQuestionCount: 10,
  randomizeOrder: true,
  shuffleChoices: true,
  defaultTimeLimitMinutes: null,
  smartAutoScroll: true,
  flashcardChoices: false,
  flashcardExplanations: false,
};

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  enabled: true,
  volume: 75,
  startupSound: true,
  studyFeedback: true,
  interfaceSounds: true,
  cardTransitions: true,
  timerWarnings: true,
};

export const DEFAULT_IMPORT_PROMPT_PREFERENCES: ImportPromptPreferences = {
  questionCount: DEFAULT_AI_PROMPT_CONFIG.questionCount,
  difficulty: DEFAULT_AI_PROMPT_CONFIG.difficulty,
  language: DEFAULT_AI_PROMPT_CONFIG.language,
  coverage: DEFAULT_AI_PROMPT_CONFIG.coverage,
  questionStyle: DEFAULT_AI_PROMPT_CONFIG.questionStyle,
  includeExplanations: DEFAULT_AI_PROMPT_CONFIG.includeExplanations,
  includeDistractors: DEFAULT_AI_PROMPT_CONFIG.includeDistractors,
  outputFormats: DEFAULT_AI_PROMPT_CONFIG.outputFormats,
  questionTypes: DEFAULT_PROMPT_QUESTION_TYPES,
};

const GLOBAL_SOUND_PREFS_KEY = "folionz:global_sound_prefs";
const GLOBAL_SMART_AUTOSCROLL_KEY = "folionz:global_smart_autoscroll";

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

// Device-level UI preferences
/** Spotlight is a dark-first design: without an explicit choice, use Dark. */
export function getThemePreference(): ThemePreference {
  const value = readStorageJson<string>(GLOBAL_STORAGE_KEYS.theme, "dark");
  if (value === "light" || value === "dark" || value === "system") return value;
  return "dark";
}

export function setThemePreference(theme: ThemePreference): void {
  writeStorageJson(GLOBAL_STORAGE_KEYS.theme, theme);
}

export function getSidebarCollapsed(): boolean {
  return Boolean(
    readStorageJson<boolean>(GLOBAL_STORAGE_KEYS.sidebarCollapsed, false)
  );
}

export function setSidebarCollapsed(collapsed: boolean): void {
  writeStorageJson(GLOBAL_STORAGE_KEYS.sidebarCollapsed, collapsed);
}

// User-namespaced Quiz Preferences
export function getQuizPreferences(userId: string): QuizPreferences {
  const keys = getUserStorageKeys(userId);
  const stored = readStorageJson<Partial<QuizPreferences>>(
    keys.quizPreferences,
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
    smartAutoScroll:
      typeof stored.smartAutoScroll === "boolean"
        ? stored.smartAutoScroll
        : DEFAULT_QUIZ_PREFERENCES.smartAutoScroll,
    flashcardChoices:
      typeof stored.flashcardChoices === "boolean"
        ? stored.flashcardChoices
        : DEFAULT_QUIZ_PREFERENCES.flashcardChoices,
    flashcardExplanations:
      typeof stored.flashcardExplanations === "boolean"
        ? stored.flashcardExplanations
        : DEFAULT_QUIZ_PREFERENCES.flashcardExplanations,
  };
}

export function getGlobalSmartAutoScroll(): boolean {
  const stored = readStorageJson<unknown>(GLOBAL_SMART_AUTOSCROLL_KEY, true);
  return typeof stored === "boolean" ? stored : true;
}

export function setQuizPreferences(
  userId: string,
  prefs: QuizPreferences
): void {
  writeStorageJson(getUserStorageKeys(userId).quizPreferences, prefs);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(
        GLOBAL_SMART_AUTOSCROLL_KEY,
        JSON.stringify(prefs.smartAutoScroll !== false)
      );
    } catch {
      // Ignore storage quota errors
    }
  }
}

// User-namespaced Smart Import AI Prompt & Output Format Preferences
const ALLOWED_IMPORT_LANGUAGES = new Set([
  "English",
  "Tagalog / Filipino",
  "Taglish (English + Filipino)",
]);

export function sanitizeImportPromptPreferences(
  raw: Partial<ImportPromptPreferences> | null | undefined
): ImportPromptPreferences {
  const src = raw ?? {};
  const questionCount =
    typeof src.questionCount === "number" && Number.isFinite(src.questionCount)
      ? Math.min(200, Math.max(1, Math.round(src.questionCount)))
      : DEFAULT_IMPORT_PROMPT_PREFERENCES.questionCount;

  const difficulty =
    src.difficulty === "easy" ||
    src.difficulty === "medium" ||
    src.difficulty === "hard" ||
    src.difficulty === "mixed"
      ? src.difficulty
      : DEFAULT_IMPORT_PROMPT_PREFERENCES.difficulty;

  const language =
    typeof src.language === "string" && ALLOWED_IMPORT_LANGUAGES.has(src.language)
      ? src.language
      : DEFAULT_IMPORT_PROMPT_PREFERENCES.language;

  const coverage =
    src.coverage === "balanced" ||
    src.coverage === "key_concepts" ||
    src.coverage === "exam_high_yield" ||
    src.coverage === "comprehensive"
      ? src.coverage
      : DEFAULT_IMPORT_PROMPT_PREFERENCES.coverage;

  const questionStyle =
    src.questionStyle === "mixed" ||
    src.questionStyle === "conceptual" ||
    src.questionStyle === "recall" ||
    src.questionStyle === "scenario"
      ? src.questionStyle
      : DEFAULT_IMPORT_PROMPT_PREFERENCES.questionStyle;

  return {
    questionCount,
    difficulty,
    language,
    coverage,
    questionStyle,
    includeExplanations:
      typeof src.includeExplanations === "boolean"
        ? src.includeExplanations
        : DEFAULT_IMPORT_PROMPT_PREFERENCES.includeExplanations,
    includeDistractors:
      typeof src.includeDistractors === "boolean"
        ? src.includeDistractors
        : DEFAULT_IMPORT_PROMPT_PREFERENCES.includeDistractors,
    outputFormats: sanitizeOutputFormats(src.outputFormats),
    questionTypes: sanitizePromptQuestionTypes(src.questionTypes),
  };
}

export function getImportPromptPreferences(
  userId: string
): ImportPromptPreferences {
  const stored = readStorageJson<Partial<ImportPromptPreferences>>(
    getUserStorageKeys(userId).importPromptPreferences,
    DEFAULT_IMPORT_PROMPT_PREFERENCES
  );
  return sanitizeImportPromptPreferences(stored);
}

export function setImportPromptPreferences(
  userId: string,
  prefs: Partial<ImportPromptPreferences>
): void {
  const sanitized = sanitizeImportPromptPreferences({
    ...getImportPromptPreferences(userId),
    ...prefs,
  });
  writeStorageJson(
    getUserStorageKeys(userId).importPromptPreferences,
    sanitized
  );
}

// User-namespaced Sound & Feedback Preferences
export function sanitizeSoundPreferences(
  raw: Partial<SoundPreferences> | null | undefined
): SoundPreferences {
  const src = raw ?? {};
  return {
    enabled:
      typeof src.enabled === "boolean"
        ? src.enabled
        : DEFAULT_SOUND_PREFERENCES.enabled,
    volume:
      typeof src.volume === "number" && Number.isFinite(src.volume)
        ? Math.max(0, Math.min(100, Math.round(src.volume)))
        : DEFAULT_SOUND_PREFERENCES.volume,
    startupSound:
      typeof src.startupSound === "boolean"
        ? src.startupSound
        : DEFAULT_SOUND_PREFERENCES.startupSound,
    studyFeedback:
      typeof src.studyFeedback === "boolean"
        ? src.studyFeedback
        : DEFAULT_SOUND_PREFERENCES.studyFeedback,
    interfaceSounds:
      typeof src.interfaceSounds === "boolean"
        ? src.interfaceSounds
        : DEFAULT_SOUND_PREFERENCES.interfaceSounds,
    cardTransitions:
      typeof src.cardTransitions === "boolean"
        ? src.cardTransitions
        : DEFAULT_SOUND_PREFERENCES.cardTransitions,
    timerWarnings:
      typeof src.timerWarnings === "boolean"
        ? src.timerWarnings
        : DEFAULT_SOUND_PREFERENCES.timerWarnings,
  };
}

/**
 * Reads the last persisted device sound preferences (used on pre-auth routes
 * like startup intro and login theme toggle without any network call).
 */
export function getGlobalSoundPreferences(): SoundPreferences {
  const stored = readStorageJson<Partial<SoundPreferences>>(
    GLOBAL_SOUND_PREFS_KEY,
    DEFAULT_SOUND_PREFERENCES
  );
  return sanitizeSoundPreferences(stored);
}

export function getSoundPreferences(userId: string): SoundPreferences {
  const keys = getUserStorageKeys(userId);
  const stored = readStorageJson<Partial<SoundPreferences>>(
    keys.soundPreferences,
    DEFAULT_SOUND_PREFERENCES
  );
  return sanitizeSoundPreferences(stored);
}

export function setSoundPreferences(
  userId: string,
  prefs: SoundPreferences
): void {
  const sanitized = sanitizeSoundPreferences(prefs);
  writeStorageJson(getUserStorageKeys(userId).soundPreferences, sanitized);
  // Mirror to device-level key so startup intro & pre-auth UI honor user audio settings
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(GLOBAL_SOUND_PREFS_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function resetSoundPreferences(userId: string): SoundPreferences {
  setSoundPreferences(userId, DEFAULT_SOUND_PREFERENCES);
  return { ...DEFAULT_SOUND_PREFERENCES };
}

// Bookmarked reviewers
export function getBookmarkedReviewers(userId: string): BookmarkReviewerEntry[] {
  const list = readStorageJson<unknown>(
    getUserStorageKeys(userId).bookmarkedReviewers,
    []
  );
  return Array.isArray(list) ? (list as BookmarkReviewerEntry[]) : [];
}

export function toggleReviewerBookmark(
  userId: string,
  entry: Omit<BookmarkReviewerEntry, "savedAt">
): boolean {
  const keys = getUserStorageKeys(userId);
  const current = getBookmarkedReviewers(userId);
  const exists = current.some((item) => item.reviewerId === entry.reviewerId);
  if (exists) {
    writeStorageJson(
      keys.bookmarkedReviewers,
      current.filter((item) => item.reviewerId !== entry.reviewerId)
    );
    return false;
  }
  const next: BookmarkReviewerEntry[] = [
    { ...entry, savedAt: Date.now() },
    ...current,
  ];
  writeStorageJson(keys.bookmarkedReviewers, next);
  return true;
}

export function clearBookmarkedReviewers(userId: string): void {
  writeStorageJson(getUserStorageKeys(userId).bookmarkedReviewers, []);
}

// Bookmarked questions
export function getBookmarkedQuestions(userId: string): BookmarkQuestionEntry[] {
  const list = readStorageJson<unknown>(
    getUserStorageKeys(userId).bookmarkedQuestions,
    []
  );
  return Array.isArray(list) ? (list as BookmarkQuestionEntry[]) : [];
}

export function toggleQuestionBookmark(
  userId: string,
  entry: Omit<BookmarkQuestionEntry, "savedAt">
): boolean {
  const keys = getUserStorageKeys(userId);
  const current = getBookmarkedQuestions(userId);
  const exists = current.some((item) => item.questionId === entry.questionId);
  if (exists) {
    writeStorageJson(
      keys.bookmarkedQuestions,
      current.filter((item) => item.questionId !== entry.questionId)
    );
    return false;
  }
  const next: BookmarkQuestionEntry[] = [
    { ...entry, savedAt: Date.now() },
    ...current,
  ];
  writeStorageJson(keys.bookmarkedQuestions, next);
  return true;
}

export function clearBookmarkedQuestions(userId: string): void {
  writeStorageJson(getUserStorageKeys(userId).bookmarkedQuestions, []);
}

// Mistakes (deduplicated per user)
export function getMistakes(userId: string): MistakeEntry[] {
  const list = readStorageJson<unknown>(getUserStorageKeys(userId).mistakes, []);
  return Array.isArray(list) ? (list as MistakeEntry[]) : [];
}

export function recordMistakes(
  userId: string,
  entries: Array<{ questionId: string; topicId: string; subjectId: string }>
): MistakeEntry[] {
  if (entries.length === 0) return getMistakes(userId);
  const existing = getMistakes(userId);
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
  writeStorageJson(getUserStorageKeys(userId).mistakes, merged);
  return merged;
}

export function removeMistake(userId: string, questionId: string): void {
  const next = getMistakes(userId).filter(
    (item) => item.questionId !== questionId
  );
  writeStorageJson(getUserStorageKeys(userId).mistakes, next);
}

export function clearMistakes(userId: string): void {
  writeStorageJson(getUserStorageKeys(userId).mistakes, []);
}

// Per-question quiz/exam answer history (strictly user-namespaced, client-side, zero DB egress)
export function getQuestionHistory(
  userId: string
): Record<string, QuestionAnswerHistoryEntry> {
  const raw = readStorageJson<unknown>(
    getUserStorageKeys(userId).questionHistory,
    {}
  );
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, QuestionAnswerHistoryEntry>;
}

export function recordQuestionAnswers(
  userId: string,
  entries: Array<{
    questionId: string;
    topicId: string;
    subjectId: string;
    isCorrect: boolean;
  }>,
  now: number = Date.now()
): Record<string, QuestionAnswerHistoryEntry> {
  if (entries.length === 0) return getQuestionHistory(userId);
  const current = { ...getQuestionHistory(userId) };
  for (const entry of entries) {
    if (!entry.questionId) continue;
    const prev = current[entry.questionId];
    current[entry.questionId] = {
      topicId: entry.topicId || prev?.topicId || "",
      subjectId: entry.subjectId || prev?.subjectId || "",
      attempts: (prev?.attempts ?? 0) + 1,
      correctCount: (prev?.correctCount ?? 0) + (entry.isCorrect ? 1 : 0),
      incorrectCount: (prev?.incorrectCount ?? 0) + (entry.isCorrect ? 0 : 1),
      lastAnsweredAt: now,
      lastOutcome: entry.isCorrect ? "correct" : "incorrect",
    };
  }
  writeStorageJson(getUserStorageKeys(userId).questionHistory, current);
  return current;
}

export function clearQuestionHistory(userId: string): void {
  writeStorageJson(getUserStorageKeys(userId).questionHistory, {});
}

// Flashcard progress
export function getFlashcardProgress(
  userId: string
): Record<string, FlashcardProgressEntry> {
  const raw = readStorageJson<unknown>(
    getUserStorageKeys(userId).flashcardProgress,
    {}
  );
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, FlashcardProgressEntry>;
}

export function setFlashcardCardStatus(
  userId: string,
  questionId: string,
  status: FlashcardStatus
): void {
  const current = getFlashcardProgress(userId);
  current[questionId] = { status, updatedAt: Date.now() };
  writeStorageJson(getUserStorageKeys(userId).flashcardProgress, current);
}

// Client-side SM-2 Spaced Repetition progress (zero backend writes per rating)
export function getSrsProgress(userId: string): Record<string, SrsCardState> {
  const raw = readStorageJson<unknown>(
    getUserStorageKeys(userId).srsProgress,
    {}
  );
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, SrsCardState>;
}

export function recordSrsCardReview(
  userId: string,
  cardKey: string,
  rating: SrsRating,
  now = Date.now()
): SrsCardState {
  const current = getSrsProgress(userId);
  const nextState = reviewSrsCard(current[cardKey], rating, now);
  current[cardKey] = nextState;
  writeStorageJson(getUserStorageKeys(userId).srsProgress, current);

  // Keep lightweight flashcardProgress in sync for dashboard summaries
  const simpleStatus: FlashcardStatus =
    rating === "again" || rating === "hard" ? "learning" : "known";
  setFlashcardCardStatus(userId, cardKey, simpleStatus);

  return nextState;
}

export function resetSrsCard(userId: string, cardKey: string): void {
  const current = getSrsProgress(userId);
  if (cardKey in current) {
    delete current[cardKey];
    writeStorageJson(getUserStorageKeys(userId).srsProgress, current);
  }
}

// Recently opened reviewers
export function getRecentReviewers(userId: string): RecentReviewerEntry[] {
  const list = readStorageJson<unknown>(
    getUserStorageKeys(userId).recentReviewers,
    []
  );
  return Array.isArray(list) ? (list as RecentReviewerEntry[]) : [];
}

export function recordRecentReviewer(
  userId: string,
  entry: Omit<RecentReviewerEntry, "openedAt">
): void {
  const now = Date.now();
  const current = getRecentReviewers(userId).filter(
    (item) => item.reviewerId !== entry.reviewerId
  );
  const next: RecentReviewerEntry[] = [
    { ...entry, openedAt: now },
    ...current,
  ].slice(0, MAX_RECENT_REVIEWERS);
  writeStorageJson(getUserStorageKeys(userId).recentReviewers, next);
  if (entry.subjectId) {
    recordRecentSubject(userId, entry.subjectId, now);
  }
}

// Recently accessed subjects (client-side local prioritization, zero network egress)
export function getRecentSubjects(userId: string): RecentSubjectEntry[] {
  const list = readStorageJson<unknown>(
    getUserStorageKeys(userId).recentSubjects,
    []
  );
  return Array.isArray(list) ? (list as RecentSubjectEntry[]) : [];
}

export function recordRecentSubject(
  userId: string,
  subjectId: string,
  openedAt: number = Date.now()
): void {
  if (!subjectId) return;
  const current = getRecentSubjects(userId).filter(
    (item) => item.subjectId !== subjectId
  );
  const next: RecentSubjectEntry[] = [
    { subjectId, openedAt },
    ...current,
  ].slice(0, MAX_RECENT_SUBJECTS);
  writeStorageJson(getUserStorageKeys(userId).recentSubjects, next);
}

// Bounded quiz history
export function getQuizHistory(userId: string): QuizResultSummary[] {
  const list = readStorageJson<unknown>(
    getUserStorageKeys(userId).quizHistory,
    []
  );
  return Array.isArray(list) ? (list as QuizResultSummary[]) : [];
}

export function appendQuizHistory(
  userId: string,
  summary: QuizResultSummary
): QuizResultSummary[] {
  const current = getQuizHistory(userId).filter(
    (item) => item.id !== summary.id
  );
  const next = [summary, ...current].slice(0, MAX_QUIZ_HISTORY);
  writeStorageJson(getUserStorageKeys(userId).quizHistory, next);
  return next;
}

export function clearQuizHistory(userId: string): void {
  writeStorageJson(getUserStorageKeys(userId).quizHistory, []);
  removeStorageKey(getUserStorageKeys(userId).quizReports);
}

// Full reports for reviewing recent sessions (bounded; oldest dropped first)
export function getQuizReports(userId: string): CompletedQuizReport[] {
  const list = readStorageJson<unknown>(
    getUserStorageKeys(userId).quizReports,
    []
  );
  return Array.isArray(list) ? (list as CompletedQuizReport[]) : [];
}

export function getQuizReport(
  userId: string,
  reportId: string
): CompletedQuizReport | null {
  return (
    getQuizReports(userId).find((report) => report.summary?.id === reportId) ??
    null
  );
}

/** Returns false when the report could not be stored (e.g. storage is full). */
export function saveQuizReport(
  userId: string,
  report: CompletedQuizReport
): boolean {
  const key = getUserStorageKeys(userId).quizReports;
  let next = [
    report,
    ...getQuizReports(userId).filter((item) => item.summary?.id !== report.summary.id),
  ].slice(0, MAX_QUIZ_REPORTS);
  // If storage is full, drop the oldest saved reports until it fits.
  while (next.length > 0) {
    if (writeStorageJson(key, next)) return true;
    next = next.slice(0, -1);
  }
  return false;
}

// Ongoing quiz session
export function getActiveQuizSession(userId: string): ActiveQuizSession | null {
  const session = readStorageJson<ActiveQuizSession | null>(
    getUserStorageKeys(userId).activeQuiz,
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

export function saveActiveQuizSession(
  userId: string,
  session: ActiveQuizSession | null
): void {
  const key = getUserStorageKeys(userId).activeQuiz;
  if (!session) {
    removeStorageKey(key);
    return;
  }
  writeStorageJson(key, session);
}

// ============================================================================
// MEMORIZE PROGRESS, CUSTOM ITEMS, ACTIVE SESSION & CONTEXTUAL LAUNCH HANDOFF
// ============================================================================
const PENDING_MEMORIZE_LAUNCH_KEY = "folionz:pending_memorize_launch";
export const MAX_MEMORIZE_CUSTOM_ITEMS = 120;

export function sanitizeMemorizePreferences(
  raw: Partial<MemorizePreferences> | null | undefined
): MemorizePreferences {
  const src = raw ?? {};
  const validStrategy =
    src.maskStrategy === "random" ||
    src.maskStrategy === "keywords" ||
    src.maskStrategy === "adaptive"
      ? src.maskStrategy
      : DEFAULT_MEMORIZE_PREFERENCES.maskStrategy;

  const validContentScope =
    src.contentScope === "answer_only" ||
    src.contentScope === "explanation_only" ||
    src.contentScope === "answer_and_explanation"
      ? src.contentScope
      : DEFAULT_MEMORIZE_PREFERENCES.contentScope;

  return {
    smartShuffle:
      typeof src.smartShuffle === "boolean"
        ? src.smartShuffle
        : DEFAULT_MEMORIZE_PREFERENCES.smartShuffle,
    maskStrategy: validStrategy,
    adaptiveFirstLetter:
      typeof src.adaptiveFirstLetter === "boolean"
        ? src.adaptiveFirstLetter
        : DEFAULT_MEMORIZE_PREFERENCES.adaptiveFirstLetter,
    guidedAutoAdjust:
      typeof src.guidedAutoAdjust === "boolean"
        ? src.guidedAutoAdjust
        : DEFAULT_MEMORIZE_PREFERENCES.guidedAutoAdjust,
    contentScope: validContentScope,
  };
}

export function getMemorizePreferences(userId: string): MemorizePreferences {
  const stored = readStorageJson<Partial<MemorizePreferences>>(
    getUserStorageKeys(userId).memorizePreferences,
    DEFAULT_MEMORIZE_PREFERENCES
  );
  return sanitizeMemorizePreferences(stored);
}

export function setMemorizePreferences(
  userId: string,
  prefs: Partial<MemorizePreferences>
): MemorizePreferences {
  const merged = sanitizeMemorizePreferences({
    ...getMemorizePreferences(userId),
    ...prefs,
  });
  writeStorageJson(getUserStorageKeys(userId).memorizePreferences, merged);
  return merged;
}

export function getMemorizeProgress(
  userId: string
): Record<string, MemorizeProgressRecord> {
  const data = readStorageJson<unknown>(
    getUserStorageKeys(userId).memorizeProgress,
    {}
  );
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  return data as Record<string, MemorizeProgressRecord>;
}

export function saveMemorizeProgressMap(
  userId: string,
  next: Record<string, MemorizeProgressRecord>
): void {
  writeStorageJson(getUserStorageKeys(userId).memorizeProgress, next);
}

export function recordMemorizeItemOutcome(
  userId: string,
  item: MemorizeItem,
  outcome: MemorizeRecallOutcome,
  now = Date.now()
): {
  record: MemorizeProgressRecord;
  shouldRepeatInSession: boolean;
  nextRecommendedAction: string;
} {
  const current = getMemorizeProgress(userId);
  const result = recordMemorizeOutcome(current[item.id], item, outcome, now);
  saveMemorizeProgressMap(userId, {
    ...current,
    [item.id]: result.record,
  });
  return result;
}

export function getMemorizeCustomItems(userId: string): MemorizeCustomItem[] {
  const list = readStorageJson<unknown>(
    getUserStorageKeys(userId).memorizeCustomItems,
    []
  );
  return Array.isArray(list) ? (list as MemorizeCustomItem[]) : [];
}

export function saveMemorizeCustomItem(
  userId: string,
  item: MemorizeCustomItem
): MemorizeCustomItem[] {
  const current = getMemorizeCustomItems(userId).filter(
    (entry) => entry.id !== item.id
  );
  const next = [item, ...current].slice(0, MAX_MEMORIZE_CUSTOM_ITEMS);
  writeStorageJson(getUserStorageKeys(userId).memorizeCustomItems, next);
  return next;
}

export function deleteMemorizeCustomItem(
  userId: string,
  itemId: string
): MemorizeCustomItem[] {
  const next = getMemorizeCustomItems(userId).filter(
    (entry) => entry.id !== itemId
  );
  writeStorageJson(getUserStorageKeys(userId).memorizeCustomItems, next);
  const progress = getMemorizeProgress(userId);
  if (progress[itemId]) {
    const rest = { ...progress };
    delete rest[itemId];
    saveMemorizeProgressMap(userId, rest);
  }
  return next;
}

export function getActiveMemorizeSession(userId: string): MemorizeSession | null {
  const session = readStorageJson<MemorizeSession | null>(
    getUserStorageKeys(userId).activeMemorizeSession,
    null
  );
  if (
    !session ||
    typeof session !== "object" ||
    !Array.isArray(session.items) ||
    session.items.length === 0
  ) {
    return null;
  }
  return session;
}

export function saveActiveMemorizeSession(
  userId: string,
  session: MemorizeSession | null
): void {
  const key = getUserStorageKeys(userId).activeMemorizeSession;
  if (!session) {
    removeStorageKey(key);
    return;
  }
  writeStorageJson(key, session);
}

export function setPendingMemorizeLaunch(payload: MemorizePendingLaunch): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      PENDING_MEMORIZE_LAUNCH_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function consumePendingMemorizeLaunch(): MemorizePendingLaunch | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_MEMORIZE_LAUNCH_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(PENDING_MEMORIZE_LAUNCH_KEY);
    const parsed = JSON.parse(raw) as MemorizePendingLaunch;
    if (!parsed || typeof parsed !== "object" || !parsed.sourceKind) return null;
    // Ignore stale payloads older than 10 minutes
    if (typeof parsed.createdAt === "number" && Date.now() - parsed.createdAt > 600_000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// Export / Import / Reset user-scoped local study progress
export function exportLocalStudyData(userId: string): LocalStudyExportPayload {
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    theme: getThemePreference(),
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
    recentReviewers: getRecentReviewers(userId),
    recentSubjects: getRecentSubjects(userId),
    quizHistory: getQuizHistory(userId),
    activeQuiz: null,
  };
}

export function parseLocalStudyImport(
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

  return { ok: true, data: validated.data as LocalStudyExportPayload };
}

export function applyImportedLocalStudyData(
  userId: string,
  data: LocalStudyExportPayload
): void {
  const keys = getUserStorageKeys(userId);
  setThemePreference(data.theme);
  setQuizPreferences(userId, data.quizPreferences);
  if (data.soundPreferences) {
    setSoundPreferences(userId, data.soundPreferences);
  }
  if (data.memorizePreferences) {
    setMemorizePreferences(userId, data.memorizePreferences);
  }
  if (data.importPromptPreferences) {
    setImportPromptPreferences(userId, data.importPromptPreferences);
  }
  writeStorageJson(keys.bookmarkedReviewers, data.bookmarkedReviewers);
  writeStorageJson(keys.bookmarkedQuestions, data.bookmarkedQuestions);
  writeStorageJson(keys.mistakes, data.mistakes);
  if (data.questionHistory) {
    writeStorageJson(keys.questionHistory, data.questionHistory);
  }
  writeStorageJson(keys.flashcardProgress, data.flashcardProgress);
  if (data.srsProgress) {
    writeStorageJson(keys.srsProgress, data.srsProgress);
  }
  if (data.memorizeProgress) {
    writeStorageJson(keys.memorizeProgress, data.memorizeProgress);
  }
  if (Array.isArray(data.memorizeCustomItems)) {
    writeStorageJson(
      keys.memorizeCustomItems,
      data.memorizeCustomItems.slice(0, MAX_MEMORIZE_CUSTOM_ITEMS)
    );
  }
  writeStorageJson(
    keys.recentReviewers,
    data.recentReviewers.slice(0, MAX_RECENT_REVIEWERS)
  );
  if (Array.isArray(data.recentSubjects)) {
    writeStorageJson(
      keys.recentSubjects,
      data.recentSubjects.slice(0, MAX_RECENT_SUBJECTS)
    );
  }
  writeStorageJson(
    keys.quizHistory,
    data.quizHistory.slice(0, MAX_QUIZ_HISTORY)
  );
}

export function importLocalStudyData(
  userId: string,
  rawJson: string
): { ok: true; data: LocalStudyExportPayload } | { ok: false; error: string } {
  const parsed = parseLocalStudyImport(rawJson);
  if (!parsed.ok) return parsed;
  applyImportedLocalStudyData(userId, parsed.data);
  return parsed;
}

export function getSubjectColors(userId: string): Record<string, string> {
  const raw = readStorageJson<unknown>(
    getUserStorageKeys(userId).subjectColors,
    {}
  );
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cleaned: Record<string, string> = {};
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    const hex = normalizeSubjectHexColor(val);
    if (id && hex) cleaned[id] = hex;
  }
  return cleaned;
}

export function setSubjectColor(
  userId: string,
  subjectId: string,
  color: string | null
): Record<string, string> {
  const current = getSubjectColors(userId);
  const normalized = normalizeSubjectHexColor(color);
  if (normalized) {
    current[subjectId] = normalized;
  } else {
    delete current[subjectId];
  }
  writeStorageJson(getUserStorageKeys(userId).subjectColors, current);
  return current;
}

export function removeSubjectColor(userId: string, subjectId: string): void {
  setSubjectColor(userId, subjectId, null);
}

export function resetLocalStudyProgress(userId: string): void {
  const keys = getUserStorageKeys(userId);
  removeStorageKey(keys.bookmarkedReviewers);
  removeStorageKey(keys.bookmarkedQuestions);
  removeStorageKey(keys.mistakes);
  removeStorageKey(keys.questionHistory);
  removeStorageKey(keys.flashcardProgress);
  removeStorageKey(keys.srsProgress);
  removeStorageKey(keys.memorizeProgress);
  removeStorageKey(keys.memorizeCustomItems);
  removeStorageKey(keys.activeMemorizeSession);
  removeStorageKey(keys.recentReviewers);
  removeStorageKey(keys.recentSubjects);
  removeStorageKey(keys.quizHistory);
  removeStorageKey(keys.quizReports);
  removeStorageKey(keys.activeQuiz);
}
