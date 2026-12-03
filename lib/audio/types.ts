export type SoundEvent =
  | "correct"
  | "incorrect"
  | "partialCorrect"
  | "cardFlip"
  | "cardReveal"
  | "ratingAgain"
  | "ratingHard"
  | "ratingGood"
  | "ratingEasy"
  | "quizComplete"
  | "perfectScore"
  | "sessionComplete"
  | "timerWarning"
  | "timeExpired"
  | "success"
  | "error"
  | "warning";

export type SoundCategory = "study" | "interface" | "transitions" | "timer";

export type SoundPriority = "low" | "normal" | "high";

export interface SoundSpec {
  category: SoundCategory;
  priority: SoundPriority;
  cooldownMs: number;
  durationMs: number;
  label: string;
  description: string;
}

export const SOUND_SPECS: Record<SoundEvent, SoundSpec> = {
  correct: {
    category: "study",
    priority: "normal",
    cooldownMs: 120,
    durationMs: 320,
    label: "Correct answer",
    description: "Soft ascending chime",
  },
  incorrect: {
    category: "study",
    priority: "normal",
    cooldownMs: 120,
    durationMs: 250,
    label: "Incorrect answer",
    description: "Muted descending tone",
  },
  partialCorrect: {
    category: "study",
    priority: "normal",
    cooldownMs: 120,
    durationMs: 210,
    label: "Partially correct",
    description: "Neutral soft pluck",
  },
  cardFlip: {
    category: "transitions",
    priority: "low",
    cooldownMs: 80,
    durationMs: 120,
    label: "Flashcard flip",
    description: "Gentle paper swipe",
  },
  cardReveal: {
    category: "transitions",
    priority: "low",
    cooldownMs: 80,
    durationMs: 130,
    label: "Flashcard reveal",
    description: "Soft answer lift",
  },
  ratingAgain: {
    category: "study",
    priority: "normal",
    cooldownMs: 100,
    durationMs: 185,
    label: "Again rating",
    description: "Soft neutral low tone",
  },
  ratingHard: {
    category: "study",
    priority: "normal",
    cooldownMs: 100,
    durationMs: 185,
    label: "Hard rating",
    description: "Muted single note",
  },
  ratingGood: {
    category: "study",
    priority: "normal",
    cooldownMs: 100,
    durationMs: 260,
    label: "Good rating",
    description: "Warm double chime",
  },
  ratingEasy: {
    category: "study",
    priority: "normal",
    cooldownMs: 100,
    durationMs: 350,
    label: "Easy rating",
    description: "Bright ascending chime",
  },
  quizComplete: {
    category: "study",
    priority: "high",
    cooldownMs: 600,
    durationMs: 820,
    label: "Quiz completed",
    description: "Elegant harmonic progression",
  },
  perfectScore: {
    category: "study",
    priority: "high",
    cooldownMs: 600,
    durationMs: 1020,
    label: "Perfect score",
    description: "Signature completion chime",
  },
  sessionComplete: {
    category: "study",
    priority: "high",
    cooldownMs: 600,
    durationMs: 740,
    label: "Session completed",
    description: "Warm resolving chord",
  },
  timerWarning: {
    category: "timer",
    priority: "high",
    cooldownMs: 1500,
    durationMs: 340,
    label: "Timer warning",
    description: "Soft double pulse",
  },
  timeExpired: {
    category: "timer",
    priority: "high",
    cooldownMs: 1500,
    durationMs: 680,
    label: "Time expired",
    description: "Gentle closing chime",
  },
  success: {
    category: "interface",
    priority: "low",
    cooldownMs: 200,
    durationMs: 160,
    label: "Successfully saved",
    description: "Soft confirmation pop",
  },
  error: {
    category: "interface",
    priority: "normal",
    cooldownMs: 250,
    durationMs: 210,
    label: "Error alert",
    description: "Gentle low notification",
  },
  warning: {
    category: "interface",
    priority: "normal",
    cooldownMs: 250,
    durationMs: 260,
    label: "Important warning",
    description: "Calm attentive pulse",
  },
};

export interface PlaySoundOptions {
  /** Optional key to prevent duplicate triggers (e.g. Strict Mode / restored state) */
  dedupeKey?: string;
  /** Deduplication window in ms for `dedupeKey` (defaults to 1500ms) */
  dedupeWindowMs?: number;
  /** Preview mode bypasses category switches so users can audition any sound in Settings */
  isPreview?: boolean;
}
