import type { QuestionRecord } from "@/types/database";
import type {
  ActiveQuizSession,
  CompletedQuizReport,
  QuestionCheckResult,
  QuizConfig,
  QuizUserAnswer,
} from "@/types/quiz";
import { checkQuestionAnswer } from "@/lib/quiz/checker";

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
  options?: { sourceLabel?: string; rng?: () => number }
): ActiveQuizSession {
  const rng = options?.rng ?? Math.random;
  const typeSet = new Set(config.questionTypes);
  const topicSet = new Set(config.topicIds);

  const filtered = pool.filter((q) => {
    const matchesTopic = topicSet.size === 0 || topicSet.has(q.topic_id);
    const matchesType = typeSet.size === 0 || typeSet.has(q.type);
    return matchesTopic && matchesType;
  });

  const ordered = config.randomizeOrder ? shuffleArray(filtered, rng) : [...filtered];
  const selected = ordered
    .slice(0, Math.max(1, config.questionCount))
    .map((q) => prepareQuestionForQuiz(q, config.shuffleChoices, rng));

  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `quiz-${Date.now()}-${Math.floor(rng() * 1e6)}`;

  return {
    id,
    startedAt: Date.now(),
    config,
    questions: selected,
    answers: {},
    checkedIds: [],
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
  const durationSeconds = Math.max(
    1,
    Math.round((Date.now() - session.startedAt) / 1000)
  );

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
