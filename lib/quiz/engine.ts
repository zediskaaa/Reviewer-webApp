import type { QuestionRecord } from "@/types/database";
import type {
  ActiveQuizSession,
  CompletedQuizReport,
  QuestionCheckResult,
  QuizConfig,
  QuizUserAnswer,
} from "@/types/quiz";
import type { MistakeEntry, QuestionAnswerHistoryEntry } from "@/types/storage";
import { checkQuestionAnswer } from "@/lib/quiz/checker";
import { resolveCompletedDurationSeconds } from "@/lib/quiz/duration";
import {
  getDefaultSelectionMode,
  selectRotatedQuestions,
} from "@/lib/quiz/rotation";

export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function prepareQuestionForQuiz(
  question: QuestionRecord,
  shuffleChoices: boolean,
  rng: () => number = Math.random
): QuestionRecord {
  if (!shuffleChoices) return question;

  if (question.type === "multiple_choice") {
    return {
      ...question,
      choices: shuffleArray(question.choices, rng),
    };
  }

  if (question.type === "matching") {
    return {
      ...question,
      choices: {
        prompts: question.choices.prompts,
        options: shuffleArray(question.choices.options, rng),
      },
    };
  }

  return question;
}

export function generateQuizSession(
  pool: readonly QuestionRecord[],
  config: QuizConfig,
  options?: {
    sourceLabel?: string;
    rng?: () => number;
    questionHistory?: Record<string, QuestionAnswerHistoryEntry>;
    mistakes?: readonly MistakeEntry[];
    subjectIdByTopic?: ReadonlyMap<string, string>;
    /** When true, preserves the caller's already-rotated question order without re-selecting. */
    preservePoolOrder?: boolean;
  }
): ActiveQuizSession {
  const rng = options?.rng ?? Math.random;
  let picked: QuestionRecord[];

  if (options?.preservePoolOrder) {
    const seen = new Set<string>();
    picked = [];
    for (const q of pool) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      picked.push(q);
      if (picked.length >= Math.max(1, config.questionCount)) break;
    }
  } else {
    const selectionMode =
      config.selectionMode ?? getDefaultSelectionMode(config.mode);
    const { selected } = selectRotatedQuestions(pool, {
      mode: selectionMode,
      requestedCount: Math.max(1, config.questionCount),
      topicIds: config.topicIds,
      questionTypes: config.questionTypes,
      randomizeOrder: config.randomizeOrder,
      questionHistory: options?.questionHistory,
      mistakes: options?.mistakes,
      subjectIdByTopic: options?.subjectIdByTopic,
      rng,
    });
    picked = selected;
  }

  const selected = picked.map((q) =>
    prepareQuestionForQuiz(q, config.shuffleChoices, rng)
  );

  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `quiz-${Date.now()}-${Math.floor(rng() * 1e6)}`;

  return {
    id,
    startedAt: Date.now(),
    elapsedSeconds: 0,
    config,
    questions: selected,
    answers: {},
    checkedIds: [],
    recordedHistoryIds: [],
    currentIndex: 0,
    remainingSeconds: config.timeLimitMinutes ? config.timeLimitMinutes * 60 : null,
    sourceLabel: options?.sourceLabel,
  };
}

export function evaluateQuizSession(
  session: ActiveQuizSession,
  subjectLabel: string
): CompletedQuizReport {
  const results: Record<string, QuestionCheckResult> = {};
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  const incorrectQuestionIds: string[] = [];

  for (const question of session.questions) {
    const userAnswer: QuizUserAnswer | undefined = session.answers[question.id];
    const check = checkQuestionAnswer(question, userAnswer);
    results[question.id] = check;

    if (!check.isAnswered) {
      unansweredCount += 1;
      incorrectQuestionIds.push(question.id);
    } else if (check.isCorrect) {
      correctCount += 1;
    } else {
      incorrectCount += 1;
      incorrectQuestionIds.push(question.id);
    }
  }

  const totalQuestions = session.questions.length;
  const percentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const durationSeconds = resolveCompletedDurationSeconds(session);

  return {
    summary: {
      id: session.id,
      completedAt: Date.now(),
      mode: session.config.mode,
      subjectLabel: session.sourceLabel ?? subjectLabel,
      totalQuestions,
      correctCount,
      incorrectCount,
      unansweredCount,
      percentage,
      durationSeconds,
      incorrectQuestionIds,
    },
    questions: session.questions,
    answers: session.answers,
    results,
    config: session.config,
  };
}
