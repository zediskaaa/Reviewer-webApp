"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Info,
  Keyboard,
  Lightbulb,
  ListOrdered,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Type,
  X,
} from "lucide-react";
import { MemorizeIcon } from "@/components/icons/folion-icons";
import { SequenceSortableList } from "@/components/memorize/sequence-sortable-list";
import {
  useCatalog,
  useSuppressFloatingDock,
} from "@/components/providers/workspace-provider";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  useSmartAutoScroll,
  useVirtualKeyboardScroll,
} from "@/hooks/use-smart-scroll";
import {
  extractKeywordsFromText,
  tokenizeMemorizeText,
  type MemorizeToken,
} from "@/lib/memorize/tokenizer";
import {
  evaluateMemorizeModeCompatibility,
  resolveModeForItemCompatibility,
  type ItemCompatibilityReport,
} from "@/lib/memorize/compatibility";
import {
  PROGRESSIVE_LEVELS,
  canReshuffleProgressivePattern,
  getNextProgressiveLevel,
  selectProgressiveHiddenIndices,
} from "@/lib/memorize/progressive";
import {
  buildFirstLetterTokens,
  resolveAdaptiveFirstLetterClueLevel,
  type FirstLetterDisplayToken,
} from "@/lib/memorize/first-letter";
import {
  buildFocusedMistakePractice,
  evaluateTypeFromMemory,
  evaluateTypeFromMemoryWithVariants,
  extractStruggledAndRecalledWordKeys,
  type FocusedMistakeExercise,
  type TypeMemoryEvaluationResult,
} from "@/lib/memorize/comparison";
import {
  buildAssistedEnumerationBank,
  buildShuffledSequenceOrder,
  evaluateAssistedEnumerationBank,
  evaluateSequenceOrder,
  evaluateUnorderedEnumerationRecall,
  type AssistedEnumerationEvaluationResult,
  type SequenceEvaluationResult,
  type UnorderedEnumerationEvaluationResult,
} from "@/lib/memorize/sequence";
import {
  formatNextReviewLabel,
  resolveEffectiveHideLevel,
} from "@/lib/memorize/scheduler";
import {
  recordMemorizeItemOutcome,
  setMemorizePreferences,
  setQuizPreferences,
} from "@/lib/storage/local-store";
import { playSound } from "@/lib/audio/sound-engine";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SoundMuteToggle } from "@/components/ui/sound-mute-toggle";
import { cn } from "@/lib/utils";

const SEGMENTED_TRACK_CLASS =
  "inline-flex items-center gap-0.5 rounded-full border border-border-strong/75 bg-muted/75 p-[3px] shadow-[inset_0_1px_2px_rgba(17,17,24,0.06)] dark:border-border-strong/60 dark:bg-background/85 dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]";

const SEGMENTED_ITEM_BASE_CLASS =
  "rounded-full leading-tight transition-[color,background-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const SEGMENTED_ITEM_ACTIVE_CLASS =
  "bg-brand text-brand-foreground font-semibold shadow-[0_1px_3px_rgba(91,63,214,0.3),0_1px_1px_rgba(17,17,24,0.08)] dark:bg-brand-secondary dark:text-brand-foreground dark:shadow-[0_1px_4px_rgba(112,84,232,0.45)]";

const SEGMENTED_ITEM_INACTIVE_CLASS =
  "text-muted-foreground font-medium hover:text-foreground hover:bg-card/65 dark:hover:bg-surface-subtle/70";
import {
  DEFAULT_MEMORIZE_PREFERENCES,
  MEMORIZE_CONTENT_SCOPE_LABELS,
  MEMORIZE_STATE_LABELS,
  type FirstLetterClueLevel,
  type GuidedStage,
  type MemorizeConcreteMode,
  type MemorizeContentScope,
  type MemorizeEvaluationKind,
  type MemorizeItem,
  type MemorizeMaskStrategy,
  type MemorizePreferences,
  type MemorizeProgressRecord,
  type MemorizeRecallOutcome,
  type MemorizeSession,
  type MemorizeSessionLiveState,
  type ProgressiveHideLevel,
  type TypeCheckMethod,
} from "@/types/memorize";

interface SessionItemResult {
  itemId: string;
  title: string;
  accuracy: number;
  hintsUsed: number;
  wasIndependent: boolean;
  evaluationKind: MemorizeEvaluationKind;
  record: MemorizeProgressRecord;
  recommendation: string;
}

export interface MemorizeStudioProps {
  userId: string;
  session: MemorizeSession;
  progressMap: Record<string, MemorizeProgressRecord>;
  memorizePreferences?: MemorizePreferences;
  onUpdateSession: (next: MemorizeSession | null) => void;
  onExit: () => void;
  onPracticeAgain: (items: MemorizeItem[]) => void;
  onOpenNewSession: () => void;
}

type VisualGuidedBucket =
  | "study"
  | "p25"
  | "p50_75"
  | "first_letter"
  | "recall"
  | "review";

const GUIDED_VISUAL_STEPS: Array<{
  bucket: VisualGuidedBucket;
  targetStage: GuidedStage;
  num: string;
  label: string;
}> = [
  { bucket: "study", targetStage: "study", num: "01", label: "Study" },
  { bucket: "p25", targetStage: "progressive_25", num: "02", label: "25%" },
  { bucket: "p50_75", targetStage: "progressive_50", num: "03", label: "50–75%" },
  { bucket: "first_letter", targetStage: "first_letter", num: "04", label: "Letters" },
  { bucket: "recall", targetStage: "type_memory", num: "05", label: "Recall" },
  { bucket: "review", targetStage: "complete", num: "06", label: "Review" },
];

const CONCRETE_MODES: Array<{
  id: MemorizeConcreteMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "progressive", label: "Progressive", icon: EyeOff },
  { id: "first_letter", label: "First letter", icon: Type },
  { id: "type_memory", label: "Type", icon: Keyboard },
  { id: "sequence", label: "Sequence", icon: ListOrdered },
];

const MASK_STRATEGY_OPTIONS: Array<{
  id: MemorizeMaskStrategy;
  label: string;
  description: string;
}> = [
  {
    id: "adaptive",
    label: "Adaptive",
    description:
      "Prioritizes words you missed or hinted, with balanced rotation and random fallback.",
  },
  {
    id: "keywords",
    label: "Keywords first",
    description:
      "Targets key terms, technical vocabulary, formulas, numbers, and custom keywords.",
  },
  {
    id: "random",
    label: "Random",
    description:
      "Selects eligible words uniformly across the passage at your chosen percentage.",
  },
];

function normalizeGuidedStage(stage: GuidedStage): GuidedStage {
  if (stage === "progressive") return "progressive_25";
  return stage;
}

function getGuidedBucket(stage: GuidedStage): VisualGuidedBucket {
  const norm = normalizeGuidedStage(stage);
  if (norm === "study") return "study";
  if (norm === "progressive_25") return "p25";
  if (norm === "progressive_50" || norm === "progressive_75") return "p50_75";
  if (norm === "first_letter") return "first_letter";
  if (norm === "type_memory") return "recall";
  return "review";
}

function getGuidedStageHideLevel(stage: GuidedStage): ProgressiveHideLevel {
  const norm = normalizeGuidedStage(stage);
  if (norm === "study") return 0;
  if (norm === "progressive_25") return 25;
  if (norm === "progressive_50") return 50;
  if (norm === "progressive_75") return 75;
  return 25;
}

function resolveInitialMaskStrategy(
  config: MemorizeSession["config"],
  prefs: MemorizePreferences
): MemorizeMaskStrategy {
  if (config.maskStrategy) return config.maskStrategy;
  if (prefs.maskStrategy) return prefs.maskStrategy;
  return config.keywordPriorityHiding ? "keywords" : "random";
}

function createSeededRandom(seedStr: string): () => number {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0 || 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

type TypeUiGradingMode = TypeCheckMethod | "self_assess";

const CONTENT_SCOPE_OPTIONS: Array<{
  id: MemorizeContentScope;
  label: string;
  description: string;
  defaultTag?: boolean;
}> = [
  {
    id: "answer_only",
    label: "Answer only",
    description:
      "Focus strictly on the core answer. Explanations stay hidden until after reveal or evaluation.",
    defaultTag: true,
  },
  {
    id: "explanation_only",
    label: "Explanation only",
    description:
      "Practice memorizing the explanation text directly when an explanation is available.",
  },
  {
    id: "answer_and_explanation",
    label: "Answer and explanation",
    description:
      "Memorize both the answer and its explanation together as a single exercise.",
  },
];

const MODE_LABELS: Record<MemorizeConcreteMode, string> = {
  progressive: "Progressive",
  first_letter: "First letter",
  type_memory: "Type",
  sequence: "Sequence",
};

function splitTokensIntoParagraphs<T>(
  list: readonly T[],
  getNewlineRaw: (item: T) => string | null
): T[][] {
  const paragraphs: T[][] = [];
  let current: T[] = [];

  for (const item of list) {
    const nl = getNewlineRaw(item);
    if (nl !== null) {
      const breakCount = (nl.match(/\n/g) ?? []).length;
      if (breakCount >= 2) {
        if (current.length > 0) {
          paragraphs.push(current);
          current = [];
        }
        continue;
      }
    }
    current.push(item);
  }

  if (current.length > 0) {
    paragraphs.push(current);
  }

  return paragraphs;
}

function getValidLiveState(
  session: MemorizeSession,
  item: MemorizeItem | undefined
): MemorizeSessionLiveState | null {
  const ls = session.liveState;
  if (!ls || !item) return null;
  if (ls.itemId !== item.id || ls.itemContentHash !== item.contentHash) {
    return null;
  }
  return ls;
}

export function MemorizeStudio({
  userId,
  session,
  progressMap,
  memorizePreferences = DEFAULT_MEMORIZE_PREFERENCES,
  onUpdateSession,
  onExit,
  onPracticeAgain,
  onOpenNewSession,
}: MemorizeStudioProps) {
  const { catalog } = useCatalog();
  const study = useLocalStudy();
  const smartAutoScrollEnabled = study.quizPreferences.smartAutoScroll;
  const smartScroll = useSmartAutoScroll(smartAutoScrollEnabled);

  const studioCardRef = React.useRef<HTMLDivElement | null>(null);
  const progressiveFooterRef = React.useRef<HTMLDivElement | null>(null);
  const firstLetterActionsRef = React.useRef<HTMLDivElement | null>(null);
  const typeResultRef = React.useRef<HTMLDivElement | null>(null);
  const focusedPracticeRef = React.useRef<HTMLDivElement | null>(null);
  const sequenceResultRef = React.useRef<HTMLDivElement | null>(null);
  const finishedCardRef = React.useRef<HTMLDivElement | null>(null);

  useVirtualKeyboardScroll(studioCardRef, smartAutoScrollEnabled);

  const [focusMode, setFocusMode] = React.useState(false);
  const [optionsOpen, setOptionsOpen] = React.useState(false);
  const [finished, setFinished] = React.useState(false);
  const [sessionResults, setSessionResults] = React.useState<
    SessionItemResult[]
  >([]);

  const currentItem = session.items[session.currentIndex] ?? session.items[0];
  const itemProgress = currentItem ? progressMap[currentItem.id] : undefined;
  const isGuided = session.config.mode === "guided";
  const normalizedGuidedStage = normalizeGuidedStage(session.guidedStage);
  const restoredLive = getValidLiveState(session, currentItem);

  const [contentScope, setContentScope] = React.useState<MemorizeContentScope>(
    () =>
      restoredLive?.contentScope ??
      session.config.contentScope ??
      memorizePreferences.contentScope ??
      "answer_only"
  );

  const compatibility = React.useMemo<ItemCompatibilityReport | null>(
    () =>
      currentItem
        ? evaluateMemorizeModeCompatibility(currentItem, contentScope)
        : null,
    [currentItem, contentScope]
  );

  const effectiveText = compatibility?.effectiveText ?? currentItem?.text ?? "";
  const effectiveContentScope: MemorizeContentScope =
    compatibility?.effectiveContentScope ?? "answer_only";

  const [preferredMode, setPreferredMode] = React.useState<MemorizeConcreteMode>(
    () => {
      if (restoredLive?.preferredMode) return restoredLive.preferredMode;
      if (!isGuided && restoredLive?.activeMode) return restoredLive.activeMode;
      return session.config.mode === "guided"
        ? "progressive"
        : session.config.mode;
    }
  );

  const [unavailableModeNotice, setUnavailableModeNotice] = React.useState<{
    mode: MemorizeConcreteMode;
    reason: string;
    recommendedMode: MemorizeConcreteMode;
  } | null>(null);

  const [explanationOpen, setExplanationOpen] = React.useState(false);

  const modeResolution = React.useMemo(() => {
    if (!compatibility) {
      const fallback: MemorizeConcreteMode =
        session.config.mode === "guided" ? "progressive" : session.config.mode;
      return {
        mode: fallback,
        fellBack: false,
        fallbackMessage: undefined as string | undefined,
      };
    }

    if (isGuided) {
      if (normalizedGuidedStage === "study") {
        return {
          mode: compatibility.recommendedMode,
          fellBack: false,
          fallbackMessage: undefined as string | undefined,
        };
      }
      if (normalizedGuidedStage === "first_letter") {
        if (compatibility.modes.first_letter.compatible) {
          return {
            mode: "first_letter" as MemorizeConcreteMode,
            fellBack: false,
            fallbackMessage: undefined as string | undefined,
          };
        }
        return {
          mode: compatibility.recommendedMode,
          fellBack: true,
          fallbackMessage: compatibility.modes.first_letter.reason,
        };
      }
      if (
        normalizedGuidedStage === "type_memory" ||
        normalizedGuidedStage === "review_mistakes"
      ) {
        if (
          normalizedGuidedStage === "type_memory" &&
          compatibility.modes.sequence.compatible
        ) {
          return {
            mode: "sequence" as MemorizeConcreteMode,
            fellBack: false,
            fallbackMessage: undefined as string | undefined,
          };
        }
        return {
          mode: "type_memory" as MemorizeConcreteMode,
          fellBack: false,
          fallbackMessage: undefined as string | undefined,
        };
      }
      if (compatibility.modes.progressive.compatible) {
        return {
          mode: "progressive" as MemorizeConcreteMode,
          fellBack: false,
          fallbackMessage: undefined as string | undefined,
        };
      }
      return {
        mode: compatibility.recommendedMode,
        fellBack: true,
        fallbackMessage: compatibility.modes.progressive.reason,
      };
    }

    return resolveModeForItemCompatibility(compatibility, preferredMode);
  }, [
    compatibility,
    isGuided,
    normalizedGuidedStage,
    preferredMode,
    session.config.mode,
  ]);

  const effectiveMode: MemorizeConcreteMode = modeResolution.mode;

  const tokens = React.useMemo(
    () => (effectiveText ? tokenizeMemorizeText(effectiveText) : []),
    [effectiveText]
  );

  const eligibleWordCount = React.useMemo(
    () => tokens.filter((t) => t.eligible && t.kind === "word").length,
    [tokens]
  );

  // Intelligent masking preferences (persisted per-user + restored from liveState)
  const [smartShuffle, setSmartShuffle] = React.useState<boolean>(() =>
    restoredLive
      ? restoredLive.smartShuffle
      : (session.config.smartShuffle ?? memorizePreferences.smartShuffle)
  );
  const [maskStrategy, setMaskStrategy] = React.useState<MemorizeMaskStrategy>(
    () =>
      restoredLive
        ? restoredLive.maskStrategy
        : resolveInitialMaskStrategy(session.config, memorizePreferences)
  );
  const [adaptiveFirstLetter, setAdaptiveFirstLetter] = React.useState<boolean>(
    () =>
      restoredLive
        ? restoredLive.adaptiveFirstLetter
        : (session.config.adaptiveFirstLetter ??
          memorizePreferences.adaptiveFirstLetter)
  );
  const [guidedAutoAdjust, setGuidedAutoAdjust] = React.useState<boolean>(
    () =>
      session.config.guidedAutoAdjust ?? memorizePreferences.guidedAutoAdjust
  );

  // Editable keywords (shared between Keywords-first masking & Keywords-only checking)
  const [editableKeywords, setEditableKeywords] = React.useState<string[]>(
    () => {
      if (restoredLive?.editableKeywords?.length) {
        return restoredLive.editableKeywords;
      }
      if (session.config.checking.customKeywords?.length) {
        return session.config.checking.customKeywords;
      }
      return currentItem?.keywords ?? [];
    }
  );
  const [newKeywordDraft, setNewKeywordDraft] = React.useState("");

  // Progressive hiding state — hiddenIndices stored in explicit state so it NEVER
  // reshuffles on theme toggle, resize, modal open/close, sound playback, or hint reveal!
  const [hideLevel, setHideLevel] = React.useState<ProgressiveHideLevel>(() => {
    if (restoredLive) return restoredLive.hideLevel;
    if (isGuided) return getGuidedStageHideLevel(normalizedGuidedStage);
    return resolveEffectiveHideLevel(session.config, itemProgress);
  });
  const [shuffleNonce, setShuffleNonce] = React.useState<number>(
    () => restoredLive?.shuffleNonce ?? 0
  );
  const [hiddenIndices, setHiddenIndices] = React.useState<number[]>(() => {
    if (restoredLive) return restoredLive.hiddenWordIndices;
    if (!currentItem) return [];
    const initLvl = isGuided
      ? getGuidedStageHideLevel(normalizedGuidedStage)
      : resolveEffectiveHideLevel(session.config, itemProgress);
    const initSmart =
      session.config.smartShuffle ?? memorizePreferences.smartShuffle;
    const initStrategy = resolveInitialMaskStrategy(
      session.config,
      memorizePreferences
    );
    return Array.from(
      selectProgressiveHiddenIndices({
        tokens: tokenizeMemorizeText(effectiveText),
        level: initLvl,
        seed: `${currentItem.contentHash}:${effectiveContentScope}`,
        smartShuffle: initSmart,
        strategy: initStrategy,
        shuffleNonce: 0,
        customKeywords: session.config.checking.customKeywords,
        struggledWords: itemProgress?.struggledWords,
      })
    );
  });
  const [patternEpoch, setPatternEpoch] = React.useState(0);
  const [revealedWordHints, setRevealedWordHints] = React.useState<Set<number>>(
    () => new Set(restoredLive?.revealedWordHints ?? [])
  );
  const [revealAll, setRevealAll] = React.useState(
    () => restoredLive?.revealAll ?? false
  );
  const [usedRevealAll, setUsedRevealAll] = React.useState(
    () => restoredLive?.usedRevealAll ?? false
  );
  const [hintsUsed, setHintsUsed] = React.useState(
    () => restoredLive?.hintsUsed ?? 0
  );

  // First letter state with adaptive clue resolution
  const adaptiveFirstLetterResolution = React.useMemo(
    () =>
      resolveAdaptiveFirstLetterClueLevel(
        session.config.firstLetterClueLevel,
        adaptiveFirstLetter,
        itemProgress
      ),
    [session.config.firstLetterClueLevel, adaptiveFirstLetter, itemProgress]
  );
  const [clueLevel, setClueLevel] = React.useState<FirstLetterClueLevel>(() => {
    if (restoredLive) return restoredLive.clueLevel;
    return resolveAdaptiveFirstLetterClueLevel(
      session.config.firstLetterClueLevel,
      session.config.adaptiveFirstLetter ??
        memorizePreferences.adaptiveFirstLetter,
      itemProgress
    ).level;
  });
  const [clueManuallyOverridden, setClueManuallyOverridden] =
    React.useState(false);
  const [firstLetterHints, setFirstLetterHints] = React.useState<Set<number>>(
    () => new Set(restoredLive?.firstLetterHints ?? [])
  );

  // Type from memory + Focused Mistake Practice + Transparent Long-form Self-Assessment state
  const [typePhase, setTypePhase] = React.useState<
    "study" | "recall" | "result" | "focused_practice"
  >(() => {
    if (restoredLive) return restoredLive.typePhase;
    if (isGuided && normalizedGuidedStage === "type_memory") return "recall";
    if (isGuided && normalizedGuidedStage === "review_mistakes") {
      return "focused_practice";
    }
    if (compatibility?.startTypeInRecall) return "recall";
    return "study";
  });
  const [typedInput, setTypedInput] = React.useState(
    () => restoredLive?.typedDraft ?? ""
  );
  const [typeCheckMethod, setTypeCheckMethod] = React.useState<TypeCheckMethod>(
    () => restoredLive?.typeCheckMethod ?? session.config.checking.method
  );
  const [typeGradingMode, setTypeGradingMode] =
    React.useState<TypeUiGradingMode>(() => {
      if (compatibility?.preferTypeSelfAssessment) return "self_assess";
      const base = restoredLive?.typeCheckMethod ?? session.config.checking.method;
      if (base === "keywords" && eligibleWordCount <= 2) return "exact";
      return base;
    });
  const [selfAssessRevealed, setSelfAssessRevealed] = React.useState(false);
  const [selfAssessSubmitted, setSelfAssessSubmitted] = React.useState(false);
  const [peekOriginal, setPeekOriginal] = React.useState(false);
  const [usedPeek, setUsedPeek] = React.useState(false);
  const [typeResult, setTypeResult] =
    React.useState<TypeMemoryEvaluationResult | null>(null);
  const [focusedExercise, setFocusedExercise] =
    React.useState<FocusedMistakeExercise | null>(null);
  const [focusedSubPhase, setFocusedSubPhase] = React.useState<
    "study" | "recall" | "result"
  >("study");
  const [focusedDraft, setFocusedDraft] = React.useState(
    () => restoredLive?.focusedDraft ?? ""
  );
  const [focusedResult, setFocusedResult] =
    React.useState<TypeMemoryEvaluationResult | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const compactInputRef = React.useRef<HTMLInputElement | null>(null);
  const focusedTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  // Sequence state (Order required: Drag/Tap; Any order: Independent typing OR Assisted bank)
  const sequenceParts = React.useMemo(
    () => compatibility?.effectiveSequenceItems ?? [],
    [compatibility]
  );
  const [orderRequired, setOrderRequired] = React.useState<boolean>(() =>
    restoredLive
      ? restoredLive.orderRequired
      : (compatibility?.effectiveOrderRequired ??
        currentItem?.orderRequired !== false)
  );
  const [sequenceInputStyle, setSequenceInputStyle] = React.useState<
    "drag" | "tap"
  >(() => restoredLive?.sequenceInputStyle ?? "drag");
  const [initialSequenceOrder, setInitialSequenceOrder] = React.useState<
    number[]
  >(() => {
    if (
      restoredLive &&
      restoredLive.initialSequenceOrder.length === sequenceParts.length
    ) {
      return restoredLive.initialSequenceOrder;
    }
    return buildShuffledSequenceOrder(
      sequenceParts.length,
      createSeededRandom(
        `${currentItem?.contentHash ?? "init"}:${session.currentIndex}`
      )
    );
  });
  const [sequenceOrder, setSequenceOrder] = React.useState<number[]>(() => {
    if (
      restoredLive &&
      restoredLive.sequenceOrder.length === sequenceParts.length
    ) {
      return restoredLive.sequenceOrder;
    }
    return initialSequenceOrder;
  });
  const [tapPlacedSlots, setTapPlacedSlots] = React.useState<
    Array<number | null>
  >(() => {
    if (
      restoredLive &&
      restoredLive.tapPlacedSlots.length === sequenceParts.length
    ) {
      return restoredLive.tapPlacedSlots;
    }
    return new Array<number | null>(sequenceParts.length).fill(null);
  });
  const [sequenceResult, setSequenceResult] =
    React.useState<SequenceEvaluationResult | null>(null);

  // Any-order (Unordered Enumeration) state: Independent vs Assisted Answer Bank
  const [enumRecallMode, setEnumRecallMode] = React.useState<
    "independent" | "assisted"
  >(() => restoredLive?.enumRecallMode ?? "independent");
  const [enumEntries, setEnumEntries] = React.useState<string[]>(
    () => restoredLive?.enumEntries ?? []
  );
  const [enumDraft, setEnumDraft] = React.useState("");
  const [enumRevealedHints, setEnumRevealedHints] = React.useState<string[]>(
    () => restoredLive?.enumRevealedHints ?? []
  );
  const [enumResult, setEnumResult] =
    React.useState<UnorderedEnumerationEvaluationResult | null>(null);
  const [enumBankSelected, setEnumBankSelected] = React.useState<string[]>(
    () => restoredLive?.enumBankSelected ?? []
  );
  const [enumBankResult, setEnumBankResult] =
    React.useState<AssistedEnumerationEvaluationResult | null>(null);

  const [latestFeedback, setLatestFeedback] = React.useState<{
    recommendation: string;
    nextReviewLabel: string;
    stateLabel: string;
    evaluationKind: MemorizeEvaluationKind;
    wasIndependent: boolean;
    accuracy: number;
  } | null>(null);

  // Build authentic client-side distractor pool for Assisted Sequence Bank (zero network calls)
  const assistedDistractorPool = React.useMemo(() => {
    const candidates: string[] = [];
    for (const item of session.items) {
      if (item.id === currentItem?.id) continue;
      if (item.sequenceItems) candidates.push(...item.sequenceItems);
      candidates.push(...item.keywords);
    }
    for (const rec of Object.values(progressMap)) {
      if (rec.itemId !== currentItem?.id && rec.title) {
        candidates.push(rec.title);
      }
    }
    if (catalog?.topics) {
      for (const t of catalog.topics) {
        if (t.name) candidates.push(t.name);
      }
    }
    if (catalog?.reviewers) {
      for (const r of catalog.reviewers) {
        if (r.title) candidates.push(r.title);
      }
    }
    return candidates;
  }, [session.items, currentItem?.id, progressMap, catalog]);

  const assistedEnumBank = React.useMemo(() => {
    if (sequenceParts.length < 2 || !currentItem) {
      return { options: [], canonicalCount: 0, distractorCount: 0 };
    }
    return buildAssistedEnumerationBank(
      sequenceParts,
      assistedDistractorPool,
      `${currentItem.contentHash}:${session.id}`
    );
  }, [sequenceParts, assistedDistractorPool, currentItem, session.id]);

  useSuppressFloatingDock(focusMode);
  useBackNavigationLayer(focusMode, () => {
    setFocusMode(false);
    return "close";
  });

  // Reset per-item interactive state cleanly on item/scope change while preserving
  // user drafts & responses during manual mode transitions on the same item & scope!
  const currentItemId = currentItem?.id ?? "";
  const currentItemHash = currentItem?.contentHash ?? "";
  const currentIndex = session.currentIndex;
  const stageResetKey = `${currentItemId}|${currentItemHash}|${currentIndex}|${effectiveContentScope}|${effectiveMode}|${isGuided ? normalizedGuidedStage : "free"}`;
  const [appliedStageKey, setAppliedStageKey] = React.useState(stageResetKey);

  if (stageResetKey !== appliedStageKey && currentItem && compatibility) {
    const prevKeyParts = appliedStageKey.split("|");
    const sameItemAndHash =
      prevKeyParts[0] === currentItemId &&
      prevKeyParts[1] === currentItemHash &&
      prevKeyParts[2] === String(currentIndex);
    const sameScope = prevKeyParts[3] === effectiveContentScope;
    const prevGuidedPart = prevKeyParts[5] ?? "free";
    const nextGuidedPart = isGuided ? normalizedGuidedStage : "free";
    const guidedStageChanged = isGuided && prevGuidedPart !== nextGuidedPart;

    setAppliedStageKey(stageResetKey);
    setUnavailableModeNotice(null);

    const rec = progressMap[currentItem.id];
    const nextTokens = tokenizeMemorizeText(compatibility.effectiveText);
    const nextEligibleCount = nextTokens.filter(
      (t) => t.eligible && t.kind === "word"
    ).length;
    const nextKeywords =
      session.config.checking.customKeywords?.length
        ? session.config.checking.customKeywords
        : effectiveContentScope === "answer_only"
          ? currentItem.keywords
          : extractKeywordsFromText(compatibility.effectiveText, 12);

    if (!sameItemAndHash || !sameScope) {
      // Switching to a new item OR changing Memorization Content scope -> fresh exercise state
      const startLevel: ProgressiveHideLevel = isGuided
        ? getGuidedStageHideLevel(normalizedGuidedStage)
        : resolveEffectiveHideLevel(session.config, rec);

      setHideLevel(startLevel);
      setShuffleNonce(0);
      setHiddenIndices(
        Array.from(
          selectProgressiveHiddenIndices({
            tokens: nextTokens,
            level: startLevel,
            seed: `${currentItem.contentHash}:${effectiveContentScope}`,
            smartShuffle,
            strategy: maskStrategy,
            shuffleNonce: 0,
            customKeywords: nextKeywords,
            struggledWords: rec?.struggledWords,
          })
        )
      );
      setPatternEpoch((e) => e + 1);
      setRevealedWordHints(new Set());
      setRevealAll(false);
      setUsedRevealAll(false);
      setHintsUsed(0);
      setExplanationOpen(false);

      const resolvedClue = resolveAdaptiveFirstLetterClueLevel(
        session.config.firstLetterClueLevel,
        adaptiveFirstLetter,
        rec
      );
      setClueLevel(resolvedClue.level);
      setClueManuallyOverridden(false);
      setFirstLetterHints(new Set());

      const nextDefaultGrading: TypeUiGradingMode =
        compatibility.preferTypeSelfAssessment
          ? "self_assess"
          : session.config.checking.method === "keywords" && nextEligibleCount <= 2
            ? "exact"
            : session.config.checking.method;

      setTypeCheckMethod(
        nextDefaultGrading === "keywords" ? "keywords" : "exact"
      );
      setTypeGradingMode(nextDefaultGrading);
      setSelfAssessRevealed(false);
      setSelfAssessSubmitted(false);
      setEditableKeywords(nextKeywords);
      setNewKeywordDraft("");

      if (isGuided && normalizedGuidedStage === "review_mistakes") {
        setTypePhase("focused_practice");
        setFocusedSubPhase("study");
        setFocusedDraft("");
        setFocusedResult(null);
      } else {
        setTypePhase(
          (isGuided && normalizedGuidedStage === "type_memory") ||
            compatibility.startTypeInRecall
            ? "recall"
            : "study"
        );
        setTypedInput("");
        setPeekOriginal(false);
        setUsedPeek(false);
        setTypeResult(null);
        setFocusedExercise(null);
        setFocusedDraft("");
        setFocusedResult(null);
      }

      const parts = compatibility.effectiveSequenceItems;
      const nextShuffled = buildShuffledSequenceOrder(
        parts.length,
        createSeededRandom(
          `${currentItem.contentHash}:${currentIndex}:${effectiveContentScope}`
        )
      );
      setOrderRequired(compatibility.effectiveOrderRequired);
      setSequenceInputStyle("drag");
      setInitialSequenceOrder(nextShuffled);
      setSequenceOrder(nextShuffled);
      setTapPlacedSlots(new Array<number | null>(parts.length).fill(null));
      setSequenceResult(null);

      setEnumRecallMode("independent");
      setEnumEntries([]);
      setEnumDraft("");
      setEnumRevealedHints([]);
      setEnumResult(null);
      setEnumBankSelected([]);
      setEnumBankResult(null);
      setLatestFeedback(null);
    } else if (guidedStageChanged) {
      // Guided stage transition on the SAME item: advance stage mechanics cleanly
      const startLevel = getGuidedStageHideLevel(normalizedGuidedStage);
      const prevHiddenForSmart = smartShuffle
        ? new Set(hiddenIndices)
        : undefined;
      const nextNonce = smartShuffle ? shuffleNonce + 1 : shuffleNonce;

      if (
        normalizedGuidedStage === "progressive_25" ||
        normalizedGuidedStage === "progressive_50" ||
        normalizedGuidedStage === "progressive_75"
      ) {
        setHideLevel(startLevel);
        setShuffleNonce(nextNonce);
        setHiddenIndices(
          Array.from(
            selectProgressiveHiddenIndices({
              tokens: nextTokens,
              level: startLevel,
              seed: `${currentItem.contentHash}:${effectiveContentScope}`,
              smartShuffle,
              strategy: maskStrategy,
              shuffleNonce: nextNonce,
              previousHidden: prevHiddenForSmart,
              customKeywords: editableKeywords,
              struggledWords: rec?.struggledWords,
            })
          )
        );
        setPatternEpoch((e) => e + 1);
        setRevealedWordHints(new Set());
        setRevealAll(false);
        setUsedRevealAll(false);
      }

      if (normalizedGuidedStage === "first_letter") {
        setRevealAll(false);
        setUsedRevealAll(false);
        setFirstLetterHints(new Set());
      }

      if (normalizedGuidedStage === "review_mistakes") {
        setTypePhase("focused_practice");
        setFocusedSubPhase("study");
        setFocusedDraft("");
        setFocusedResult(null);
      } else if (normalizedGuidedStage === "type_memory") {
        setTypePhase("recall");
        setSelfAssessRevealed(false);
        setSelfAssessSubmitted(false);
      }

      if (normalizedGuidedStage !== "complete") {
        setLatestFeedback(null);
      }
    }
    // Note: Free-mode tab switches on the SAME item & SAME scope intentionally
    // preserve typed drafts, sequence placements, hints, and progress!
  }

  const hiddenWordIndices = React.useMemo(
    () => new Set<number>(hiddenIndices),
    [hiddenIndices]
  );

  const canReshuffle = React.useMemo(
    () => canReshuffleProgressivePattern(tokens, hideLevel),
    [tokens, hideLevel]
  );

  const progressiveParagraphs = React.useMemo(
    () =>
      splitTokensIntoParagraphs<MemorizeToken>(tokens, (tok) =>
        tok.kind === "newline" ? tok.raw : null
      ),
    [tokens]
  );

  const hiddenOrderRank = React.useMemo(() => {
    const map = new Map<number, number>();
    let rank = 0;
    for (const tok of tokens) {
      if (tok.eligible && hiddenWordIndices.has(tok.wordIndex)) {
        map.set(tok.wordIndex, rank);
        rank += 1;
      }
    }
    return map;
  }, [tokens, hiddenWordIndices]);

  const firstLetterTokens = React.useMemo(
    () => buildFirstLetterTokens(tokens, clueLevel, editableKeywords),
    [tokens, clueLevel, editableKeywords]
  );

  const firstLetterParagraphs = React.useMemo(
    () =>
      splitTokensIntoParagraphs<FirstLetterDisplayToken>(
        firstLetterTokens,
        (entry) => (entry.token.kind === "newline" ? entry.token.raw : null)
      ),
    [firstLetterTokens]
  );

  const firstLetterRank = React.useMemo(() => {
    const map = new Map<number, number>();
    let rank = 0;
    for (const entry of firstLetterTokens) {
      if (entry.interactive) {
        map.set(entry.token.wordIndex, rank);
        rank += 1;
      }
    }
    return map;
  }, [firstLetterTokens]);

  const tapPlacedSet = React.useMemo(
    () => new Set(tapPlacedSlots.filter((v): v is number => v !== null)),
    [tapPlacedSlots]
  );

  // Build recoverable liveState snapshot and persist smoothly (debounced + flush on hide/unmount)
  const currentLiveState: MemorizeSessionLiveState | null = React.useMemo(() => {
    if (!currentItem) return null;
    return {
      itemId: currentItem.id,
      itemContentHash: currentItem.contentHash,
      activeMode: effectiveMode,
      preferredMode,
      contentScope,
      hideLevel,
      smartShuffle,
      maskStrategy,
      hiddenWordIndices: hiddenIndices,
      revealedWordHints: Array.from(revealedWordHints),
      revealAll,
      usedRevealAll,
      hintsUsed,
      shuffleNonce,
      clueLevel,
      adaptiveFirstLetter,
      firstLetterHints: Array.from(firstLetterHints),
      typePhase,
      typedDraft: typedInput,
      focusedDraft,
      typeCheckMethod,
      editableKeywords,
      orderRequired,
      sequenceInputStyle,
      sequenceOrder,
      initialSequenceOrder,
      tapPlacedSlots,
      enumRecallMode,
      enumEntries,
      enumBankSelected,
      enumRevealedHints,
    };
  }, [
    currentItem,
    effectiveMode,
    preferredMode,
    contentScope,
    hideLevel,
    smartShuffle,
    maskStrategy,
    hiddenIndices,
    revealedWordHints,
    revealAll,
    usedRevealAll,
    hintsUsed,
    shuffleNonce,
    clueLevel,
    adaptiveFirstLetter,
    firstLetterHints,
    typePhase,
    typedInput,
    focusedDraft,
    typeCheckMethod,
    editableKeywords,
    orderRequired,
    sequenceInputStyle,
    sequenceOrder,
    initialSequenceOrder,
    tapPlacedSlots,
    enumRecallMode,
    enumEntries,
    enumBankSelected,
    enumRevealedHints,
  ]);

  const sessionRef = React.useRef(session);
  const liveStateRef = React.useRef(currentLiveState);
  const onUpdateSessionRef = React.useRef(onUpdateSession);
  const finishedRef = React.useRef(finished);
  const lastPersistedJsonRef = React.useRef<string>(
    session.liveState ? JSON.stringify(session.liveState) : ""
  );

  React.useEffect(() => {
    sessionRef.current = session;
    liveStateRef.current = currentLiveState;
    onUpdateSessionRef.current = onUpdateSession;
    finishedRef.current = finished;
  }, [session, currentLiveState, onUpdateSession, finished]);

  React.useEffect(() => {
    if (finished || !currentLiveState) return;
    const serialized = JSON.stringify(currentLiveState);
    if (serialized === lastPersistedJsonRef.current) return;

    const timer = window.setTimeout(() => {
      if (finishedRef.current || !liveStateRef.current) return;
      const latestJson = JSON.stringify(liveStateRef.current);
      if (latestJson === lastPersistedJsonRef.current) return;
      lastPersistedJsonRef.current = latestJson;
      onUpdateSessionRef.current({
        ...sessionRef.current,
        liveState: liveStateRef.current,
        updatedAt: Date.now(),
      });
    }, 240);

    return () => window.clearTimeout(timer);
  }, [currentLiveState, finished]);

  // Flush exact session state immediately if user backgrounds app or switches tabs
  React.useEffect(() => {
    const flushLiveState = () => {
      if (finishedRef.current || !liveStateRef.current) return;
      const latestJson = JSON.stringify(liveStateRef.current);
      if (latestJson === lastPersistedJsonRef.current) return;
      lastPersistedJsonRef.current = latestJson;
      onUpdateSessionRef.current({
        ...sessionRef.current,
        liveState: liveStateRef.current,
        updatedAt: Date.now(),
      });
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flushLiveState();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      flushLiveState();
    };
  }, []);

  const advanceGuidedStage = React.useCallback(
    (stage: GuidedStage) => {
      const normalizedNext = normalizeGuidedStage(stage);
      if (normalizedNext !== normalizeGuidedStage(session.guidedStage)) {
        playSound("memorizeDifficultyStep");
      }
      onUpdateSession({
        ...session,
        guidedStage: normalizedNext,
        liveState: undefined,
        updatedAt: Date.now(),
      });
    },
    [onUpdateSession, session]
  );

  // Smart Auto-scroll: return cleanly to active card start on item advance or Guided stage transition
  const navTransitionKey = `${session.currentIndex}|${isGuided ? normalizedGuidedStage : "free"}`;
  const prevNavTransitionKeyRef = React.useRef(navTransitionKey);
  React.useEffect(() => {
    if (navTransitionKey === prevNavTransitionKeyRef.current) return;
    prevNavTransitionKeyRef.current = navTransitionKey;
    if (finished) return;
    smartScroll.scrollToReadingStart(studioCardRef.current, undefined, {
      topPadding: 14,
      bottomPadding: 18,
    });
  }, [navTransitionKey, finished, smartScroll]);

  // Smart Auto-scroll: Progressive 100% recall gate or full answer reveal (NEVER on individual hints!)
  const prevProgressiveRevealTriggerRef = React.useRef({
    hideLevel,
    revealAll,
    mode: effectiveMode,
  });
  React.useEffect(() => {
    const prev = prevProgressiveRevealTriggerRef.current;
    prevProgressiveRevealTriggerRef.current = {
      hideLevel,
      revealAll,
      mode: effectiveMode,
    };

    if (effectiveMode === "progressive") {
      const reached100 = hideLevel === 100 && prev.hideLevel !== 100;
      const revealedComplete = revealAll && !prev.revealAll;
      if (reached100 || revealedComplete) {
        smartScroll.bringIntoView(progressiveFooterRef.current, {
          topPadding: 14,
          bottomPadding: 22,
          tallPreference: "end",
        });
      }
    } else if (effectiveMode === "first_letter") {
      const revealedComplete = revealAll && !prev.revealAll;
      if (revealedComplete) {
        smartScroll.bringIntoView(firstLetterActionsRef.current, {
          topPadding: 14,
          bottomPadding: 22,
          tallPreference: "end",
        });
      }
    }
  }, [effectiveMode, hideLevel, revealAll, smartScroll]);

  // Smart Auto-scroll: Type from Memory results & Focused Mistake Practice
  const prevTypeResultRef = React.useRef(typeResult);
  const prevFocusedResultRef = React.useRef(focusedResult);
  const prevTypePhaseRef = React.useRef(typePhase);
  React.useEffect(() => {
    const gotTypeResult = Boolean(typeResult) && typeResult !== prevTypeResultRef.current;
    const gotFocusedResult =
      Boolean(focusedResult) && focusedResult !== prevFocusedResultRef.current;
    const enteredFocused =
      typePhase === "focused_practice" && prevTypePhaseRef.current !== "focused_practice";

    prevTypeResultRef.current = typeResult;
    prevFocusedResultRef.current = focusedResult;
    prevTypePhaseRef.current = typePhase;

    if (gotTypeResult) {
      smartScroll.bringIntoView(typeResultRef.current, {
        topPadding: 14,
        bottomPadding: 22,
        tallPreference: "start",
      });
    } else if (gotFocusedResult || enteredFocused) {
      smartScroll.bringIntoView(focusedPracticeRef.current, {
        topPadding: 14,
        bottomPadding: 22,
        tallPreference: "start",
      });
    }
  }, [typeResult, focusedResult, typePhase, smartScroll]);

  // Smart Auto-scroll: Sequence completion results (NEVER during drag-and-drop!)
  const prevSeqEvalRef = React.useRef({
    sequenceResult,
    enumResult,
    enumBankResult,
  });
  React.useEffect(() => {
    const prev = prevSeqEvalRef.current;
    prevSeqEvalRef.current = { sequenceResult, enumResult, enumBankResult };
    const justCompletedSequence =
      (sequenceResult && sequenceResult !== prev.sequenceResult) ||
      (enumResult && enumResult !== prev.enumResult) ||
      (enumBankResult && enumBankResult !== prev.enumBankResult);

    if (justCompletedSequence) {
      smartScroll.bringIntoView(sequenceResultRef.current, {
        topPadding: 14,
        bottomPadding: 22,
        tallPreference: "start",
      });
    }
  }, [sequenceResult, enumResult, enumBankResult, smartScroll]);

  // Smart Auto-scroll: Session Completion card
  const prevFinishedRef = React.useRef(finished);
  React.useEffect(() => {
    const justFinished = finished && !prevFinishedRef.current;
    prevFinishedRef.current = finished;
    if (justFinished) {
      smartScroll.scrollToReadingStart(finishedCardRef.current);
    }
  }, [finished, smartScroll]);

  if (!currentItem) {
    return null;
  }

  // Helper to extract struggled normalized word keys from hinted word indices
  const collectHintedWordKeys = (hintIndexSet: ReadonlySet<number>): string[] => {
    const keys: string[] = [];
    for (const tok of tokens) {
      if (tok.eligible && hintIndexSet.has(tok.wordIndex) && tok.normalized) {
        keys.push(tok.normalized);
      }
    }
    return keys;
  };

  const collectRecalledWordKeys = (
    targetIndexSet: ReadonlySet<number>,
    hintIndexSet: ReadonlySet<number>
  ): string[] => {
    const keys: string[] = [];
    for (const tok of tokens) {
      if (
        tok.eligible &&
        targetIndexSet.has(tok.wordIndex) &&
        !hintIndexSet.has(tok.wordIndex) &&
        tok.normalized
      ) {
        keys.push(tok.normalized);
      }
    }
    return keys;
  };

  const regeneratePatternForAction = (opts: {
    nextLevel: ProgressiveHideLevel;
    nextSmartShuffle?: boolean;
    nextStrategy?: MemorizeMaskStrategy;
    nextNonce: number;
    avoidCurrent?: boolean;
  }) => {
    const useSmart = opts.nextSmartShuffle ?? smartShuffle;
    const useStrategy = opts.nextStrategy ?? maskStrategy;
    const nextSet = selectProgressiveHiddenIndices({
      tokens,
      level: opts.nextLevel,
      seed: `${currentItem.contentHash}:${effectiveContentScope}`,
      smartShuffle: useSmart,
      strategy: useStrategy,
      shuffleNonce: opts.nextNonce,
      previousHidden: opts.avoidCurrent ? hiddenWordIndices : undefined,
      customKeywords: editableKeywords,
      struggledWords: itemProgress?.struggledWords,
    });
    setHiddenIndices(Array.from(nextSet));
    setPatternEpoch((e) => e + 1);
  };

  const handleSelectContentScope = (nextScope: MemorizeContentScope) => {
    if (nextScope === contentScope) return;
    if (
      nextScope !== "answer_only" &&
      !(currentItem.explanation && currentItem.explanation.trim().length > 0)
    ) {
      return;
    }
    playSound("navTap");
    setContentScope(nextScope);
    setUnavailableModeNotice(null);
    setExplanationOpen(false);
    setMemorizePreferences(userId, { contentScope: nextScope });
  };

  const handleSelectModeTab = (mode: MemorizeConcreteMode) => {
    const entry = compatibility?.modes[mode];
    if (entry && !entry.compatible) {
      playSound("navTap");
      setUnavailableModeNotice({
        mode,
        reason:
          entry.reason ??
          `${MODE_LABELS[mode]} mode isn't suited for this item.`,
        recommendedMode: compatibility?.recommendedMode ?? "type_memory",
      });
      return;
    }
    setUnavailableModeNotice(null);
    if (preferredMode !== mode || effectiveMode !== mode) {
      playSound("navTap");
      setPreferredMode(mode);
    }
  };

  const recordOutcomeAndAdvance = (
    outcome: MemorizeRecallOutcome,
    advanceImmediately: boolean,
    nextGuidedStageOverride?: GuidedStage
  ) => {
    const res = recordMemorizeItemOutcome(userId, currentItem, outcome);
    const evalKind: MemorizeEvaluationKind =
      outcome.evaluationKind ??
      (outcome.mode === "type_memory" || outcome.mode === "sequence"
        ? "evaluated"
        : "self_reported");

    let nextItems = session.items;
    const nextRequeueCounts = { ...session.requeueCounts };
    const existingRequeues = nextRequeueCounts[currentItem.id] ?? 0;
    if (res.shouldRepeatInSession && existingRequeues < 2) {
      nextRequeueCounts[currentItem.id] = existingRequeues + 1;
      const insertPos = Math.min(
        session.items.length,
        session.currentIndex + 3
      );
      nextItems = [
        ...session.items.slice(0, insertPos),
        currentItem,
        ...session.items.slice(insertPos),
      ];
    }

    const willCompleteSession =
      advanceImmediately && session.currentIndex + 1 >= nextItems.length;

    if (willCompleteSession) {
      playSound("sessionComplete", {
        dedupeKey: `memorize-complete:${session.id}`,
        dedupeWindowMs: 4000,
      });
    } else if (outcome.wasIndependent && outcome.accuracy >= 85) {
      playSound("correct");
    } else if (outcome.accuracy < 60) {
      playSound("incorrect");
    } else {
      playSound("partialCorrect");
    }

    // Keep focused-practice drills strictly separate from full recall session results
    if (!outcome.isFocusedPractice) {
      setSessionResults((prev) => {
        const withoutPrev = prev.filter((r) => r.itemId !== currentItem.id);
        return [
          ...withoutPrev,
          {
            itemId: currentItem.id,
            title: currentItem.title,
            accuracy: outcome.accuracy,
            hintsUsed: outcome.hintsUsed,
            wasIndependent:
              outcome.wasIndependent && !outcome.wasPassiveReveal,
            evaluationKind: evalKind,
            record: res.record,
            recommendation: res.nextRecommendedAction,
          },
        ];
      });

      setLatestFeedback({
        recommendation: res.nextRecommendedAction,
        nextReviewLabel: formatNextReviewLabel(res.record.nextReviewAt),
        stateLabel: MEMORIZE_STATE_LABELS[res.record.state],
        evaluationKind: evalKind,
        wasIndependent: outcome.wasIndependent && !outcome.wasPassiveReveal,
        accuracy: outcome.accuracy,
      });
    }

    const nextCompleted =
      outcome.isFocusedPractice ||
      session.completedItemIds.includes(currentItem.id)
        ? session.completedItemIds
        : [...session.completedItemIds, currentItem.id];

    if (advanceImmediately) {
      const nextIdx = session.currentIndex + 1;
      if (nextIdx >= nextItems.length) {
        onUpdateSession(null);
        setFinished(true);
      } else {
        onUpdateSession({
          ...session,
          items: nextItems,
          currentIndex: nextIdx,
          completedItemIds: nextCompleted,
          requeueCounts: nextRequeueCounts,
          guidedStage: "study",
          liveState: undefined,
          updatedAt: Date.now(),
        });
      }
    } else if (!outcome.isFocusedPractice) {
      onUpdateSession({
        ...session,
        items: nextItems,
        completedItemIds: nextCompleted,
        requeueCounts: nextRequeueCounts,
        guidedStage:
          nextGuidedStageOverride ??
          (isGuided ? normalizedGuidedStage : session.guidedStage),
        updatedAt: Date.now(),
      });
    }
  };

  const goToNextItem = () => {
    const nextIdx = session.currentIndex + 1;
    if (nextIdx >= session.items.length) {
      playSound("sessionComplete", {
        dedupeKey: `memorize-complete:${session.id}`,
        dedupeWindowMs: 4000,
      });
      onUpdateSession(null);
      setFinished(true);
      return;
    }
    playSound("navTap");
    onUpdateSession({
      ...session,
      currentIndex: nextIdx,
      guidedStage: "study",
      liveState: undefined,
      updatedAt: Date.now(),
    });
  };

  const goToPreviousItem = () => {
    if (session.currentIndex <= 0) return;
    playSound("navTap");
    onUpdateSession({
      ...session,
      currentIndex: session.currentIndex - 1,
      guidedStage: "study",
      liveState: undefined,
      updatedAt: Date.now(),
    });
  };

  // ==========================================================================
  // PROGRESSIVE HIDING HANDLERS (SMART SHUFFLE + MANUAL RESHUFFLE)
  // ==========================================================================
  const handleSelectHideLevel = (lvl: ProgressiveHideLevel) => {
    if (lvl === hideLevel) return;
    if (lvl > hideLevel) {
      playSound("memorizeDifficultyStep");
    } else {
      playSound("memorizeConceal");
    }
    const nextNonce = smartShuffle ? shuffleNonce + 1 : shuffleNonce;
    setHideLevel(lvl);
    setShuffleNonce(nextNonce);
    setRevealedWordHints(new Set());
    setRevealAll(false);
    regeneratePatternForAction({
      nextLevel: lvl,
      nextNonce,
      avoidCurrent: smartShuffle,
    });
  };

  const handleToggleSmartShuffle = (checked: boolean) => {
    playSound("navTap");
    setSmartShuffle(checked);
    setMemorizePreferences(userId, { smartShuffle: checked });
    // Keep the currently visible pattern stable until the next difficulty change or manual reshuffle
  };

  const handleManualReshuffle = () => {
    if (!canReshuffle) return;
    playSound("memorizeShuffle");
    const nextNonce = shuffleNonce + 1;
    setShuffleNonce(nextNonce);
    setRevealedWordHints(new Set());
    setRevealAll(false);
    regeneratePatternForAction({
      nextLevel: hideLevel,
      nextNonce,
      avoidCurrent: true,
    });
  };

  const handleSelectMaskStrategy = (nextStrategy: MemorizeMaskStrategy) => {
    playSound("navTap");
    setMaskStrategy(nextStrategy);
    setMemorizePreferences(userId, { maskStrategy: nextStrategy });
    setRevealedWordHints(new Set());
    setRevealAll(false);
    regeneratePatternForAction({
      nextLevel: hideLevel,
      nextStrategy,
      nextNonce: shuffleNonce,
      avoidCurrent: false,
    });
  };

  const handleToggleAdaptiveFirstLetter = (checked: boolean) => {
    playSound("navTap");
    setAdaptiveFirstLetter(checked);
    setMemorizePreferences(userId, { adaptiveFirstLetter: checked });
    if (!clueManuallyOverridden) {
      const resolved = resolveAdaptiveFirstLetterClueLevel(
        session.config.firstLetterClueLevel,
        checked,
        itemProgress
      );
      setClueLevel(resolved.level);
      setFirstLetterHints(new Set());
    }
  };

  const handleToggleGuidedAutoAdjust = (checked: boolean) => {
    playSound("navTap");
    setGuidedAutoAdjust(checked);
    setMemorizePreferences(userId, { guidedAutoAdjust: checked });
  };

  const handleToggleProgressiveHint = (wordIndex: number) => {
    if (revealAll) return;
    const isCurrentlyRevealed = revealedWordHints.has(wordIndex);
    playSound(isCurrentlyRevealed ? "memorizeConceal" : "memorizeWordReveal");
    setRevealedWordHints((prev) => {
      const next = new Set(prev);
      if (next.has(wordIndex)) {
        next.delete(wordIndex);
      } else {
        next.add(wordIndex);
        setHintsUsed((h) => h + 1);
      }
      return next;
    });
  };

  const handleToggleRevealAll = () => {
    const next = !revealAll;
    playSound(next ? "memorizeLetterComplete" : "memorizeConceal");
    setRevealAll(next);
    if (next) setUsedRevealAll(true);
  };

  const handleResetProgressive = () => {
    playSound("memorizeConceal");
    const resetLevel: ProgressiveHideLevel = isGuided
      ? getGuidedStageHideLevel(normalizedGuidedStage)
      : resolveEffectiveHideLevel(session.config, itemProgress);
    setHideLevel(resetLevel);
    setShuffleNonce(0);
    setRevealedWordHints(new Set());
    setRevealAll(false);
    setUsedRevealAll(false);
    setHintsUsed(0);
    regeneratePatternForAction({
      nextLevel: resetLevel,
      nextNonce: 0,
      avoidCurrent: false,
    });
  };

  const handleNextProgressiveLevel = () => {
    const next = getNextProgressiveLevel(hideLevel);
    if (next !== null) {
      handleSelectHideLevel(next);
    }
  };

  // Guided adaptive performance signal for Progressive 50%/75%
  const guidedStruggledInProgressive =
    isGuided &&
    (normalizedGuidedStage === "progressive_75" ||
      normalizedGuidedStage === "progressive_50") &&
    (usedRevealAll ||
      (hiddenIndices.length > 0 &&
        hintsUsed >= Math.max(3, Math.ceil(hiddenIndices.length * 0.45))));

  // First letter handlers
  const handleToggleFirstLetterHint = (wordIndex: number) => {
    if (revealAll) return;
    const isCurrentlyRevealed = firstLetterHints.has(wordIndex);
    playSound(
      isCurrentlyRevealed ? "memorizeConceal" : "memorizeLetterComplete"
    );
    setFirstLetterHints((prev) => {
      const next = new Set(prev);
      if (next.has(wordIndex)) {
        next.delete(wordIndex);
      } else {
        next.add(wordIndex);
        setHintsUsed((h) => h + 1);
      }
      return next;
    });
  };

  // Type from memory + Focused Mistake Practice + Transparent Self-Assessment handlers
  const focusTypeInput = () => {
    window.requestAnimationFrame(() => {
      if (compatibility?.isCompactAnswer && typeGradingMode !== "self_assess") {
        compactInputRef.current?.focus();
      } else {
        textareaRef.current?.focus();
      }
    });
  };

  const handleStartTyping = () => {
    playSound("navTap");
    setTypePhase("recall");
    setTypeResult(null);
    setSelfAssessRevealed(false);
    setSelfAssessSubmitted(false);
    setPeekOriginal(false);
    focusTypeInput();
  };

  const handleCheckTypedAnswer = () => {
    if (!typedInput.trim()) return;

    if (typeGradingMode === "self_assess") {
      playSound("navTap");
      setSelfAssessRevealed(true);
      setSelfAssessSubmitted(false);
      return;
    }

    const activeMethod: TypeCheckMethod =
      typeGradingMode === "keywords" ? "keywords" : "exact";
    const evaluation = evaluateTypeFromMemoryWithVariants(
      effectiveText,
      typedInput,
      {
        ...session.config.checking,
        method: activeMethod,
        customKeywords:
          activeMethod === "keywords" ? editableKeywords : undefined,
      },
      effectiveContentScope === "answer_only"
        ? currentItem.acceptedAnswers
        : undefined
    );
    const { struggled, recalled } =
      extractStruggledAndRecalledWordKeys(evaluation);
    const builtFocus = buildFocusedMistakePractice(effectiveText, evaluation);

    setTypeResult(evaluation);
    setFocusedExercise(builtFocus);
    setFocusedResult(null);
    setFocusedDraft("");
    setTypePhase("result");

    const effectiveHints = hintsUsed + (usedPeek ? 1 : 0);
    recordOutcomeAndAdvance(
      {
        mode: "type_memory",
        accuracy: evaluation.accuracy,
        hintsUsed: effectiveHints,
        wasIndependent: !usedPeek && effectiveHints === 0 && evaluation.passed,
        wasPassiveReveal: false,
        evaluationKind: "evaluated",
        struggledWordKeys: struggled,
        recalledWordKeys: recalled,
      },
      false
    );
  };

  const handleRecordSelfAssessment = (
    rating: "missed" | "partial" | "recalled"
  ) => {
    const effectiveHints = hintsUsed + (usedPeek ? 1 : 0);
    const accuracy =
      rating === "missed"
        ? 50
        : rating === "partial"
          ? 78
          : effectiveHints === 0
            ? 96
            : 85;
    const wasIndependent = rating === "recalled" && effectiveHints === 0;
    setSelfAssessSubmitted(true);
    recordOutcomeAndAdvance(
      {
        mode: "type_memory",
        accuracy,
        hintsUsed: rating === "missed" ? Math.max(1, effectiveHints) : effectiveHints,
        wasIndependent,
        wasPassiveReveal: false,
        evaluationKind: "self_reported",
      },
      false
    );
  };

  const handleRetryEverything = () => {
    playSound("navTap");
    setTypedInput("");
    setTypeResult(null);
    setSelfAssessRevealed(false);
    setSelfAssessSubmitted(false);
    setFocusedResult(null);
    setPeekOriginal(false);
    setUsedPeek(false);
    setTypePhase("recall");
    if (isGuided && normalizedGuidedStage === "review_mistakes") {
      onUpdateSession({
        ...session,
        guidedStage: "type_memory",
        updatedAt: Date.now(),
      });
    }
    focusTypeInput();
  };

  const handleStartFocusedPractice = () => {
    if (!focusedExercise) return;
    playSound("memorizeDifficultyStep");
    setTypePhase("focused_practice");
    setFocusedSubPhase("study");
    setFocusedDraft("");
    setFocusedResult(null);
    if (isGuided && normalizedGuidedStage !== "review_mistakes") {
      onUpdateSession({
        ...session,
        guidedStage: "review_mistakes",
        updatedAt: Date.now(),
      });
    }
  };

  const handleCheckFocusedPractice = () => {
    if (!focusedExercise || !focusedDraft.trim()) return;
    const evalFocused = evaluateTypeFromMemory(
      focusedExercise.combinedText,
      focusedDraft,
      {
        ...session.config.checking,
        method: "exact",
      }
    );
    const { struggled, recalled } =
      extractStruggledAndRecalledWordKeys(evalFocused);
    setFocusedResult(evalFocused);
    setFocusedSubPhase("result");

    // Recorded strictly with `isFocusedPractice: true` — NEVER inflates full recall or mastery!
    recordOutcomeAndAdvance(
      {
        mode: "type_memory",
        accuracy: evalFocused.accuracy,
        hintsUsed: 0,
        wasIndependent: false,
        wasPassiveReveal: false,
        evaluationKind: "evaluated",
        isFocusedPractice: true,
        struggledWordKeys: struggled,
        recalledWordKeys: recalled,
      },
      false
    );
  };

  const handleAddEditableKeyword = () => {
    const cleaned = newKeywordDraft.trim();
    if (!cleaned) return;
    if (
      !editableKeywords.some((k) => k.toLowerCase() === cleaned.toLowerCase())
    ) {
      setEditableKeywords((prev) => [...prev, cleaned]);
    }
    setNewKeywordDraft("");
  };

  // Sequence handlers (Order required)
  const handleTapBankChip = (origIdx: number) => {
    if (sequenceResult) return;
    const openIdx = tapPlacedSlots.findIndex((s) => s === null);
    if (openIdx === -1) return;
    playSound("sequenceDrop");
    setTapPlacedSlots((prev) => {
      const next = [...prev];
      next[openIdx] = origIdx;
      return next;
    });
  };

  const handleRemoveTapSlot = (slotIdx: number) => {
    if (sequenceResult) return;
    playSound("memorizeConceal");
    setTapPlacedSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = null;
      return next;
    });
  };

  const handleResetSequence = (reshuffle = false) => {
    playSound(reshuffle ? "memorizeShuffle" : "memorizeConceal");
    setSequenceResult(null);
    setLatestFeedback(null);
    if (reshuffle) {
      const fresh = buildShuffledSequenceOrder(sequenceParts.length);
      setInitialSequenceOrder(fresh);
      setSequenceOrder(fresh);
      setTapPlacedSlots(
        new Array<number | null>(sequenceParts.length).fill(null)
      );
    } else if (sequenceInputStyle === "tap") {
      setTapPlacedSlots(
        new Array<number | null>(sequenceParts.length).fill(null)
      );
    } else {
      setSequenceOrder([...initialSequenceOrder]);
    }
  };

  const handleCheckOrderedSequence = () => {
    const submittedIndices =
      sequenceInputStyle === "tap"
        ? tapPlacedSlots.map((s) => s ?? -1)
        : sequenceOrder;
    if (
      sequenceInputStyle === "tap" &&
      tapPlacedSlots.some((s) => s === null)
    ) {
      return;
    }

    const evaluation = evaluateSequenceOrder(
      sequenceParts,
      submittedIndices,
      true
    );
    setSequenceResult(evaluation);
    recordOutcomeAndAdvance(
      {
        mode: "sequence",
        accuracy: evaluation.accuracy,
        hintsUsed: 0,
        wasIndependent: evaluation.passed,
        wasPassiveReveal: false,
        evaluationKind: "evaluated",
      },
      false
    );
  };

  // Sequence handlers (Any order: Independent typing OR Assisted bank with distractors)
  const handleAddEnumEntry = () => {
    const cleaned = enumDraft.trim();
    if (!cleaned || enumResult) return;
    playSound("navTap");
    setEnumEntries((prev) => [...prev, cleaned]);
    setEnumDraft("");
  };

  const handleRevealOneEnumHint = () => {
    if (enumResult) return;
    const nextHint = sequenceParts.find(
      (part) =>
        !enumRevealedHints.includes(part) &&
        !enumEntries.some(
          (entry) => entry.trim().toLowerCase() === part.trim().toLowerCase()
        )
    );
    if (!nextHint) return;
    playSound("memorizeWordReveal");
    setEnumRevealedHints((prev) => [...prev, nextHint]);
    setHintsUsed((h) => h + 1);
  };

  const handleResetEnum = () => {
    playSound("memorizeConceal");
    setEnumEntries([]);
    setEnumDraft("");
    setEnumRevealedHints([]);
    setEnumResult(null);
    setEnumBankSelected([]);
    setEnumBankResult(null);
    setLatestFeedback(null);
  };

  const handleCheckEnumRecall = () => {
    if (enumEntries.length === 0) return;
    const evaluation = evaluateUnorderedEnumerationRecall(
      sequenceParts,
      enumEntries,
      { allowMinorSpelling: session.config.checking.allowMinorSpelling }
    );
    setEnumResult(evaluation);
    const totalHints = hintsUsed;
    recordOutcomeAndAdvance(
      {
        mode: "sequence",
        accuracy: evaluation.accuracy,
        hintsUsed: totalHints,
        wasIndependent: evaluation.passed && totalHints === 0,
        wasPassiveReveal: false,
        evaluationKind: "evaluated",
      },
      false
    );
  };

  const handleToggleAssistedBankOption = (text: string) => {
    if (enumBankResult) return;
    playSound("navTap");
    setEnumBankSelected((prev) =>
      prev.includes(text) ? prev.filter((item) => item !== text) : [...prev, text]
    );
  };

  const handleCheckAssistedBank = () => {
    if (enumBankSelected.length === 0) return;
    const evaluation = evaluateAssistedEnumerationBank(
      sequenceParts,
      enumBankSelected
    );
    setEnumBankResult(evaluation);
    // Assisted Answer Bank is strictly distinguished from independent recall
    recordOutcomeAndAdvance(
      {
        mode: "sequence",
        accuracy: evaluation.accuracy,
        hintsUsed: Math.max(1, hintsUsed),
        wasIndependent: false,
        wasPassiveReveal: false,
        evaluationKind: "evaluated",
      },
      false
    );
  };

  // ==========================================================================
  // SESSION COMPLETION SUMMARY VIEW
  // ==========================================================================
  if (finished) {
    const practicedCount = sessionResults.length;
    const independentCount = sessionResults.filter(
      (r) => r.wasIndependent
    ).length;
    const totalHints = sessionResults.reduce((sum, r) => sum + r.hintsUsed, 0);
    const avgAccuracy =
      practicedCount > 0
        ? Math.round(
            sessionResults.reduce((sum, r) => sum + r.accuracy, 0) /
              practicedCount
          )
        : 0;
    const difficultItems = session.items.filter((item) =>
      sessionResults.some(
        (r) =>
          r.itemId === item.id &&
          (r.accuracy < 80 || r.record.state === "difficult")
      )
    );
    const uniqueDifficult = Array.from(
      new Map(difficultItems.map((i) => [i.id, i])).values()
    );

    return (
      <div ref={finishedCardRef} className="mx-auto max-w-2xl space-y-5">
        <Card>
          <CardContent className="space-y-6 p-6 sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="mt-3 text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
                Memorization session complete
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {session.sourceLabel}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 tabular-nums">
              <div className="rounded-[16px] border border-border bg-surface-subtle/50 p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Items</p>
                <p className="mt-1 text-lg font-semibold text-foreground">
                  {practicedCount}
                </p>
              </div>
              <div className="rounded-[16px] border border-border bg-surface-subtle/50 p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Avg recall</p>
                <p className="mt-1 text-lg font-semibold text-brand-text">
                  {avgAccuracy}%
                </p>
              </div>
              <div className="rounded-[16px] border border-border bg-surface-subtle/50 p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Independent</p>
                <p className="mt-1 text-lg font-semibold text-success-text">
                  {independentCount}
                </p>
              </div>
              <div className="rounded-[16px] border border-border bg-surface-subtle/50 p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Hints used</p>
                <p className="mt-1 text-lg font-semibold text-foreground">
                  {totalHints}
                </p>
              </div>
            </div>

            {sessionResults.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                  Updated review schedule
                </p>
                <ul className="space-y-2">
                  {sessionResults.map((res) => (
                    <li
                      key={res.itemId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border bg-card px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-foreground">
                          {res.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {res.accuracy}% recall ·{" "}
                          {res.evaluationKind === "evaluated"
                            ? "Evaluated"
                            : "Self-reported"}{" "}
                          · {res.wasIndependent ? "Independent" : "Assisted"} ·
                          Next: {formatNextReviewLabel(res.record.nextReviewAt)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          res.record.state === "mastered"
                            ? "success"
                            : res.record.state === "difficult"
                              ? "highlight"
                              : "brand"
                        }
                      >
                        {MEMORIZE_STATE_LABELS[res.record.state]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-end">
              {uniqueDifficult.length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onPracticeAgain(uniqueDifficult)}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Practice difficult ({uniqueDifficult.length})
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={onOpenNewSession}>
                New session
              </Button>
              <Button type="button" onClick={onExit}>
                Back to Memorize
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ==========================================================================
  // ACTIVE MEMORIZATION STUDIO
  // ==========================================================================
  const eyebrow =
    [currentItem.subjectName, currentItem.topicName, currentItem.reviewerTitle]
      .filter(Boolean)
      .slice(0, 2)
      .join(" · ") ||
    (currentItem.sourceKind === "manual" ? "MANUAL MATERIAL" : "SELECTED NOTE");

  const showSessionProgress = session.items.length > 1;
  const completedRatio = Math.round(
    (session.completedItemIds.length / Math.max(1, session.items.length)) * 100
  );
  const currentGuidedBucket = getGuidedBucket(normalizedGuidedStage);
  const currentGuidedBucketIdx = GUIDED_VISUAL_STEPS.findIndex(
    (s) => s.bucket === currentGuidedBucket
  );
  const hasItemSequence = Boolean(compatibility?.modes.sequence.compatible);
  const hasItemExplanation = Boolean(currentItem.explanation?.trim());
  const isCurrentItemRevealedOrEvaluated = Boolean(
    (isGuided && normalizedGuidedStage === "complete") ||
      (effectiveMode === "progressive" && revealAll) ||
      (effectiveMode === "first_letter" && revealAll) ||
      (effectiveMode === "type_memory" &&
        (typePhase === "result" ||
          (typePhase === "recall" &&
            typeGradingMode === "self_assess" &&
            selfAssessRevealed))) ||
      (effectiveMode === "sequence" &&
        Boolean(sequenceResult || enumResult || enumBankResult))
  );
  const showPostRevealExplanation =
    hasItemExplanation &&
    effectiveContentScope === "answer_only" &&
    isCurrentItemRevealedOrEvaluated;

  const nextGuidedFromStudy: GuidedStage = compatibility?.modes.sequence.compatible
    ? "type_memory"
    : compatibility?.modes.progressive.compatible
      ? "progressive_25"
      : compatibility?.modes.first_letter.compatible
        ? "first_letter"
        : "type_memory";

  const nextGuidedFromStudyLabel =
    compatibility?.modes.sequence.compatible
      ? "Practice Sequence"
      : compatibility?.modes.progressive.compatible
        ? "Start 25% hiding"
        : compatibility?.modes.first_letter.compatible
          ? "Start First letter"
          : "Start Type recall";

  const strategyBadgeLabel =
    maskStrategy === "adaptive"
      ? "Adaptive"
      : maskStrategy === "keywords"
        ? "Keywords"
        : "Random";

  return (
    <div
      className={cn(
        focusMode
          ? "folio-page-gutter-x fixed inset-0 z-40 overflow-y-auto bg-background pt-[calc(1rem+var(--folion-safe-top))] pb-[calc(1.25rem+var(--folion-safe-bottom))] sm:py-6"
          : "mx-auto w-full max-w-3xl"
      )}
    >
      <div
        className={cn("flex flex-col gap-3.5", focusMode && "mx-auto max-w-3xl")}
      >
        {/* Studio Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onExit}
              className="h-9 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Memorize</span>
            </Button>
            <div className="flex items-center gap-1.5 min-w-0">
              <MemorizeIcon
                className="h-4 w-4 shrink-0 text-brand-text"
                aria-hidden="true"
              />
              <span className="truncate text-sm font-semibold text-foreground">
                {isGuided ? "Guided flow" : "Memorize"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className="rounded-full border border-border bg-surface-subtle/60 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
              {session.currentIndex + 1} / {session.items.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              onClick={() => setOptionsOpen(true)}
              aria-label="Memorize options"
              title="Masking strategy & adaptive options"
              className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
            <SoundMuteToggle className="h-9 w-9" />
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              onClick={() => setFocusMode((prev) => !prev)}
              aria-label={focusMode ? "Exit focus mode" : "Enter focus mode"}
              title={focusMode ? "Exit Focus Mode" : "Focus Mode"}
              className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
            >
              {focusMode ? (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {/* Multi-Item Session Completion Bar */}
        {showSessionProgress ? (
          <div className="space-y-1 px-0.5">
            <div
              role="progressbar"
              aria-label="Session completion"
              aria-valuemin={0}
              aria-valuemax={session.items.length}
              aria-valuenow={session.completedItemIds.length}
              className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle ring-1 ring-inset ring-border/70"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-300 ease-out motion-reduce:transition-none"
                style={{
                  width: `${Math.max(
                    completedRatio,
                    session.completedItemIds.length > 0 ? 6 : 0
                  )}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {/* Guided Learning Flow Stepper OR Free Mode Tabs */}
        {isGuided ? (
          <div className="space-y-2">
            <nav
              aria-label="Guided memorization stages"
              className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 sm:gap-2"
            >
              {GUIDED_VISUAL_STEPS.map((step, idx) => {
                const isCurrent = step.bucket === currentGuidedBucket;
                const isPast = idx < currentGuidedBucketIdx;
                const stepIncompatible =
                  ((step.bucket === "p25" || step.bucket === "p50_75") &&
                    !(compatibility?.modes.progressive.compatible ?? true)) ||
                  (step.bucket === "first_letter" &&
                    !(compatibility?.modes.first_letter.compatible ?? true));
                const stepDisabled =
                  stepIncompatible ||
                  (step.bucket === "review" &&
                    !latestFeedback &&
                    !focusedExercise);
                const dynamicLabel =
                  step.bucket === "p50_75" &&
                  normalizedGuidedStage === "progressive_75"
                    ? "75%"
                    : step.bucket === "p50_75" &&
                        normalizedGuidedStage === "progressive_50"
                      ? "50%"
                      : step.bucket === "recall" && hasItemSequence
                        ? "Sequence"
                        : step.bucket === "review" &&
                            normalizedGuidedStage === "review_mistakes"
                          ? "Mistakes"
                          : step.label;
                return (
                  <button
                    key={step.bucket}
                    type="button"
                    disabled={stepDisabled}
                    title={
                      stepIncompatible
                        ? step.bucket === "first_letter"
                          ? compatibility?.modes.first_letter.reason
                          : compatibility?.modes.progressive.reason
                        : undefined
                    }
                    onClick={() => advanceGuidedStage(step.targetStage)}
                    className={cn(
                      "flex flex-col items-center rounded-[13px] border px-1.5 py-1.5 sm:py-2 text-center transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45",
                      isCurrent
                        ? "border-brand bg-brand-soft/65 text-brand-text"
                        : isPast && !stepIncompatible
                          ? "border-border bg-surface-subtle/65 text-foreground"
                          : "border-border/70 bg-card text-subtle-foreground hover:text-foreground"
                    )}
                  >
                    <span className="text-[10px] font-semibold tabular-nums opacity-75">
                      {step.num}
                    </span>
                    <span className="text-[11px] font-medium truncate max-w-full">
                      {dynamicLabel}
                    </span>
                  </button>
                );
              })}
            </nav>
            {modeResolution.fellBack && modeResolution.fallbackMessage ? (
              <p className="flex items-center gap-1.5 px-1 text-[11.5px] text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
                <span>{modeResolution.fallbackMessage}</span>
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-2">
            <div
              role="tablist"
              aria-label="Memorization mode"
              className="grid grid-cols-2 gap-1.5 min-[480px]:grid-cols-4 min-[480px]:gap-2"
            >
              {CONCRETE_MODES.map((m) => {
                const Icon = m.icon;
                const entry = compatibility?.modes[m.id];
                const isCompatible = entry?.compatible ?? true;
                const isRecommended = entry?.recommended ?? false;
                const active = effectiveMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-disabled={!isCompatible}
                    title={
                      !isCompatible
                        ? entry?.reason
                        : isRecommended
                          ? compatibility?.recommendationReason
                          : undefined
                    }
                    onClick={() => handleSelectModeTab(m.id)}
                    className={cn(
                      "flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-[13px] border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      !isCompatible
                        ? "border-border/60 bg-surface-subtle/40 text-subtle-foreground/80 opacity-70 hover:opacity-95 cursor-not-allowed"
                        : active
                          ? "border-brand bg-brand-soft/65 text-brand-text shadow-2xs cursor-pointer"
                          : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground cursor-pointer"
                    )}
                  >
                    {!isCompatible ? (
                      <Lock
                        className="h-3 w-3 shrink-0 opacity-75"
                        aria-hidden="true"
                      />
                    ) : (
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{m.label}</span>
                    {isCompatible && isRecommended && !active ? (
                      <span className="hidden sm:inline-flex shrink-0 rounded-full bg-brand-soft/80 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-brand-text">
                        Best
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {unavailableModeNotice ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[13px] border border-border bg-surface-subtle/70 px-3 py-2 text-xs text-muted-foreground"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <Info
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-text"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">
                    <span className="font-medium text-foreground">
                      {MODE_LABELS[unavailableModeNotice.mode]} unavailable:{" "}
                    </span>
                    {unavailableModeNotice.reason}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {effectiveMode !== unavailableModeNotice.recommendedMode ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        handleSelectModeTab(unavailableModeNotice.recommendedMode)
                      }
                      className="h-7 rounded-full px-2.5 text-[11px]"
                    >
                      Use {MODE_LABELS[unavailableModeNotice.recommendedMode]}
                    </Button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setUnavailableModeNotice(null)}
                    aria-label="Dismiss mode note"
                    className="rounded-full p-1 text-subtle-foreground hover:bg-card hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : modeResolution.fellBack && modeResolution.fallbackMessage ? (
              <p
                role="status"
                className="flex items-center gap-1.5 px-1 text-[11.5px] text-muted-foreground"
              >
                <Info
                  className="h-3.5 w-3.5 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <span>
                  {modeResolution.fallbackMessage}{" "}
                  <span className="text-subtle-foreground">
                    ({MODE_LABELS[preferredMode]} returns automatically on
                    compatible items.)
                  </span>
                </span>
              </p>
            ) : null}
          </div>
        )}

        {/* MAIN LEARNING CARD */}
        <Card ref={studioCardRef} className="mt-0.5 overflow-hidden">
          <CardContent className="space-y-5 p-4 sm:p-6">
            {/* Item Identity & Context Header */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                  {eyebrow}
                </p>
                <h2 className="text-lg sm:text-xl font-semibold leading-snug tracking-tight text-foreground break-words">
                  {currentItem.title}
                </h2>
                {currentItem.tableHeaders &&
                currentItem.tableHeaders.length > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Columns: {currentItem.tableHeaders.join(" · ")}
                  </p>
                ) : null}
                {currentItem.difficulty ||
                currentItem.sourceReference ||
                effectiveContentScope !== "answer_only" ? (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[11px] text-subtle-foreground">
                    {currentItem.difficulty ? (
                      <span className="inline-flex items-center rounded-full border border-border/80 bg-surface-subtle/60 px-2 py-0.5 text-[10.5px] font-medium capitalize text-muted-foreground">
                        {currentItem.difficulty}
                      </span>
                    ) : null}
                    {effectiveContentScope !== "answer_only" ? (
                      <span className="inline-flex items-center rounded-full border border-brand/25 bg-brand-soft/45 px-2 py-0.5 text-[10.5px] font-medium text-brand-text">
                        {MEMORIZE_CONTENT_SCOPE_LABELS[effectiveContentScope]}
                      </span>
                    ) : null}
                    {currentItem.sourceReference ? (
                      <span
                        className="min-w-0 truncate max-w-full"
                        title={currentItem.sourceReference}
                      >
                        Source: {currentItem.sourceReference}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {itemProgress && itemProgress.state !== "new" ? (
                  <Badge
                    variant={
                      itemProgress.state === "mastered"
                        ? "success"
                        : itemProgress.state === "difficult"
                          ? "highlight"
                          : "default"
                    }
                  >
                    {MEMORIZE_STATE_LABELS[itemProgress.state]}
                  </Badge>
                ) : null}
                {hintsUsed > 0 ? (
                  <Badge variant="default" className="tabular-nums">
                    Hints: {hintsUsed}
                  </Badge>
                ) : null}
              </div>
            </div>

            {/* ============================================================
                GUIDED STAGE 01: STUDY ORIGINAL MATERIAL
               ============================================================ */}
            {isGuided && normalizedGuidedStage === "study" ? (
              <div className="space-y-4">
                <div className="rounded-[18px] border border-border bg-surface-subtle/45 p-4 sm:p-6">
                  <p className="whitespace-pre-wrap text-[15.5px] sm:text-[16.5px] leading-[1.85] text-foreground">
                    {effectiveText}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {compatibility?.recommendationReason ??
                    "Read carefully and note key terms before beginning recall."}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {nextGuidedFromStudy !== "type_memory" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => advanceGuidedStage("type_memory")}
                      className="rounded-full text-xs text-muted-foreground"
                    >
                      {hasItemSequence ? "Jump to Sequence" : "Skip to Recall"}
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button
                    type="button"
                    onClick={() => advanceGuidedStage(nextGuidedFromStudy)}
                    className="rounded-full"
                  >
                    {nextGuidedFromStudyLabel}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : isGuided &&
              normalizedGuidedStage === "complete" &&
              latestFeedback ? (
              <div className="space-y-4">
                <div className="rounded-[18px] border border-brand/25 bg-brand-soft/45 p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">
                      Spaced review scheduled
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="default">
                        {latestFeedback.evaluationKind === "evaluated"
                          ? "Evaluated"
                          : "Self-reported"}
                      </Badge>
                      <Badge
                        variant={
                          latestFeedback.wasIndependent ? "success" : "brand"
                        }
                      >
                        {latestFeedback.stateLabel}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {latestFeedback.accuracy}% recall (
                    {latestFeedback.wasIndependent ? "Independent" : "Assisted"}
                    ) · {latestFeedback.recommendation}
                  </p>
                  <p className="text-xs font-medium text-brand-text">
                    Next review: {latestFeedback.nextReviewLabel}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {focusedExercise ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={handleStartFocusedPractice}
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Review mistakes
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button
                    type="button"
                    onClick={goToNextItem}
                    className="rounded-full"
                  >
                    {session.currentIndex + 1 < session.items.length
                      ? "Next item"
                      : "Finish session"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : effectiveMode === "progressive" ? (
              /* ============================================================
                 MODE 1: PROGRESSIVE WORD HIDING (SMART SHUFFLE + ZERO-SHIFT)
                 ============================================================ */
              <div className="space-y-4">
                <div className="rounded-[18px] border border-border bg-surface-subtle/45 p-4 sm:p-6">
                  <div className="space-y-3.5 text-[15.5px] sm:text-[16.5px] leading-[2.3] text-foreground break-words">
                    {progressiveParagraphs.map((para, paraIdx) => (
                      <p key={paraIdx} className="m-0">
                        {para.map((tok) => {
                          if (tok.kind === "newline") {
                            return <br key={tok.index} />;
                          }

                          const isMaskSlot =
                            tok.eligible && hiddenWordIndices.has(tok.wordIndex);

                          if (!isMaskSlot) {
                            return (
                              <React.Fragment key={tok.index}>
                                {tok.raw}
                              </React.Fragment>
                            );
                          }

                          const isIndividuallyHinted = revealedWordHints.has(
                            tok.wordIndex
                          );
                          const isRevealed = revealAll || isIndividuallyHinted;
                          const waveDelayMs =
                            isRevealed && revealAll && !isIndividuallyHinted
                              ? Math.min(
                                  (hiddenOrderRank.get(tok.wordIndex) ?? 0) * 12,
                                  140
                                )
                              : 0;

                          return (
                            <button
                              key={tok.index}
                              type="button"
                              data-revealed={isRevealed ? "true" : "false"}
                              onClick={() =>
                                handleToggleProgressiveHint(tok.wordIndex)
                              }
                              aria-label={
                                isRevealed
                                  ? `Revealed word ${tok.raw}`
                                  : "Tap to reveal hidden word hint"
                              }
                              aria-pressed={isRevealed}
                              className={cn(
                                "folio-mem-mask focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                                patternEpoch > 0 && "folio-mem-mask-fresh"
                              )}
                            >
                              <span
                                aria-hidden={!isRevealed}
                                style={
                                  waveDelayMs > 0
                                    ? { transitionDelay: `${waveDelayMs}ms` }
                                    : undefined
                                }
                                className="folio-mem-mask-text"
                              >
                                {tok.raw}
                              </span>
                              <span
                                aria-hidden="true"
                                className="folio-mem-mask-bar"
                              />
                            </button>
                          );
                        })}
                      </p>
                    ))}
                  </div>
                  <p className="mt-4 text-xs text-subtle-foreground">
                    {hideLevel === 0
                      ? "Read through once, then increase the hiding level."
                      : hideLevel === 100
                        ? "Recite from memory before revealing. Tap any blank for a hint."
                        : "Tap a hidden word to reveal it."}
                  </p>
                </div>

                {/* Hidden Words Level Bar */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-muted-foreground">
                      Hidden words
                      <span className="ml-1.5 text-[11px] text-subtle-foreground">
                        · {strategyBadgeLabel}
                      </span>
                    </span>
                    <span className="font-semibold text-brand-text tabular-nums">
                      {hideLevel}%
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Hidden word percentage"
                    className="grid grid-cols-5 gap-1.5"
                  >
                    {PROGRESSIVE_LEVELS.map((lvl) => {
                      const active = hideLevel === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleSelectHideLevel(lvl)}
                          className={cn(
                            "min-h-[38px] rounded-full text-xs font-semibold tabular-nums transition-colors cursor-pointer",
                            active
                              ? "bg-foreground text-background"
                              : "bg-surface-subtle/60 text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                          )}
                        >
                          {lvl}%
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact Smart Shuffle Toggle Row (matches Image 1) */}
                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    <label
                      htmlFor="memorize-smart-shuffle"
                      className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer select-none"
                    >
                      <Shuffle
                        className={cn(
                          "h-3.5 w-3.5 transition-colors",
                          smartShuffle
                            ? "text-brand-text"
                            : "text-subtle-foreground"
                        )}
                        aria-hidden="true"
                      />
                      <span>Smart Shuffle</span>
                      <span className="hidden sm:inline text-[11px] font-normal text-subtle-foreground">
                        {smartShuffle
                          ? "· Fresh pattern each level"
                          : "· Stable progressive mask"}
                      </span>
                    </label>
                    <Switch
                      id="memorize-smart-shuffle"
                      checked={smartShuffle}
                      onCheckedChange={handleToggleSmartShuffle}
                      aria-label="Toggle Smart Shuffle"
                    />
                  </div>
                </div>

                {/* Guided Adaptive Step-Back Prompt when struggling at 50% / 75% */}
                {guidedStruggledInProgressive ? (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] border border-brand/30 bg-brand-soft/35 px-3.5 py-2.5 text-xs">
                    <span className="text-foreground">
                      {normalizedGuidedStage === "progressive_75"
                        ? "This level needed extra hints. Step back to 50% for a stronger round?"
                        : "Extra hints used — repeat this level with a fresh shuffle before moving on?"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {normalizedGuidedStage === "progressive_75" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => advanceGuidedStage("progressive_50")}
                          className="h-8 rounded-full px-3 text-xs"
                        >
                          Step back to 50%
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleManualReshuffle}
                          disabled={!canReshuffle}
                          className="h-8 rounded-full px-3 text-xs"
                        >
                          Repeat 50%
                        </Button>
                      )}
                    </div>
                  </div>
                ) : null}

                {usedRevealAll ? (
                  <p className="rounded-[12px] border border-border bg-surface-subtle/60 px-3 py-2 text-xs text-muted-foreground">
                    Full reveal is great for reviewing, but does not count as
                    independent recall. Hide words again to test your memory.
                  </p>
                ) : null}

                {/* Progressive Action Footer */}
                <div
                  ref={progressiveFooterRef}
                  className="flex flex-col gap-2.5 border-t border-border/75 pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
                >
                  <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleToggleRevealAll}
                      className="min-h-[42px] flex-1 rounded-full px-3.5 sm:h-9 sm:min-h-0 sm:flex-initial"
                    >
                      {revealAll ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {revealAll ? "Hide again" : "Reveal all"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="iconSm"
                      disabled={!canReshuffle}
                      onClick={handleManualReshuffle}
                      aria-label="Reshuffle hidden words"
                      title={
                        canReshuffle
                          ? "Reshuffle hidden words at current level"
                          : "Reshuffle is available at 25%, 50%, and 75%"
                      }
                      className="h-[42px] w-[42px] shrink-0 rounded-full text-foreground disabled:opacity-40 sm:h-9 sm:w-9"
                    >
                      <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="iconSm"
                      onClick={handleResetProgressive}
                      aria-label="Reset progressive hiding"
                      title="Reset"
                      className="h-[42px] w-[42px] shrink-0 rounded-full text-muted-foreground hover:text-foreground sm:h-9 sm:w-9"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>

                  {isGuided ? (
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      {guidedAutoAdjust &&
                      normalizedGuidedStage === "progressive_75" &&
                      usedRevealAll ? (
                        <Button
                          type="button"
                          onClick={() => advanceGuidedStage("progressive_50")}
                          className="min-h-[44px] w-full rounded-full sm:min-h-0 sm:w-auto"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Review 50% first
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          className="min-h-[44px] w-full rounded-full sm:min-h-0 sm:w-auto"
                          onClick={() => {
                            if (normalizedGuidedStage === "progressive_25") {
                              advanceGuidedStage("progressive_50");
                            } else if (
                              normalizedGuidedStage === "progressive_50"
                            ) {
                              advanceGuidedStage("progressive_75");
                            } else if (
                              compatibility?.modes.first_letter.compatible
                            ) {
                              advanceGuidedStage("first_letter");
                            } else {
                              advanceGuidedStage("type_memory");
                            }
                          }}
                        >
                          {normalizedGuidedStage === "progressive_25"
                            ? "Next: 50%"
                            : normalizedGuidedStage === "progressive_50"
                              ? "Next: 75%"
                              : compatibility?.modes.first_letter.compatible
                                ? "Continue to First letter"
                                : "Continue to Recall"}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  ) : hideLevel < 100 ? (
                    <Button
                      type="button"
                      onClick={handleNextProgressiveLevel}
                      className="min-h-[44px] w-full rounded-full sm:min-h-0 sm:w-auto"
                    >
                      Next level
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : (
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end sm:gap-1.5">
                      <span className="text-center text-[11px] font-medium text-subtle-foreground sm:text-right sm:text-[10px]">
                        100% hidden · Verify by typing or self-rate below
                      </span>
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[40px] rounded-full sm:min-h-0"
                          onClick={() => handleSelectModeTab("type_memory")}
                        >
                          <Keyboard
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Type to verify
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[40px] rounded-full sm:min-h-0"
                          onClick={() =>
                            recordOutcomeAndAdvance(
                              {
                                mode: "progressive",
                                accuracy: 50,
                                hintsUsed: Math.max(1, hintsUsed),
                                wasIndependent: false,
                                wasPassiveReveal: false,
                                hideLevel,
                                evaluationKind: "self_reported",
                                struggledWordKeys:
                                  collectHintedWordKeys(revealedWordHints),
                              },
                              true
                            )
                          }
                        >
                          Missed
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="col-span-2 min-h-[44px] rounded-full sm:col-span-1 sm:min-h-0"
                          onClick={() =>
                            recordOutcomeAndAdvance(
                              {
                                mode: "progressive",
                                accuracy: usedRevealAll
                                  ? 70
                                  : hintsUsed > 0
                                    ? 86
                                    : 100,
                                hintsUsed,
                                wasIndependent:
                                  !usedRevealAll && hintsUsed === 0,
                                wasPassiveReveal: usedRevealAll,
                                hideLevel,
                                evaluationKind: "self_reported",
                                struggledWordKeys:
                                  collectHintedWordKeys(revealedWordHints),
                                recalledWordKeys: collectRecalledWordKeys(
                                  hiddenWordIndices,
                                  revealedWordHints
                                ),
                              },
                              true
                            )
                          }
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {usedRevealAll
                            ? "Continue"
                            : hintsUsed > 0
                              ? "Recalled with hints"
                              : "I recalled it"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : effectiveMode === "first_letter" ? (
              /* ============================================================
                 MODE 2: FIRST LETTER MODE — INLINE LETTER-COMPLETION REVEAL
                 First letters & underlines NEVER shift or swap to plain text;
                 only remaining hidden characters smoothly animate left-to-right!
                 ============================================================ */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      Clue density
                    </span>
                    {adaptiveFirstLetter &&
                    !clueManuallyOverridden &&
                    adaptiveFirstLetterResolution.adapted ? (
                      <Badge
                        variant="brand"
                        className="px-2 py-0 text-[10px]"
                        title={adaptiveFirstLetterResolution.reason}
                      >
                        Adaptive
                      </Badge>
                    ) : null}
                  </div>
                  <div
                    role="group"
                    aria-label="First letter clue level"
                    className={SEGMENTED_TRACK_CLASS}
                  >
                    {(
                      [
                        { id: "full", label: "Full" },
                        { id: "keywords", label: "Keywords" },
                        { id: "minimal", label: "Minimal" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={clueLevel === opt.id}
                        onClick={() => {
                          if (clueLevel !== opt.id) playSound("navTap");
                          setClueLevel(opt.id);
                          setClueManuallyOverridden(true);
                          setFirstLetterHints(new Set());
                        }}
                        className={cn(
                          SEGMENTED_ITEM_BASE_CLASS,
                          "px-3 py-1 text-xs",
                          clueLevel === opt.id
                            ? SEGMENTED_ITEM_ACTIVE_CLASS
                            : SEGMENTED_ITEM_INACTIVE_CLASS
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-[18px] border border-border bg-surface-subtle/45 p-4 sm:p-6">
                  <div className="space-y-3.5 text-[15.5px] sm:text-[16.5px] leading-[2.3] text-foreground break-words">
                    {firstLetterParagraphs.map((para, paraIdx) => (
                      <p key={paraIdx} className="m-0">
                        {para.map((entry) => {
                          const { token } = entry;
                          if (token.kind === "newline") {
                            return <br key={token.index} />;
                          }

                          if (!entry.interactive) {
                            if (token.kind === "word" && token.eligible) {
                              return (
                                <span
                                  key={token.index}
                                  className="folio-fl-lead"
                                >
                                  {token.raw}
                                </span>
                              );
                            }
                            return (
                              <React.Fragment key={token.index}>
                                {token.raw}
                              </React.Fragment>
                            );
                          }

                          const isIndividuallyHinted = firstLetterHints.has(
                            token.wordIndex
                          );
                          const isRevealed = revealAll || isIndividuallyHinted;
                          const leadCharCount = Array.from(entry.leading).length;
                          const tailChars = Array.from(token.raw)
                            .slice(leadCharCount)
                            .join("");
                          const waveDelayMs =
                            isRevealed && revealAll && !isIndividuallyHinted
                              ? Math.min(
                                  (firstLetterRank.get(token.wordIndex) ?? 0) *
                                    14,
                                  160
                                )
                              : 0;

                          return (
                            <button
                              key={token.index}
                              type="button"
                              data-revealed={isRevealed ? "true" : "false"}
                              onClick={() =>
                                handleToggleFirstLetterHint(token.wordIndex)
                              }
                              aria-label={
                                isRevealed
                                  ? `Revealed ${token.raw}`
                                  : `Reveal word starting with ${entry.leading || "hidden letter"}`
                              }
                              aria-pressed={isRevealed}
                              className="folio-fl-word focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                            >
                              {entry.leading ? (
                                <span className="folio-fl-lead">
                                  {entry.leading}
                                </span>
                              ) : null}
                              <span className="folio-fl-tail">
                                <span
                                  aria-hidden="true"
                                  className="folio-fl-sizer"
                                >
                                  {tailChars || token.raw}
                                </span>
                                <span
                                  aria-hidden={!isRevealed}
                                  style={
                                    waveDelayMs > 0
                                      ? { transitionDelay: `${waveDelayMs}ms` }
                                      : undefined
                                  }
                                  className="folio-fl-chars"
                                >
                                  {tailChars || token.raw}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="folio-fl-underline"
                                />
                              </span>
                            </button>
                          );
                        })}
                      </p>
                    ))}
                  </div>
                  <p className="mt-4 text-xs text-subtle-foreground">
                    Recite out loud or in your head. Tap any word to complete
                    its remaining letters inline.
                  </p>
                </div>

                <div ref={firstLetterActionsRef} className="space-y-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleToggleRevealAll}
                  className="w-full h-10 rounded-full"
                >
                  {revealAll ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                  {revealAll ? "Hide original text" : "Reveal original text"}
                </Button>

                {isGuided ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        advanceGuidedStage(
                          compatibility?.modes.progressive.compatible
                            ? "progressive_75"
                            : "study"
                        )
                      }
                      className="rounded-full text-xs text-muted-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      {compatibility?.modes.progressive.compatible
                        ? "Back to 75%"
                        : "Back to Study"}
                    </Button>
                    <Button
                      type="button"
                      className="rounded-full"
                      onClick={() => advanceGuidedStage("type_memory")}
                    >
                      Continue to Independent recall
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-center text-[11px] text-subtle-foreground">
                      Self-reported recall
                    </p>
                    <div className="grid grid-cols-2 gap-2 min-[460px]:grid-cols-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-w-0 rounded-full px-3"
                        onClick={() =>
                          recordOutcomeAndAdvance(
                            {
                              mode: "first_letter",
                              accuracy: 45,
                              hintsUsed: Math.max(1, hintsUsed),
                              wasIndependent: false,
                              wasPassiveReveal: false,
                              evaluationKind: "self_reported",
                              struggledWordKeys:
                                collectHintedWordKeys(firstLetterHints),
                            },
                            true
                          )
                        }
                      >
                        <span className="truncate">Missed</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-w-0 rounded-full px-3"
                        onClick={() =>
                          recordOutcomeAndAdvance(
                            {
                              mode: "first_letter",
                              accuracy: 85,
                              hintsUsed: Math.max(1, hintsUsed),
                              wasIndependent: false,
                              wasPassiveReveal: usedRevealAll,
                              evaluationKind: "self_reported",
                              struggledWordKeys:
                                collectHintedWordKeys(firstLetterHints),
                            },
                            true
                          )
                        }
                      >
                        <span className="truncate">Needed hints</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="col-span-2 min-[460px]:col-span-1 min-w-0 rounded-full px-3"
                        disabled={usedRevealAll}
                        title={
                          usedRevealAll
                            ? "Hide original text and try recalling without full reveal."
                            : undefined
                        }
                        onClick={() =>
                          recordOutcomeAndAdvance(
                            {
                              mode: "first_letter",
                              accuracy: hintsUsed === 0 ? 96 : 86,
                              hintsUsed,
                              wasIndependent: !usedRevealAll && hintsUsed === 0,
                              wasPassiveReveal: usedRevealAll,
                              evaluationKind: "self_reported",
                              struggledWordKeys:
                                collectHintedWordKeys(firstLetterHints),
                            },
                            true
                          )
                        }
                      >
                        <span className="truncate">Recalled cleanly</span>
                      </Button>
                    </div>
                  </div>
                )}
                </div>
              </div>
            ) : effectiveMode === "type_memory" ? (
              /* ============================================================
                 MODE 3: TYPE FROM MEMORY + FOCUSED MISTAKE PRACTICE
                 ============================================================ */
              <div className="space-y-4">
                {typePhase === "focused_practice" && focusedExercise ? (
                  /* FOCUSED MISTAKE PRACTICE (CONTEXTUAL DRILL) */
                  <div ref={focusedPracticeRef} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="brand">Focused mistake practice</Badge>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {focusedExercise.missedTerms.length}{" "}
                          {focusedExercise.missedTerms.length === 1
                            ? "missed term"
                            : "missed terms"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRetryEverything}
                        className="text-xs font-medium text-brand-text hover:underline cursor-pointer"
                      >
                        Switch to full material
                      </button>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      Drill the portions you missed with surrounding context.
                      Focused practice is tracked separately from full
                      independent recall.
                    </p>

                    {focusedSubPhase === "study" ? (
                      <div className="space-y-3">
                        <div className="space-y-2.5 rounded-[16px] border border-border bg-surface-subtle/45 p-4">
                          {focusedExercise.segments.map((seg) => (
                            <div
                              key={seg.id}
                              className="rounded-[12px] border border-border/80 bg-card px-3.5 py-2.5 space-y-1.5"
                            >
                              <p className="text-sm leading-relaxed text-foreground">
                                {seg.hasLeadingEllipsis ? "… " : ""}
                                {seg.contextText}
                                {seg.hasTrailingEllipsis ? " …" : ""}
                              </p>
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-subtle-foreground mr-1">
                                  Focus:
                                </span>
                                {seg.targetWords.map((tw) => (
                                  <span
                                    key={tw}
                                    className="rounded-full bg-brand-soft/65 px-2 py-0.5 text-[11px] font-medium text-brand-text"
                                  >
                                    {tw}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            className="rounded-full"
                            onClick={() => {
                              playSound("navTap");
                              setFocusedSubPhase("recall");
                              window.requestAnimationFrame(() =>
                                focusedTextareaRef.current?.focus()
                              );
                            }}
                          >
                            Hide &amp; practice mistakes
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    ) : focusedSubPhase === "recall" ? (
                      <div className="space-y-3">
                        <div className="rounded-[14px] border border-border bg-surface-subtle/40 px-3.5 py-2.5 text-xs text-muted-foreground space-y-1">
                          <p className="font-medium text-foreground">
                            Recall these contextual segments:
                          </p>
                          <p>
                            Include the missed terms in their surrounding
                            phrases ({focusedExercise.segments.length}{" "}
                            {focusedExercise.segments.length === 1
                              ? "segment"
                              : "segments"}
                            ).
                          </p>
                        </div>

                        <textarea
                          ref={focusedTextareaRef}
                          rows={4}
                          value={focusedDraft}
                          onChange={(e) => setFocusedDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                              e.preventDefault();
                              handleCheckFocusedPractice();
                            }
                          }}
                          placeholder="Type the missed contextual phrase(s) from memory..."
                          aria-label="Type focused mistake practice recall"
                          className="w-full rounded-[16px] border border-border bg-background px-4 py-3 text-[15px] leading-relaxed text-foreground placeholder:text-subtle-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-full text-xs text-muted-foreground"
                            onClick={() => setFocusedSubPhase("study")}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Review context again
                          </Button>
                          <Button
                            type="button"
                            className="rounded-full px-5"
                            disabled={!focusedDraft.trim()}
                            onClick={handleCheckFocusedPractice}
                          >
                            Check mistakes
                          </Button>
                        </div>
                      </div>
                    ) : focusedResult ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border bg-surface-subtle/50 px-3.5 py-2.5 text-xs">
                          <span className="font-semibold text-foreground tabular-nums">
                            Focused drill accuracy: {focusedResult.accuracy}% (
                            {focusedResult.correctCount}/
                            {focusedResult.totalExpected} words)
                          </span>
                          <Badge variant="default">Separate from mastery</Badge>
                        </div>

                        <div className="rounded-[16px] border border-border bg-surface-subtle/40 p-4">
                          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1.5 text-[15px] leading-relaxed">
                            {focusedResult.segments.map((seg, idx) => {
                              if (seg.status === "correct") {
                                return (
                                  <span
                                    key={idx}
                                    className="text-success-text font-medium"
                                  >
                                    {seg.expected}
                                  </span>
                                );
                              }
                              if (seg.status === "minor_typo") {
                                return (
                                  <span
                                    key={idx}
                                    className="rounded bg-brand-soft/75 px-1 text-brand-text underline decoration-dotted"
                                  >
                                    {seg.actual}
                                  </span>
                                );
                              }
                              if (seg.status === "missing") {
                                return (
                                  <span
                                    key={idx}
                                    className="rounded border border-dashed border-highlight/60 bg-highlight-soft/55 px-1.5 py-0.5 text-xs font-medium text-highlight-text"
                                  >
                                    + {seg.expected}
                                  </span>
                                );
                              }
                              if (seg.status === "incorrect") {
                                return (
                                  <span
                                    key={idx}
                                    className="inline-flex items-baseline gap-1 rounded bg-destructive-soft/60 px-1.5 py-0.5 text-sm"
                                  >
                                    <span className="line-through text-destructive-text">
                                      {seg.actual}
                                    </span>
                                    <span className="font-semibold text-success-text">
                                      {seg.expected}
                                    </span>
                                  </span>
                                );
                              }
                              return (
                                <span
                                  key={idx}
                                  className="line-through text-muted-foreground/80"
                                >
                                  {seg.actual}
                                </span>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-full"
                            onClick={() => {
                              setFocusedDraft("");
                              setFocusedResult(null);
                              setFocusedSubPhase("recall");
                              window.requestAnimationFrame(() =>
                                focusedTextareaRef.current?.focus()
                              );
                            }}
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Practice mistakes again
                          </Button>

                          <div className="flex flex-wrap items-center gap-2">
                            {isGuided ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="rounded-full"
                                onClick={() => advanceGuidedStage("complete")}
                              >
                                View schedule
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              className="rounded-full"
                              onClick={handleRetryEverything}
                            >
                              Retry full material
                              <ArrowRight
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  /* STANDARD TYPE FROM MEMORY FLOW */
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {compatibility?.preferTypeSelfAssessment ||
                      eligibleWordCount > 2 ? (
                        <div
                          role="group"
                          aria-label="Recall check method"
                          className={SEGMENTED_TRACK_CLASS}
                        >
                          {compatibility?.preferTypeSelfAssessment ||
                          eligibleWordCount >= 8 ? (
                            <button
                              type="button"
                              aria-pressed={typeGradingMode === "self_assess"}
                              onClick={() => {
                                playSound("navTap");
                                setTypeGradingMode("self_assess");
                                setTypeResult(null);
                                setSelfAssessRevealed(false);
                                setSelfAssessSubmitted(false);
                                if (typePhase === "result") {
                                  setTypePhase("recall");
                                }
                              }}
                              className={cn(
                                SEGMENTED_ITEM_BASE_CLASS,
                                "px-3 py-1 text-xs",
                                typeGradingMode === "self_assess"
                                  ? SEGMENTED_ITEM_ACTIVE_CLASS
                                  : SEGMENTED_ITEM_INACTIVE_CLASS
                              )}
                            >
                              Self-assess
                            </button>
                          ) : null}
                          <button
                            type="button"
                            aria-pressed={typeGradingMode === "exact"}
                            onClick={() => {
                              playSound("navTap");
                              setTypeGradingMode("exact");
                              setTypeCheckMethod("exact");
                              setTypeResult(null);
                              setSelfAssessRevealed(false);
                              setSelfAssessSubmitted(false);
                            }}
                            className={cn(
                              SEGMENTED_ITEM_BASE_CLASS,
                              "px-3 py-1 text-xs",
                              typeGradingMode === "exact"
                                ? SEGMENTED_ITEM_ACTIVE_CLASS
                                : SEGMENTED_ITEM_INACTIVE_CLASS
                            )}
                          >
                            Exact wording
                          </button>
                          {eligibleWordCount > 2 ? (
                            <button
                              type="button"
                              aria-pressed={typeGradingMode === "keywords"}
                              onClick={() => {
                                playSound("navTap");
                                setTypeGradingMode("keywords");
                                setTypeCheckMethod("keywords");
                                setTypeResult(null);
                                setSelfAssessRevealed(false);
                                setSelfAssessSubmitted(false);
                              }}
                              className={cn(
                                SEGMENTED_ITEM_BASE_CLASS,
                                "px-3 py-1 text-xs",
                                typeGradingMode === "keywords"
                                  ? SEGMENTED_ITEM_ACTIVE_CLASS
                                  : SEGMENTED_ITEM_INACTIVE_CLASS
                              )}
                            >
                              Keywords only
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-muted-foreground">
                          Direct answer check
                        </span>
                      )}

                      <span className="text-xs font-medium text-subtle-foreground">
                        {typePhase === "study"
                          ? "Study"
                          : typePhase === "recall"
                            ? typeGradingMode === "self_assess" &&
                              selfAssessRevealed
                              ? "Self-assessment"
                              : "Independent recall"
                            : "Evaluated result"}
                      </span>
                    </div>

                    {typeGradingMode === "keywords" && typePhase !== "result" ? (
                      <div className="space-y-2 rounded-[14px] border border-border bg-surface-subtle/40 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                            Required keywords ({editableKeywords.length})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {editableKeywords.map((kw) => (
                            <span
                              key={kw}
                              className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand-soft/60 px-2.5 py-0.5 text-xs font-medium text-brand-text"
                            >
                              {kw}
                              <button
                                type="button"
                                onClick={() =>
                                  setEditableKeywords((prev) =>
                                    prev.filter((k) => k !== kw)
                                  )
                                }
                                aria-label={`Remove keyword ${kw}`}
                                className="rounded-full p-0.5 hover:bg-brand/20 cursor-pointer"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Input
                            value={newKeywordDraft}
                            onChange={(e) => setNewKeywordDraft(e.target.value)}
                            placeholder="Add keyword..."
                            className="h-8 text-xs"
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddEditableKeyword();
                              }
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 px-2.5 text-xs"
                            onClick={handleAddEditableKeyword}
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {typePhase === "study" ? (
                      <div className="space-y-4">
                        <div className="rounded-[18px] border border-border bg-surface-subtle/45 p-4 sm:p-6">
                          <p className="whitespace-pre-wrap text-[15.5px] sm:text-[16.5px] leading-[1.85] text-foreground">
                            {effectiveText}
                          </p>
                        </div>
                        <Button
                          type="button"
                          onClick={handleStartTyping}
                          className="w-full h-11 rounded-full"
                        >
                          I&apos;m ready
                        </Button>
                      </div>
                    ) : typePhase === "recall" ? (
                      typeGradingMode === "self_assess" &&
                      selfAssessRevealed ? (
                        <div ref={typeResultRef} className="space-y-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="default">Self-assessment</Badge>
                            {selfAssessSubmitted ? (
                              <Badge
                                variant={
                                  latestFeedback?.wasIndependent
                                    ? "success"
                                    : "brand"
                                }
                              >
                                {latestFeedback?.wasIndependent
                                  ? "Independent"
                                  : "Assisted"}
                              </Badge>
                            ) : null}
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5 rounded-[16px] border border-border bg-card p-3.5">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                                Your response
                              </p>
                              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                                {typedInput}
                              </p>
                            </div>
                            <div className="space-y-1.5 rounded-[16px] border border-brand/25 bg-brand-soft/25 p-3.5">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-brand-text">
                                Reference answer
                              </p>
                              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                                {effectiveText}
                              </p>
                            </div>
                          </div>

                          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                            Long-form answers aren&apos;t automatically graded
                            for semantic meaning. Compare key ideas against the
                            reference and rate your recall honestly.
                          </p>

                          {!selfAssessSubmitted ? (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-[42px] rounded-full"
                                onClick={() =>
                                  handleRecordSelfAssessment("missed")
                                }
                              >
                                Need to review
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-[42px] rounded-full"
                                onClick={() =>
                                  handleRecordSelfAssessment("partial")
                                }
                              >
                                Partially recalled
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                className="min-h-[42px] rounded-full"
                                onClick={() =>
                                  handleRecordSelfAssessment("recalled")
                                }
                              >
                                <Check
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Recalled well
                              </Button>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {latestFeedback ? (
                                <p className="text-xs text-muted-foreground">
                                  {latestFeedback.accuracy}% self-rated ·{" "}
                                  {latestFeedback.recommendation} · Next:{" "}
                                  <span className="font-medium text-brand-text">
                                    {latestFeedback.nextReviewLabel}
                                  </span>
                                </p>
                              ) : null}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="rounded-full"
                                  onClick={handleRetryEverything}
                                >
                                  <RotateCcw
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Try again
                                </Button>
                                <Button
                                  type="button"
                                  className="rounded-full"
                                  onClick={() => {
                                    if (isGuided) {
                                      advanceGuidedStage("complete");
                                    } else {
                                      goToNextItem();
                                    }
                                  }}
                                >
                                  {isGuided
                                    ? "View schedule"
                                    : session.currentIndex + 1 <
                                        session.items.length
                                      ? "Next item"
                                      : "Finish session"}
                                  <ArrowRight
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {peekOriginal ? (
                            <div className="rounded-[14px] border border-brand/30 bg-brand-soft/35 p-3.5 text-xs leading-relaxed text-foreground">
                              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-brand-text">
                                Reference answer (counts as assisted)
                              </p>
                              <p className="whitespace-pre-wrap">
                                {effectiveText}
                              </p>
                            </div>
                          ) : null}

                          {compatibility?.isCompactAnswer &&
                          typeGradingMode !== "self_assess" ? (
                            <div className="space-y-1.5">
                              <Input
                                ref={compactInputRef}
                                value={typedInput}
                                onChange={(e) => setTypedInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleCheckTypedAnswer();
                                  }
                                }}
                                placeholder={
                                  compatibility.answerType === "numerical"
                                    ? "Type the value or formula (e.g., units & signs)..."
                                    : "Type your answer..."
                                }
                                aria-label="Type your recalled answer"
                                className="h-12 rounded-[14px] px-4 text-[15.5px] font-medium"
                              />
                              <p className="px-1 text-[11px] text-subtle-foreground">
                                Press Enter to check
                                {currentItem.acceptedAnswers &&
                                currentItem.acceptedAnswers.length > 0 &&
                                effectiveContentScope === "answer_only"
                                  ? " · Equivalent phrasing and units accepted"
                                  : ""}
                              </p>
                            </div>
                          ) : (
                            <textarea
                              ref={textareaRef}
                              rows={
                                compatibility?.preferTypeSelfAssessment ? 6 : 4
                              }
                              value={typedInput}
                              onChange={(e) => setTypedInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (
                                  (e.metaKey || e.ctrlKey) &&
                                  e.key === "Enter"
                                ) {
                                  e.preventDefault();
                                  handleCheckTypedAnswer();
                                }
                              }}
                              placeholder={
                                typeGradingMode === "self_assess"
                                  ? "Write your explanation from memory, then compare it against the reference..."
                                  : typeGradingMode === "keywords"
                                    ? "Write what you remember, making sure to include the required key terms..."
                                    : "Type what you remember from memory..."
                              }
                              aria-label="Type your recalled answer"
                              className="w-full rounded-[16px] border border-border bg-background px-4 py-3 text-[15px] leading-relaxed text-foreground placeholder:text-subtle-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                            />
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setPeekOriginal((p) => {
                                  const next = !p;
                                  if (next) setUsedPeek(true);
                                  return next;
                                });
                              }}
                              className="rounded-full text-xs text-muted-foreground"
                            >
                              {peekOriginal ? (
                                <EyeOff
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Eye
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              {peekOriginal ? "Hide answer" : "Peek answer"}
                            </Button>

                            <Button
                              type="button"
                              onClick={handleCheckTypedAnswer}
                              disabled={!typedInput.trim()}
                              className="rounded-full px-5"
                            >
                              {typeGradingMode === "self_assess"
                                ? "Compare & self-assess"
                                : "Check answer"}
                            </Button>
                          </div>
                        </div>
                      )
                    ) : typeResult ? (
                      <div ref={typeResultRef} className="space-y-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default">Evaluated</Badge>
                          <Badge
                            variant={
                              !usedPeek && hintsUsed === 0 && typeResult.passed
                                ? "success"
                                : "brand"
                            }
                          >
                            {!usedPeek && hintsUsed === 0
                              ? "Independent"
                              : "Assisted"}
                          </Badge>
                          {typeResult.matchedVariant ? (
                            <Badge variant="success">
                              Accepted variant matched
                            </Badge>
                          ) : null}
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 tabular-nums">
                          <div className="rounded-[14px] border border-border bg-surface-subtle/50 p-3">
                            <p className="text-[11px] text-muted-foreground">
                              Accuracy
                            </p>
                            <p
                              className={cn(
                                "mt-0.5 text-lg font-semibold",
                                typeResult.accuracy >= 85
                                  ? "text-success-text"
                                  : typeResult.accuracy >= 60
                                    ? "text-highlight-text"
                                    : "text-destructive-text"
                              )}
                            >
                              {typeResult.accuracy}%
                            </p>
                          </div>
                          <div className="rounded-[14px] border border-border bg-surface-subtle/50 p-3">
                            <p className="text-[11px] text-muted-foreground">
                              {typeResult.method === "keywords"
                                ? "Matched terms"
                                : "Matched words"}
                            </p>
                            <p className="mt-0.5 text-lg font-semibold text-foreground">
                              {typeResult.correctCount}/
                              {typeResult.totalExpected}
                            </p>
                          </div>
                          <div className="rounded-[14px] border border-border bg-surface-subtle/50 p-3">
                            <p className="text-[11px] text-muted-foreground">
                              Missing / Errors
                            </p>
                            <p className="mt-0.5 text-lg font-semibold text-foreground">
                              {typeResult.missingCount +
                                typeResult.incorrectCount +
                                typeResult.outOfOrderCount}
                            </p>
                          </div>
                          <div className="rounded-[14px] border border-border bg-surface-subtle/50 p-3">
                            <p className="text-[11px] text-muted-foreground">
                              Next review
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-brand-text">
                              {latestFeedback?.nextReviewLabel ?? "Scheduled"}
                            </p>
                          </div>
                        </div>

                        {typeResult.method === "exact" ? (
                          <div className="space-y-2.5 rounded-[16px] border border-border bg-surface-subtle/40 p-4">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                              Word-by-word comparison
                            </p>
                            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1.5 text-[15px] leading-relaxed">
                              {typeResult.segments.map((seg, idx) => {
                                if (seg.status === "correct") {
                                  return (
                                    <span
                                      key={idx}
                                      className="text-success-text font-medium"
                                    >
                                      {seg.expected}
                                    </span>
                                  );
                                }
                                if (seg.status === "minor_typo") {
                                  return (
                                    <span
                                      key={idx}
                                      title={`Minor spelling difference (expected: ${seg.expected})`}
                                      className="rounded bg-brand-soft/75 px-1 text-brand-text underline decoration-dotted"
                                    >
                                      {seg.actual}
                                    </span>
                                  );
                                }
                                if (seg.status === "missing") {
                                  return (
                                    <span
                                      key={idx}
                                      className="rounded border border-dashed border-highlight/60 bg-highlight-soft/55 px-1.5 py-0.5 text-xs font-medium text-highlight-text"
                                    >
                                      + {seg.expected}
                                    </span>
                                  );
                                }
                                if (seg.status === "incorrect") {
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-flex items-baseline gap-1 rounded bg-destructive-soft/60 px-1.5 py-0.5 text-sm"
                                    >
                                      <span className="line-through text-destructive-text">
                                        {seg.actual}
                                      </span>
                                      <span className="font-semibold text-success-text">
                                        {seg.expected}
                                      </span>
                                    </span>
                                  );
                                }
                                if (seg.status === "out_of_order") {
                                  return (
                                    <span
                                      key={idx}
                                      title="Out of order"
                                      className="rounded border border-brand/40 bg-brand-soft/55 px-1.5 py-0.5 text-xs font-medium text-brand-text"
                                    >
                                      ↕ {seg.actual}
                                    </span>
                                  );
                                }
                                return (
                                  <span
                                    key={idx}
                                    title="Extra word"
                                    className="line-through text-muted-foreground/80"
                                  >
                                    {seg.actual}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3 rounded-[16px] border border-border bg-surface-subtle/40 p-4">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                              Required keyword coverage
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {(typeResult.keywordDetails ?? []).map((kw) => (
                                <span
                                  key={kw.keyword}
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
                                    kw.matched
                                      ? "border-success/40 bg-success-soft/60 text-success-text"
                                      : "border-destructive/40 bg-destructive-soft/50 text-destructive-text"
                                  )}
                                >
                                  {kw.matched ? (
                                    <Check
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <X className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  {kw.keyword}
                                </span>
                              ))}
                            </div>
                            {typeResult.disclaimer ? (
                              <p className="text-[11px] leading-relaxed text-muted-foreground">
                                {typeResult.disclaimer}
                              </p>
                            ) : null}
                          </div>
                        )}

                        {latestFeedback ? (
                          <p className="text-xs text-muted-foreground">
                            {latestFeedback.recommendation}
                          </p>
                        ) : null}

                        {/* Explicit Retry Everything + Practice Mistakes Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="rounded-full"
                              onClick={handleRetryEverything}
                            >
                              <RotateCcw
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Retry everything
                            </Button>

                            {focusedExercise ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="rounded-full border-brand/45 text-brand-text hover:bg-brand-soft/50"
                                onClick={handleStartFocusedPractice}
                              >
                                <Sparkles
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Practice mistakes (
                                {focusedExercise.missedTerms.length})
                              </Button>
                            ) : null}
                          </div>

                          <Button
                            type="button"
                            className="rounded-full"
                            onClick={() => {
                              if (isGuided) {
                                advanceGuidedStage("complete");
                              } else {
                                goToNextItem();
                              }
                            }}
                          >
                            {isGuided
                              ? "View schedule"
                              : session.currentIndex + 1 < session.items.length
                                ? "Next item"
                                : "Finish session"}
                            <ArrowRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : (
              /* ============================================================
                 MODE 4: SEQUENCE MEMORIZATION
                 - Order required: Pointer+FLIP Drag-to-Sort & Tap-in-order
                 - Any order: Independent active typing OR Assisted answer bank
                 ============================================================ */
              <div className="space-y-4">
                {sequenceParts.length < 2 ? (
                  <div className="space-y-3 rounded-[16px] border border-dashed border-border p-5 text-center">
                    <p className="text-sm font-medium text-foreground">
                      Sequence is available only for enumerations and ordered
                      procedures.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {compatibility?.recommendationReason ??
                        "This answer is best practiced using Type mode."}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full"
                        onClick={() =>
                          handleSelectModeTab(
                            compatibility?.recommendedMode ?? "type_memory"
                          )
                        }
                      >
                        Use{" "}
                        {
                          MODE_LABELS[
                            compatibility?.recommendedMode ?? "type_memory"
                          ]
                        }{" "}
                        mode
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Ordering Mode + Drag/Tap OR Independent/Assisted Switcher */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        {orderRequired
                          ? sequenceInputStyle === "drag"
                            ? "Drag the handle (or long-press on touch) to arrange items in order."
                            : "Tap chips in the right order to fill each numbered slot."
                          : enumRecallMode === "independent"
                            ? `Recall all ${sequenceParts.length} items from memory in any order.`
                            : `Select all ${sequenceParts.length} valid items and skip distractors.`}
                      </p>

                      <div className="flex flex-wrap items-center gap-2">
                        {orderRequired && !sequenceResult ? (
                          <div
                            role="group"
                            aria-label="Sequence input mode"
                            className={SEGMENTED_TRACK_CLASS}
                          >
                            <button
                              type="button"
                              aria-pressed={sequenceInputStyle === "drag"}
                              onClick={() => setSequenceInputStyle("drag")}
                              className={cn(
                                SEGMENTED_ITEM_BASE_CLASS,
                                "px-2.5 py-1 text-[11px]",
                                sequenceInputStyle === "drag"
                                  ? SEGMENTED_ITEM_ACTIVE_CLASS
                                  : SEGMENTED_ITEM_INACTIVE_CLASS
                              )}
                            >
                              Drag to sort
                            </button>
                            <button
                              type="button"
                              aria-pressed={sequenceInputStyle === "tap"}
                              onClick={() => setSequenceInputStyle("tap")}
                              className={cn(
                                SEGMENTED_ITEM_BASE_CLASS,
                                "px-2.5 py-1 text-[11px]",
                                sequenceInputStyle === "tap"
                                  ? SEGMENTED_ITEM_ACTIVE_CLASS
                                  : SEGMENTED_ITEM_INACTIVE_CLASS
                              )}
                            >
                              Tap in order
                            </button>
                          </div>
                        ) : !orderRequired && !enumResult && !enumBankResult ? (
                          <div
                            role="group"
                            aria-label="Any-order recall mode"
                            className={SEGMENTED_TRACK_CLASS}
                          >
                            <button
                              type="button"
                              aria-pressed={enumRecallMode === "independent"}
                              onClick={() => {
                                playSound("navTap");
                                setEnumRecallMode("independent");
                              }}
                              className={cn(
                                SEGMENTED_ITEM_BASE_CLASS,
                                "px-2.5 py-1 text-[11px]",
                                enumRecallMode === "independent"
                                  ? SEGMENTED_ITEM_ACTIVE_CLASS
                                  : SEGMENTED_ITEM_INACTIVE_CLASS
                              )}
                            >
                              Independent
                            </button>
                            <button
                              type="button"
                              aria-pressed={enumRecallMode === "assisted"}
                              disabled={assistedEnumBank.distractorCount < 1}
                              title={
                                assistedEnumBank.distractorCount < 1
                                  ? "Add more study items to unlock distractors"
                                  : "Pick valid items from a bank mixed with distractors (assisted)"
                              }
                              onClick={() => {
                                playSound("navTap");
                                setEnumRecallMode("assisted");
                              }}
                              className={cn(
                                SEGMENTED_ITEM_BASE_CLASS,
                                "px-2.5 py-1 text-[11px] disabled:opacity-45 disabled:cursor-not-allowed",
                                enumRecallMode === "assisted"
                                  ? SEGMENTED_ITEM_ACTIVE_CLASS
                                  : SEGMENTED_ITEM_INACTIVE_CLASS
                              )}
                            >
                              Assisted bank
                            </button>
                          </div>
                        ) : null}

                        <div
                          role="group"
                          aria-label="Order enforcement"
                          className={SEGMENTED_TRACK_CLASS}
                        >
                          <button
                            type="button"
                            aria-pressed={orderRequired}
                            disabled={Boolean(
                              sequenceResult || enumResult || enumBankResult
                            )}
                            onClick={() => setOrderRequired(true)}
                            className={cn(
                              SEGMENTED_ITEM_BASE_CLASS,
                              "px-2.5 py-1 text-[11px] disabled:opacity-60 disabled:cursor-not-allowed",
                              orderRequired
                                ? SEGMENTED_ITEM_ACTIVE_CLASS
                                : SEGMENTED_ITEM_INACTIVE_CLASS
                            )}
                          >
                            Order required
                          </button>
                          <button
                            type="button"
                            aria-pressed={!orderRequired}
                            disabled={Boolean(
                              sequenceResult || enumResult || enumBankResult
                            )}
                            onClick={() => setOrderRequired(false)}
                            className={cn(
                              SEGMENTED_ITEM_BASE_CLASS,
                              "px-2.5 py-1 text-[11px] disabled:opacity-60 disabled:cursor-not-allowed",
                              !orderRequired
                                ? SEGMENTED_ITEM_ACTIVE_CLASS
                                : SEGMENTED_ITEM_INACTIVE_CLASS
                            )}
                          >
                            Any order
                          </button>
                        </div>
                      </div>
                    </div>

                    {orderRequired ? (
                      <>
                        {sequenceInputStyle === "drag" ? (
                          <SequenceSortableList
                            items={sequenceParts}
                            order={sequenceOrder}
                            onReorder={setSequenceOrder}
                            evaluation={sequenceResult}
                          />
                        ) : (
                          <>
                            <ol className="space-y-2 rounded-[18px] border border-border bg-surface-subtle/40 p-3 sm:p-4">
                              {tapPlacedSlots.map((origIdx, slotIdx) => {
                                const evalSlot =
                                  sequenceResult?.slots[slotIdx];
                                const itemText =
                                  origIdx !== null
                                    ? sequenceParts[origIdx]
                                    : null;
                                return (
                                  <li
                                    key={slotIdx}
                                    className={cn(
                                      "flex min-h-[46px] items-center gap-2.5 rounded-[13px] border px-3 py-2 transition-colors",
                                      evalSlot
                                        ? evalSlot.correct
                                          ? "border-success/50 bg-success-soft/45"
                                          : "border-destructive/50 bg-destructive-soft/45"
                                        : itemText
                                          ? "border-brand/40 bg-card"
                                          : "border-dashed border-border bg-transparent"
                                    )}
                                  >
                                    <span className="w-5 shrink-0 text-xs font-semibold text-subtle-foreground tabular-nums">
                                      {slotIdx + 1}.
                                    </span>
                                    {itemText !== null ? (
                                      <button
                                        type="button"
                                        disabled={Boolean(sequenceResult)}
                                        onClick={() =>
                                          handleRemoveTapSlot(slotIdx)
                                        }
                                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-sm font-medium text-foreground cursor-pointer disabled:cursor-default"
                                      >
                                        <span className="break-words">
                                          {itemText}
                                        </span>
                                        {evalSlot ? (
                                          evalSlot.correct ? (
                                            <Check
                                              className="h-4 w-4 shrink-0 text-success-text"
                                              aria-hidden="true"
                                            />
                                          ) : (
                                            <span className="shrink-0 text-[11px] font-medium text-destructive-text">
                                              Expected: {evalSlot.expectedText}
                                            </span>
                                          )
                                        ) : (
                                          <X
                                            className="h-3.5 w-3.5 shrink-0 text-subtle-foreground"
                                            aria-hidden="true"
                                          />
                                        )}
                                      </button>
                                    ) : (
                                      <span
                                        aria-hidden="true"
                                        className="h-[1.5px] flex-1 rounded-full bg-border"
                                      />
                                    )}
                                  </li>
                                );
                              })}
                            </ol>

                            {!sequenceResult ? (
                              <div className="flex flex-wrap gap-2">
                                {initialSequenceOrder
                                  .filter((origIdx) => !tapPlacedSet.has(origIdx))
                                  .map((origIdx) => (
                                    <button
                                      key={origIdx}
                                      type="button"
                                      onClick={() => handleTapBankChip(origIdx)}
                                      className="inline-flex min-h-[40px] items-center rounded-full border border-brand/30 bg-brand-soft/65 px-3.5 py-1.5 text-xs sm:text-[13px] font-medium text-brand-text transition-all hover:bg-brand-soft active:scale-95 cursor-pointer"
                                    >
                                      {sequenceParts[origIdx]}
                                    </button>
                                  ))}
                              </div>
                            ) : null}
                          </>
                        )}

                        <div ref={sequenceResultRef} className="space-y-3">
                          {sequenceResult ? (
                            <div className="rounded-[14px] border border-border bg-surface-subtle/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                              <span className="font-semibold text-foreground">
                                {sequenceResult.correctCount} of{" "}
                                {sequenceResult.totalCount} in exact order (
                                {sequenceResult.accuracy}%)
                              </span>
                              {latestFeedback
                                ? ` · ${latestFeedback.recommendation}`
                                : ""}
                            </div>
                          ) : null}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              handleResetSequence(Boolean(sequenceResult))
                            }
                            className="rounded-full"
                          >
                            <RotateCcw
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            {sequenceResult ? "Shuffle & retry" : "Reset"}
                          </Button>

                          {!sequenceResult ? (
                            <Button
                              type="button"
                              onClick={handleCheckOrderedSequence}
                              disabled={
                                sequenceInputStyle === "tap" &&
                                tapPlacedSlots.some((s) => s === null)
                              }
                              className="rounded-full px-5"
                            >
                              Check order
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              className="rounded-full"
                              onClick={() => {
                                if (isGuided) {
                                  advanceGuidedStage("complete");
                                } else {
                                  goToNextItem();
                                }
                              }}
                            >
                              {isGuided
                                ? "View schedule"
                                : session.currentIndex + 1 <
                                    session.items.length
                                  ? "Next item"
                                  : "Finish session"}
                              <ArrowRight
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </Button>
                          )}
                          </div>
                        </div>
                      </>
                    ) : enumRecallMode === "assisted" ? (
                      /* ANY ORDER — OPTIONAL ASSISTED ANSWER BANK WITH DISTRACTORS */
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="brand">Assisted bank</Badge>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              Selected: {enumBankSelected.length} /{" "}
                              {sequenceParts.length}
                            </span>
                          </div>
                          <span className="text-[11px] text-subtle-foreground">
                            Counts as assisted recall
                          </span>
                        </div>

                        {!enumBankResult ? (
                          <>
                            <div className="rounded-[16px] border border-border bg-surface-subtle/40 p-4">
                              <div className="flex flex-wrap gap-2">
                                {assistedEnumBank.options.map((opt) => {
                                  const selected = enumBankSelected.includes(
                                    opt.text
                                  );
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      aria-pressed={selected}
                                      onClick={() =>
                                        handleToggleAssistedBankOption(opt.text)
                                      }
                                      className={cn(
                                        "inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs sm:text-[13px] font-medium transition-colors cursor-pointer",
                                        selected
                                          ? "border-brand bg-brand-soft text-brand-text"
                                          : "border-border bg-card text-foreground hover:border-border-strong"
                                      )}
                                    >
                                      {selected ? (
                                        <Check
                                          className="h-3.5 w-3.5 shrink-0"
                                          aria-hidden="true"
                                        />
                                      ) : null}
                                      <span className="break-words text-left">
                                        {opt.text}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleResetEnum}
                                className="rounded-full"
                              >
                                <RotateCcw
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Clear
                              </Button>
                              <Button
                                type="button"
                                onClick={handleCheckAssistedBank}
                                disabled={enumBankSelected.length === 0}
                                className="rounded-full px-5"
                              >
                                Check selection
                              </Button>
                            </div>
                          </>
                        ) : (
                          <div ref={sequenceResultRef} className="space-y-4">
                            <div className="space-y-3 rounded-[16px] border border-border bg-surface-subtle/45 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-foreground tabular-nums">
                                  Matched {enumBankResult.matchedCount} of{" "}
                                  {enumBankResult.totalCount} valid items (
                                  {enumBankResult.accuracy}%)
                                </span>
                                {enumBankResult.falsePositives.length > 0 ? (
                                  <Badge variant="highlight">
                                    {enumBankResult.falsePositives.length}{" "}
                                    distractor picked
                                  </Badge>
                                ) : null}
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {enumBankResult.matchedItems.map((m) => (
                                  <span
                                    key={`m-${m}`}
                                    className="inline-flex items-center gap-1 rounded-full border border-success/45 bg-success-soft/45 px-2.5 py-1 text-xs font-medium text-success-text"
                                  >
                                    <Check
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    {m}
                                  </span>
                                ))}
                                {enumBankResult.falsePositives.map((fp) => (
                                  <span
                                    key={`fp-${fp}`}
                                    className="inline-flex items-center gap-1 rounded-full border border-destructive/45 bg-destructive-soft/45 px-2.5 py-1 text-xs font-medium text-destructive-text"
                                  >
                                    <X className="h-3 w-3" aria-hidden="true" />
                                    {fp} (Distractor)
                                  </span>
                                ))}
                              </div>

                              {enumBankResult.missingItems.length > 0 ? (
                                <div className="space-y-1.5 border-t border-border/75 pt-2.5">
                                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                                    Missed items (
                                    {enumBankResult.missingItems.length})
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {enumBankResult.missingItems.map((miss) => (
                                      <span
                                        key={`miss-${miss}`}
                                        className="rounded-full border border-dashed border-border bg-card px-2.5 py-1 text-xs text-muted-foreground"
                                      >
                                        {miss}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ) : null}

                              {latestFeedback ? (
                                <p className="text-xs text-muted-foreground">
                                  {latestFeedback.recommendation}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={handleResetEnum}
                                  className="rounded-full"
                                >
                                  <RotateCcw
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Try again
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="rounded-full"
                                  onClick={() => {
                                    handleResetEnum();
                                    setEnumRecallMode("independent");
                                  }}
                                >
                                  Try independent recall
                                </Button>
                              </div>
                              <Button
                                type="button"
                                className="rounded-full"
                                onClick={() => {
                                  if (isGuided) {
                                    advanceGuidedStage("complete");
                                  } else {
                                    goToNextItem();
                                  }
                                }}
                              >
                                {isGuided
                                  ? "View schedule"
                                  : session.currentIndex + 1 <
                                      session.items.length
                                    ? "Next item"
                                    : "Finish session"}
                                <ArrowRight
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* ANY ORDER — GENUINE INDEPENDENT ACTIVE RECALL */
                      <div className="space-y-4">
                        {!enumResult ? (
                          <>
                            <div className="rounded-[16px] border border-border bg-surface-subtle/40 p-4 space-y-3">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-foreground tabular-nums">
                                  Entered: {enumEntries.length} /{" "}
                                  {sequenceParts.length}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={
                                    enumRevealedHints.length >=
                                    sequenceParts.length
                                  }
                                  onClick={handleRevealOneEnumHint}
                                  className="h-7 rounded-full px-2.5 text-xs text-brand-text hover:bg-brand-soft/60"
                                >
                                  <Lightbulb
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Reveal 1 hint
                                </Button>
                              </div>

                              {enumRevealedHints.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {enumRevealedHints.map((hintText) => (
                                    <span
                                      key={hintText}
                                      className="inline-flex items-center rounded-full border border-brand/30 bg-brand-soft/50 px-2.5 py-0.5 text-xs text-brand-text"
                                    >
                                      Hint: {hintText}
                                    </span>
                                  ))}
                                </div>
                              ) : null}

                              <div className="flex items-center gap-2">
                                <Input
                                  value={enumDraft}
                                  onChange={(e) => setEnumDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleAddEnumEntry();
                                    }
                                  }}
                                  placeholder="Type a recalled item and press Enter..."
                                  aria-label="Enter recalled enumeration item"
                                  className="h-10 rounded-full text-sm"
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={handleAddEnumEntry}
                                  disabled={!enumDraft.trim()}
                                  className="h-10 shrink-0 rounded-full px-4"
                                >
                                  <Plus
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                  Add
                                </Button>
                              </div>

                              {enumEntries.length > 0 ? (
                                <ul className="space-y-1.5 pt-1">
                                  {enumEntries.map((entry, idx) => (
                                    <li
                                      key={`${entry}-${idx}`}
                                      className="flex items-center justify-between gap-2 rounded-[12px] border border-border bg-card px-3 py-2 text-sm text-foreground"
                                    >
                                      <span className="min-w-0 flex-1 break-words">
                                        {entry}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEnumEntries((prev) =>
                                            prev.filter((_, i) => i !== idx)
                                          )
                                        }
                                        aria-label={`Remove ${entry}`}
                                        className="rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground cursor-pointer"
                                      >
                                        <X
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="text-xs text-subtle-foreground">
                                  Enter each item from memory — order does not
                                  matter, and duplicates are flagged
                                  automatically.
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleResetEnum}
                                className="rounded-full"
                              >
                                <RotateCcw
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Reset
                              </Button>
                              <Button
                                type="button"
                                onClick={handleCheckEnumRecall}
                                disabled={enumEntries.length === 0}
                                className="rounded-full px-5"
                              >
                                Check items
                              </Button>
                            </div>
                          </>
                        ) : (
                          <div ref={sequenceResultRef} className="space-y-4">
                            <div className="space-y-3 rounded-[16px] border border-border bg-surface-subtle/45 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-foreground tabular-nums">
                                  Recalled {enumResult.matchedCount} of{" "}
                                  {enumResult.totalCount} items (
                                  {enumResult.accuracy}%)
                                </span>
                                {enumResult.duplicateCount > 0 ? (
                                  <Badge variant="highlight">
                                    {enumResult.duplicateCount} duplicate
                                  </Badge>
                                ) : null}
                              </div>

                              <ul className="space-y-1.5">
                                {enumResult.entries.map((entry, idx) => (
                                  <li
                                    key={`${entry.raw}-${idx}`}
                                    className={cn(
                                      "flex items-center justify-between gap-2 rounded-[12px] border px-3 py-2 text-sm",
                                      entry.status === "matched"
                                        ? "border-success/45 bg-success-soft/45 text-foreground"
                                        : entry.status === "duplicate"
                                          ? "border-highlight/45 bg-highlight-soft/45 text-foreground"
                                          : "border-destructive/45 bg-destructive-soft/45 text-foreground"
                                    )}
                                  >
                                    <span className="min-w-0 flex-1 break-words">
                                      {entry.raw}
                                    </span>
                                    <span
                                      className={cn(
                                        "shrink-0 text-[11px] font-medium",
                                        entry.status === "matched"
                                          ? "text-success-text"
                                          : entry.status === "duplicate"
                                            ? "text-highlight-text"
                                            : "text-destructive-text"
                                      )}
                                    >
                                      {entry.status === "matched"
                                        ? "Matched"
                                        : entry.status === "duplicate"
                                          ? "Duplicate"
                                          : "Not in list"}
                                    </span>
                                  </li>
                                ))}
                              </ul>

                              {enumResult.missingItems.length > 0 ? (
                                <div className="space-y-1.5 border-t border-border/75 pt-3">
                                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                                    Missed items (
                                    {enumResult.missingItems.length})
                                  </p>
                                  <ul className="space-y-1">
                                    {enumResult.missingItems.map((missed) => (
                                      <li
                                        key={missed}
                                        className="rounded-[10px] border border-dashed border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground"
                                      >
                                        {missed}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}

                              {latestFeedback ? (
                                <p className="text-xs text-muted-foreground">
                                  {latestFeedback.recommendation}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleResetEnum}
                                className="rounded-full"
                              >
                                <RotateCcw
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Try again
                              </Button>
                              <Button
                                type="button"
                                className="rounded-full"
                                onClick={() => {
                                  if (isGuided) {
                                    advanceGuidedStage("complete");
                                  } else {
                                    goToNextItem();
                                  }
                                }}
                              >
                                {isGuided
                                  ? "View schedule"
                                  : session.currentIndex + 1 <
                                      session.items.length
                                    ? "Next item"
                                    : "Finish session"}
                                <ArrowRight
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Collapsible Supplementary Explanation (strictly post-reveal / post-evaluation) */}
            {showPostRevealExplanation && currentItem.explanation ? (
              <div className="border-t border-border/75 pt-3.5">
                <button
                  type="button"
                  aria-expanded={explanationOpen}
                  onClick={() => {
                    playSound("navTap");
                    setExplanationOpen((open) => !open);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[13px] border border-border/80 bg-surface-subtle/45 px-3.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-2">
                    <BookOpen
                      className="h-3.5 w-3.5 shrink-0 text-brand-text"
                      aria-hidden="true"
                    />
                    <span>Explanation</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <span>{explanationOpen ? "Hide" : "Show"}</span>
                    {explanationOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>
                {explanationOpen ? (
                  <div className="mt-2 rounded-[14px] border border-border/70 bg-card px-4 py-3 text-xs sm:text-[13.5px] leading-relaxed text-foreground/90 space-y-1.5">
                    <p className="whitespace-pre-wrap">
                      {currentItem.explanation}
                    </p>
                    {currentItem.sourceReference ? (
                      <p className="pt-1 text-[11px] text-subtle-foreground">
                        Source: {currentItem.sourceReference}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Bottom Item Navigation */}
        {session.items.length > 1 ? (
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={session.currentIndex === 0}
              onClick={goToPreviousItem}
              className="rounded-full text-xs text-muted-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={goToNextItem}
              className="rounded-full text-xs text-muted-foreground"
            >
              {session.currentIndex + 1 < session.items.length
                ? "Skip to next"
                : "End session"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>

      {/* COMPACT OPTIONS SHEET (PROGRESSIVE DISCLOSURE — ZERO MAIN-STAGE CLUTTER) */}
      <AdaptiveSheet
        open={optionsOpen}
        onOpenChange={setOptionsOpen}
        title="Memorize options"
        description="Fine-tune word masking, adaptive clues, and guided flow preferences."
        size="md"
        footer={
          <ModalActionFooter layout="single">
            <Button type="button" onClick={() => setOptionsOpen(false)}>
              Done
            </Button>
          </ModalActionFooter>
        }
      >
        <div className="space-y-5">
          {/* Memorization Content Scope selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                Memorization content
              </p>
              {!hasItemExplanation ? (
                <span className="text-[11px] text-subtle-foreground">
                  No explanation on this item
                </span>
              ) : null}
            </div>
            <div className="space-y-2">
              {CONTENT_SCOPE_OPTIONS.map((opt) => {
                const isAvailable =
                  opt.id === "answer_only" || hasItemExplanation;
                const active = effectiveContentScope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!isAvailable}
                    aria-pressed={active}
                    onClick={() => handleSelectContentScope(opt.id)}
                    className={cn(
                      "flex w-full items-start justify-between gap-3 rounded-[14px] border p-3 text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
                      active
                        ? "border-brand bg-brand-soft/45"
                        : "border-border bg-card hover:bg-surface-subtle/60"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-semibold text-foreground">
                          {opt.label}
                        </p>
                        {opt.defaultTag ? (
                          <span className="rounded-full bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            Default
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                        {opt.description}
                      </p>
                    </div>
                    {active ? (
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Masking strategy selector */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
              Word masking strategy
            </p>
            <div className="space-y-2">
              {MASK_STRATEGY_OPTIONS.map((opt) => {
                const active = maskStrategy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectMaskStrategy(opt.id)}
                    className={cn(
                      "flex w-full items-start justify-between gap-3 rounded-[14px] border p-3 text-left transition-colors cursor-pointer",
                      active
                        ? "border-brand bg-brand-soft/45"
                        : "border-border bg-card hover:bg-surface-subtle/60"
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">
                        {opt.label}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                        {opt.description}
                      </p>
                    </div>
                    {active ? (
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Adaptive Switches */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
              Adaptive mechanics
            </p>
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/35 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">
                  Smart Shuffle
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Vary hidden-word positions on each percentage change.
                </p>
              </div>
              <Switch
                checked={smartShuffle}
                onCheckedChange={handleToggleSmartShuffle}
                aria-label="Smart Shuffle"
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/35 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">
                  Adaptive First Letter clues
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Automatically reduce clues as recall accuracy improves.
                </p>
              </div>
              <Switch
                checked={adaptiveFirstLetter}
                onCheckedChange={handleToggleAdaptiveFirstLetter}
                aria-label="Adaptive First Letter clues"
              />
            </div>

            {isGuided ? (
              <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/35 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">
                    Guided adaptive step-back
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Suggest stepping back to 50% when 75% requires heavy hints.
                  </p>
                </div>
                <Switch
                  checked={guidedAutoAdjust}
                  onCheckedChange={handleToggleGuidedAutoAdjust}
                  aria-label="Guided adaptive step-back"
                />
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/35 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">
                  Smart auto-scroll
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Bring recall results, rating controls, and next items into view.
                </p>
              </div>
              <Switch
                checked={smartAutoScrollEnabled}
                onCheckedChange={(checked) => {
                  playSound("navTap");
                  setQuizPreferences(userId, {
                    ...study.quizPreferences,
                    smartAutoScroll: checked,
                  });
                }}
                aria-label="Smart auto-scroll"
              />
            </div>
          </div>

          {/* Custom Priority Keywords */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
              Priority keywords ({editableKeywords.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {editableKeywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand-soft/60 px-2.5 py-0.5 text-xs font-medium text-brand-text"
                >
                  {kw}
                  <button
                    type="button"
                    onClick={() =>
                      setEditableKeywords((prev) =>
                        prev.filter((k) => k !== kw)
                      )
                    }
                    aria-label={`Remove keyword ${kw}`}
                    className="rounded-full p-0.5 hover:bg-brand/20 cursor-pointer"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                value={newKeywordDraft}
                onChange={(e) => setNewKeywordDraft(e.target.value)}
                placeholder="Add custom keyword..."
                className="h-9 text-xs"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddEditableKeyword();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 text-xs"
                onClick={handleAddEditableKeyword}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </Button>
            </div>
          </div>

          {/* Escape hatch out of Guided mode */}
          {isGuided ? (
            <div className="border-t border-border/75 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full rounded-full"
                onClick={() => {
                  const targetFreeMode =
                    compatibility?.recommendedMode ?? "type_memory";
                  setPreferredMode(targetFreeMode);
                  setOptionsOpen(false);
                  onUpdateSession({
                    ...session,
                    config: { ...session.config, mode: targetFreeMode },
                    updatedAt: Date.now(),
                  });
                }}
              >
                Switch to free mode (pick any mode manually)
              </Button>
            </div>
          ) : null}
        </div>
      </AdaptiveSheet>
    </div>
  );
}
