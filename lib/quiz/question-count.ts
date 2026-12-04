/**
 * Pure client-side calculations for Practice Quiz & Exam question count
 * selection, dynamic availability clamping, and slider progress geometry.
 */

export const MAX_SESSION_QUESTIONS = 100;

export const QUESTION_COUNT_PRESETS = [10, 20, 30, 50, 75, 100] as const;

export interface QuestionCountBounds {
  /** Total eligible questions matching active subject, topic, and type filters. */
  totalAvailable: number;
  /** Session cap: Math.min(100, availableEligibleQuestions). */
  maximumQuestions: number;
  /** True when at least 1 eligible question exists. */
  hasQuestions: boolean;
  /** True when total available questions exceed the 100-question session limit. */
  isCappedAtSessionLimit: boolean;
}

export function computeQuestionCountBounds(
  availableEligibleQuestions: number
): QuestionCountBounds {
  const safeAvailable = Number.isFinite(availableEligibleQuestions)
    ? Math.max(0, Math.floor(availableEligibleQuestions))
    : 0;
  const maximumQuestions = Math.min(MAX_SESSION_QUESTIONS, safeAvailable);

  return {
    totalAvailable: safeAvailable,
    maximumQuestions,
    hasQuestions: maximumQuestions > 0,
    isCappedAtSessionLimit: safeAvailable > MAX_SESSION_QUESTIONS,
  };
}

/**
 * Clamps a requested question count cleanly into `[1, maximumQuestions]`,
 * returning `0` when no eligible questions are available.
 */
export function clampQuestionCount(
  requested: number,
  maximumQuestions: number
): number {
  const safeMax = Number.isFinite(maximumQuestions)
    ? Math.max(0, Math.floor(maximumQuestions))
    : 0;
  if (safeMax <= 0) return 0;

  const safeRequested = Number.isFinite(requested) ? Math.floor(requested) : 1;
  return Math.min(safeMax, Math.max(1, safeRequested));
}

/**
 * Safely computes the range slider fill percentage in `[0, 100]`.
 * Prevents division-by-zero / NaN when `maximumQuestions` is 0 or 1.
 */
export function computeSliderFillPercent(
  selectedCount: number,
  maximumQuestions: number
): number {
  if (maximumQuestions <= 0) return 0;
  if (maximumQuestions === 1) return 100;

  const clamped = clampQuestionCount(selectedCount, maximumQuestions);
  const ratio = (clamped - 1) / (maximumQuestions - 1);
  return Math.max(0, Math.min(100, Number((ratio * 100).toFixed(3))));
}

export interface SliderTicks {
  minLabel: string;
  midLabel: string | null;
  maxLabel: string;
}

/**
 * Produces clean slider tick markers without duplicate or inverted labels
 * for edge cases (`maximumQuestions` = 0, 1, or 2).
 */
export function computeSliderTicks(maximumQuestions: number): SliderTicks {
  if (maximumQuestions <= 0) {
    return { minLabel: "0", midLabel: null, maxLabel: "0" };
  }
  if (maximumQuestions === 1) {
    return { minLabel: "1", midLabel: null, maxLabel: "1" };
  }
  const mid = Math.round(maximumQuestions / 2);
  return {
    minLabel: "1",
    midLabel: mid > 1 && mid < maximumQuestions ? String(mid) : null,
    maxLabel: String(maximumQuestions),
  };
}
