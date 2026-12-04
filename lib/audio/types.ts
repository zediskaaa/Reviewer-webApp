export type SoundEvent =
  | "appIntro"
  | "themeSwitch"
  | "navTap"
  | "bookmark"
  | "correct"
  | "incorrect"
  | "partialCorrect"
  | "quizSubmit"
  | "cardFlip"
  | "cardReveal"
  | "ratingAgain"
  | "ratingHard"
  | "ratingGood"
  | "ratingEasy"
  | "memorizeWordReveal"
  | "memorizeLetterComplete"
  | "memorizeConceal"
  | "memorizeDifficultyStep"
  | "memorizeShuffle"
  | "sequencePickup"
  | "sequenceShift"
  | "sequenceDrop"
  | "quizComplete"
  | "perfectScore"
  | "sessionComplete"
  | "timerWarning"
  | "timeExpired"
  | "success"
  | "error"
  | "warning";

export type SoundCategory =
  | "startup"
  | "study"
  | "interface"
  | "transitions"
  | "timer";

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
  appIntro: {
    category: "startup",
    priority: "high",
    cooldownMs: 2000,
    durationMs: 740,
    label: "App intro",
    description: "Signature atmospheric chime",
  },
  themeSwitch: {
    category: "interface",
    priority: "low",
    cooldownMs: 140,
    durationMs: 185,
    label: "Theme switching",
    description: "Soft tonal sweep",
  },
  navTap: {
    category: "interface",
    priority: "low",
    cooldownMs: 70,
    durationMs: 55,
    label: "Navigation",
    description: "Short, refined digital tap",
  },
  bookmark: {
    category: "interface",
    priority: "low",
    cooldownMs: 120,
    durationMs: 140,
    label: "Bookmark saved",
    description: "Clean crystalline tuck",
  },
  correct: {
    category: "study",
    priority: "normal",
    cooldownMs: 110,
    durationMs: 320,
    label: "Correct answer",
    description: "Crisp ascending chime",
  },
  incorrect: {
    category: "study",
    priority: "normal",
    cooldownMs: 110,
    durationMs: 260,
    label: "Incorrect answer",
    description: "Gentle descending tone",
  },
  partialCorrect: {
    category: "study",
    priority: "normal",
    cooldownMs: 110,
    durationMs: 220,
    label: "Partially correct",
    description: "Balanced neutral pluck",
  },
  quizSubmit: {
    category: "study",
    priority: "normal",
    cooldownMs: 180,
    durationMs: 150,
    label: "Exam submission",
    description: "Clean neutral submit tone",
  },
  cardFlip: {
    category: "transitions",
    priority: "low",
    cooldownMs: 75,
    durationMs: 125,
    label: "Flashcard flip",
    description: "Lightweight, textured whoosh",
  },
  cardReveal: {
    category: "transitions",
    priority: "low",
    cooldownMs: 75,
    durationMs: 145,
    label: "Flashcard reveal",
    description: "Soft airy answer lift",
  },
  ratingAgain: {
    category: "study",
    priority: "normal",
    cooldownMs: 95,
    durationMs: 190,
    label: "Again rating",
    description: "Soft neutral low tone",
  },
  ratingHard: {
    category: "study",
    priority: "normal",
    cooldownMs: 95,
    durationMs: 190,
    label: "Hard rating",
    description: "Muted single note",
  },
  ratingGood: {
    category: "study",
    priority: "normal",
    cooldownMs: 95,
    durationMs: 260,
    label: "Good rating",
    description: "Warm double chime",
  },
  ratingEasy: {
    category: "study",
    priority: "normal",
    cooldownMs: 95,
    durationMs: 350,
    label: "Easy rating",
    description: "Bright ascending chime",
  },
  memorizeWordReveal: {
    category: "study",
    priority: "low",
    cooldownMs: 65,
    durationMs: 95,
    label: "Memorize word reveal",
    description: "Soft crystalline tick",
  },
  memorizeLetterComplete: {
    category: "study",
    priority: "low",
    cooldownMs: 85,
    durationMs: 215,
    label: "First Letter completion",
    description: "Subtle tonal shimmer",
  },
  memorizeConceal: {
    category: "study",
    priority: "low",
    cooldownMs: 75,
    durationMs: 135,
    label: "Hide revealed answer",
    description: "Soft downward concealment",
  },
  memorizeDifficultyStep: {
    category: "study",
    priority: "low",
    cooldownMs: 90,
    durationMs: 165,
    label: "Difficulty progression",
    description: "Short ascending progression",
  },
  memorizeShuffle: {
    category: "study",
    priority: "low",
    cooldownMs: 90,
    durationMs: 125,
    label: "Smart shuffle",
    description: "Subtle crystalline pattern ripple",
  },
  sequencePickup: {
    category: "study",
    priority: "low",
    cooldownMs: 80,
    durationMs: 70,
    label: "Sequence pickup",
    description: "Light tactile pop",
  },
  sequenceShift: {
    category: "study",
    priority: "low",
    cooldownMs: 95,
    durationMs: 38,
    label: "Sequence slot shift",
    description: "Micro insertion tick",
  },
  sequenceDrop: {
    category: "study",
    priority: "normal",
    cooldownMs: 75,
    durationMs: 100,
    label: "Sequence drop",
    description: "Satisfying, controlled click",
  },
  quizComplete: {
    category: "study",
    priority: "high",
    cooldownMs: 550,
    durationMs: 820,
    label: "Quiz completed",
    description: "Elegant harmonic progression",
  },
  perfectScore: {
    category: "study",
    priority: "high",
    cooldownMs: 550,
    durationMs: 1020,
    label: "Perfect score",
    description: "Signature completion chime",
  },
  sessionComplete: {
    category: "study",
    priority: "high",
    cooldownMs: 550,
    durationMs: 760,
    label: "Session completed",
    description: "Premium musical resolution",
  },
  timerWarning: {
    category: "timer",
    priority: "high",
    cooldownMs: 1500,
    durationMs: 340,
    label: "Timer warning",
    description: "Calm attentive double pulse",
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
    priority: "normal",
    cooldownMs: 180,
    durationMs: 175,
    label: "Successful save",
    description: "Clean confirmation tone",
  },
  error: {
    category: "interface",
    priority: "normal",
    cooldownMs: 220,
    durationMs: 220,
    label: "Error",
    description: "Controlled low-mid tone",
  },
  warning: {
    category: "interface",
    priority: "normal",
    cooldownMs: 240,
    durationMs: 255,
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
  /**
   * Used strictly for startup intro chime: attempts immediate playback ONLY when
   * the platform's AudioContext starts in `running` state; if autoplay suspends it,
   * stays silent without queuing a delayed burst.
   */
  allowBeforeGesture?: boolean;
}
