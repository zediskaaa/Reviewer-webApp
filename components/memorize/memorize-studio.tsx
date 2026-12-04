"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Keyboard,
  Lightbulb,
  ListOrdered,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Type,
  X,
} from "lucide-react";
import { MemorizeIcon } from "@/components/icons/folion-icons";
import { SequenceSortableList } from "@/components/memorize/sequence-sortable-list";
import { useSuppressFloatingDock } from "@/components/providers/workspace-provider";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { tokenizeMemorizeText, type MemorizeToken } from "@/lib/memorize/tokenizer";
import {
  PROGRESSIVE_LEVELS,
  computeHiddenWordIndices,
  getNextProgressiveLevel,
} from "@/lib/memorize/progressive";
import {
  buildFirstLetterTokens,
  type FirstLetterDisplayToken,
} from "@/lib/memorize/first-letter";
import {
  evaluateTypeFromMemory,
  type TypeMemoryEvaluationResult,
} from "@/lib/memorize/comparison";
import {
  buildShuffledSequenceOrder,
  evaluateSequenceOrder,
  evaluateUnorderedEnumerationRecall,
  type SequenceEvaluationResult,
  type UnorderedEnumerationEvaluationResult,
} from "@/lib/memorize/sequence";
import {
  formatNextReviewLabel,
  resolveEffectiveHideLevel,
} from "@/lib/memorize/scheduler";
import { recordMemorizeItemOutcome } from "@/lib/storage/local-store";
import { playSound } from "@/lib/audio/sound-engine";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SoundMuteToggle } from "@/components/ui/sound-mute-toggle";
import { cn } from "@/lib/utils";
import {
  MEMORIZE_STATE_LABELS,
  type FirstLetterClueLevel,
  type GuidedStage,
  type MemorizeConcreteMode,
  type MemorizeItem,
  type MemorizeProgressRecord,
  type MemorizeRecallOutcome,
  type MemorizeSession,
  type ProgressiveHideLevel,
  type TypeCheckMethod,
} from "@/types/memorize";

interface SessionItemResult {
  itemId: string;
  title: string;
  accuracy: number;
  hintsUsed: number;
  wasIndependent: boolean;
  record: MemorizeProgressRecord;
  recommendation: string;
}

export interface MemorizeStudioProps {
  userId: string;
  session: MemorizeSession;
  progressMap: Record<string, MemorizeProgressRecord>;
  onUpdateSession: (next: MemorizeSession | null) => void;
  onExit: () => void;
  onPracticeAgain: (items: MemorizeItem[]) => void;
  onOpenNewSession: () => void;
}

const GUIDED_STEPS: Array<{ id: GuidedStage; num: string; label: string }> = [
  { id: "study", num: "01", label: "Study" },
  { id: "progressive", num: "02", label: "Hide" },
  { id: "first_letter", num: "03", label: "Letters" },
  { id: "type_memory", num: "04", label: "Recall" },
  { id: "complete", num: "05", label: "Review" },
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

function deriveSequenceParts(item: MemorizeItem): string[] {
  if (item.sequenceItems && item.sequenceItems.length >= 2) {
    return item.sequenceItems;
  }
  const lines = item.text
    .split(/\r?\n/)
    .map((l) => l.replace(/^(?:\d+[.)]\s+|[-*•]\s+)/, "").trim())
    .filter((l) => l.length > 0 && !/^\|?(?:\s*:?-{2,}:?\s*\|?)+$/.test(l));
  if (lines.length >= 2) return lines;
  const sentences = item.text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
  return sentences.length >= 2 ? sentences : [];
}

/**
 * Splits a token stream into paragraph groups on double-newlines (`\n\n`)
 * so paragraph boundaries render with natural document rhythm while single
 * line breaks remain intact inside each paragraph.
 */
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

export function MemorizeStudio({
  userId,
  session,
  progressMap,
  onUpdateSession,
  onExit,
  onPracticeAgain,
  onOpenNewSession,
}: MemorizeStudioProps) {
  const [focusMode, setFocusMode] = React.useState(false);
  const [finished, setFinished] = React.useState(false);
  const [sessionResults, setSessionResults] = React.useState<
    SessionItemResult[]
  >([]);

  const currentItem = session.items[session.currentIndex] ?? session.items[0];
  const itemProgress = currentItem ? progressMap[currentItem.id] : undefined;
  const isGuided = session.config.mode === "guided";

  const [overrideMode, setOverrideMode] =
    React.useState<MemorizeConcreteMode | null>(null);

  const effectiveMode: MemorizeConcreteMode = React.useMemo(() => {
    if (isGuided) {
      if (session.guidedStage === "first_letter") return "first_letter";
      if (session.guidedStage === "type_memory") {
        return currentItem?.sequenceItems &&
          currentItem.sequenceItems.length >= 2
          ? "sequence"
          : "type_memory";
      }
      return "progressive";
    }
    if (overrideMode) return overrideMode;
    return session.config.mode === "guided"
      ? "progressive"
      : session.config.mode;
  }, [
    isGuided,
    session.guidedStage,
    session.config.mode,
    overrideMode,
    currentItem,
  ]);

  // Progressive hiding state
  const [hideLevel, setHideLevel] = React.useState<ProgressiveHideLevel>(() =>
    resolveEffectiveHideLevel(session.config, itemProgress)
  );
  const [revealedWordHints, setRevealedWordHints] = React.useState<Set<number>>(
    () => new Set()
  );
  const [revealAll, setRevealAll] = React.useState(false);
  const [usedRevealAll, setUsedRevealAll] = React.useState(false);
  const [hintsUsed, setHintsUsed] = React.useState(0);

  // First letter state
  const [clueLevel, setClueLevel] = React.useState<FirstLetterClueLevel>(
    session.config.firstLetterClueLevel
  );
  const [firstLetterHints, setFirstLetterHints] = React.useState<Set<number>>(
    () => new Set()
  );

  // Type from memory state
  const [typePhase, setTypePhase] = React.useState<
    "study" | "recall" | "result"
  >("study");
  const [typedInput, setTypedInput] = React.useState("");
  const [typeCheckMethod, setTypeCheckMethod] = React.useState<TypeCheckMethod>(
    session.config.checking.method
  );
  const [editableKeywords, setEditableKeywords] = React.useState<string[]>([]);
  const [newKeywordDraft, setNewKeywordDraft] = React.useState("");
  const [peekOriginal, setPeekOriginal] = React.useState(false);
  const [usedPeek, setUsedPeek] = React.useState(false);
  const [typeResult, setTypeResult] =
    React.useState<TypeMemoryEvaluationResult | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  // Sequence state (Drag-to-sort + optional Tap-in-order + Active Any-order recall)
  const sequenceParts = React.useMemo(
    () => (currentItem ? deriveSequenceParts(currentItem) : []),
    [currentItem]
  );
  const [orderRequired, setOrderRequired] = React.useState<boolean>(
    currentItem?.orderRequired !== false
  );
  const [sequenceInputStyle, setSequenceInputStyle] = React.useState<
    "drag" | "tap"
  >("drag");
  const [initialSequenceOrder, setInitialSequenceOrder] = React.useState<
    number[]
  >(() =>
    buildShuffledSequenceOrder(
      sequenceParts.length,
      createSeededRandom(
        `${currentItem?.contentHash ?? "init"}:${session.currentIndex}`
      )
    )
  );
  const [sequenceOrder, setSequenceOrder] = React.useState<number[]>(
    () => initialSequenceOrder
  );
  const [tapPlacedSlots, setTapPlacedSlots] = React.useState<
    Array<number | null>
  >(() => new Array<number | null>(sequenceParts.length).fill(null));
  const [sequenceResult, setSequenceResult] =
    React.useState<SequenceEvaluationResult | null>(null);

  // Any-order (Unordered Enumeration) active recall state
  const [enumEntries, setEnumEntries] = React.useState<string[]>([]);
  const [enumDraft, setEnumDraft] = React.useState("");
  const [enumRevealedHints, setEnumRevealedHints] = React.useState<string[]>(
    []
  );
  const [enumResult, setEnumResult] =
    React.useState<UnorderedEnumerationEvaluationResult | null>(null);

  const [latestFeedback, setLatestFeedback] = React.useState<{
    recommendation: string;
    nextReviewLabel: string;
    stateLabel: string;
  } | null>(null);

  useSuppressFloatingDock(focusMode);
  useBackNavigationLayer(focusMode, () => {
    setFocusMode(false);
    return "close";
  });

  // Reset per-item interactive state purely when active item, mode, or guided stage transitions
  const currentItemId = currentItem?.id ?? "";
  const currentIndex = session.currentIndex;
  const stageResetKey = `${currentItemId}|${currentIndex}|${effectiveMode}|${isGuided ? session.guidedStage : "free"}`;
  const [appliedStageKey, setAppliedStageKey] = React.useState(stageResetKey);

  if (stageResetKey !== appliedStageKey && currentItem) {
    setAppliedStageKey(stageResetKey);
    const rec = progressMap[currentItem.id];
    const startLevel = isGuided
      ? session.guidedStage === "study"
        ? 0
        : 25
      : resolveEffectiveHideLevel(session.config, rec);

    setHideLevel(startLevel);
    setRevealedWordHints(new Set());
    setRevealAll(false);
    setUsedRevealAll(false);
    setHintsUsed(0);

    setClueLevel(session.config.firstLetterClueLevel);
    setFirstLetterHints(new Set());

    setTypePhase(
      isGuided && session.guidedStage === "type_memory" ? "recall" : "study"
    );
    setTypedInput("");
    setTypeCheckMethod(session.config.checking.method);
    setEditableKeywords(
      session.config.checking.customKeywords?.length
        ? session.config.checking.customKeywords
        : currentItem.keywords
    );
    setNewKeywordDraft("");
    setPeekOriginal(false);
    setUsedPeek(false);
    setTypeResult(null);

    const parts = deriveSequenceParts(currentItem);
    const nextShuffled = buildShuffledSequenceOrder(
      parts.length,
      createSeededRandom(
        `${currentItem.contentHash}:${currentIndex}:${stageResetKey}`
      )
    );
    setOrderRequired(currentItem.orderRequired !== false);
    setSequenceInputStyle("drag");
    setInitialSequenceOrder(nextShuffled);
    setSequenceOrder(nextShuffled);
    setTapPlacedSlots(new Array<number | null>(parts.length).fill(null));
    setSequenceResult(null);

    setEnumEntries([]);
    setEnumDraft("");
    setEnumRevealedHints([]);
    setEnumResult(null);
    setLatestFeedback(null);
  }

  const tokens = React.useMemo(
    () => (currentItem ? tokenizeMemorizeText(currentItem.text) : []),
    [currentItem]
  );

  const progressiveParagraphs = React.useMemo(
    () =>
      splitTokensIntoParagraphs<MemorizeToken>(tokens, (tok) =>
        tok.kind === "newline" ? tok.raw : null
      ),
    [tokens]
  );

  const hiddenWordIndices = React.useMemo(
    () =>
      currentItem
        ? computeHiddenWordIndices(
            tokens,
            hideLevel,
            currentItem.contentHash,
            session.config.keywordPriorityHiding
          )
        : new Set<number>(),
    [tokens, hideLevel, currentItem, session.config.keywordPriorityHiding]
  );

  // Ordered rank for subtle coordinated wave reveal on Progressive "Reveal all"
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
    () => buildFirstLetterTokens(tokens, clueLevel),
    [tokens, clueLevel]
  );

  const firstLetterParagraphs = React.useMemo(
    () =>
      splitTokensIntoParagraphs<FirstLetterDisplayToken>(
        firstLetterTokens,
        (entry) => (entry.token.kind === "newline" ? entry.token.raw : null)
      ),
    [firstLetterTokens]
  );

  // Ordered rank for coordinated smooth left-to-right wave reveal on First Letter "Reveal original text"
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

  const advanceGuidedStage = React.useCallback(
    (stage: GuidedStage) => {
      if (stage !== session.guidedStage) {
        playSound("memorizeDifficultyStep");
      }
      onUpdateSession({
        ...session,
        guidedStage: stage,
        updatedAt: Date.now(),
      });
    },
    [onUpdateSession, session]
  );

  if (!currentItem) {
    return null;
  }

  const recordOutcomeAndAdvance = (
    outcome: MemorizeRecallOutcome,
    advanceImmediately: boolean
  ) => {
    const res = recordMemorizeItemOutcome(userId, currentItem, outcome);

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

    setSessionResults((prev) => {
      const withoutPrev = prev.filter((r) => r.itemId !== currentItem.id);
      return [
        ...withoutPrev,
        {
          itemId: currentItem.id,
          title: currentItem.title,
          accuracy: outcome.accuracy,
          hintsUsed: outcome.hintsUsed,
          wasIndependent: outcome.wasIndependent && !outcome.wasPassiveReveal,
          record: res.record,
          recommendation: res.nextRecommendedAction,
        },
      ];
    });

    setLatestFeedback({
      recommendation: res.nextRecommendedAction,
      nextReviewLabel: formatNextReviewLabel(res.record.nextReviewAt),
      stateLabel: MEMORIZE_STATE_LABELS[res.record.state],
    });

    const nextCompleted = session.completedItemIds.includes(currentItem.id)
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
          updatedAt: Date.now(),
        });
      }
    } else {
      onUpdateSession({
        ...session,
        items: nextItems,
        completedItemIds: nextCompleted,
        requeueCounts: nextRequeueCounts,
        guidedStage: isGuided ? "complete" : session.guidedStage,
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
      updatedAt: Date.now(),
    });
  };

  // Progressive Hiding handlers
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
    setRevealedWordHints(new Set());
    setRevealAll(false);
    setUsedRevealAll(false);
    setHintsUsed(0);
    setHideLevel(
      isGuided ? 25 : resolveEffectiveHideLevel(session.config, itemProgress)
    );
  };

  const handleNextProgressiveLevel = () => {
    const next = getNextProgressiveLevel(hideLevel);
    if (next !== null) {
      playSound("memorizeDifficultyStep");
      setHideLevel(next);
      setRevealedWordHints(new Set());
      setRevealAll(false);
      if (isGuided && hideLevel >= 75) {
        advanceGuidedStage("first_letter");
      }
    }
  };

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

  // Type from memory handlers
  const handleStartTyping = () => {
    playSound("navTap");
    setTypePhase("recall");
    setTypeResult(null);
    setPeekOriginal(false);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleCheckTypedAnswer = () => {
    if (!typedInput.trim()) return;
    const evaluation = evaluateTypeFromMemory(currentItem.text, typedInput, {
      ...session.config.checking,
      method: typeCheckMethod,
      customKeywords:
        typeCheckMethod === "keywords" ? editableKeywords : undefined,
    });
    setTypeResult(evaluation);
    setTypePhase("result");

    const effectiveHints = hintsUsed + (usedPeek ? 1 : 0);
    recordOutcomeAndAdvance(
      {
        mode: "type_memory",
        accuracy: evaluation.accuracy,
        hintsUsed: effectiveHints,
        wasIndependent: !usedPeek && effectiveHints === 0 && evaluation.passed,
        wasPassiveReveal: false,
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

  // Sequence handlers (Order required: Drag-to-sort + Tap-in-order)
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
    setSequenceResult(null);
    setLatestFeedback(null);
    if (reshuffle) {
      const fresh = buildShuffledSequenceOrder(sequenceParts.length);
      setInitialSequenceOrder(fresh);
      setSequenceOrder(fresh);
      setTapPlacedSlots(new Array<number | null>(sequenceParts.length).fill(null));
    } else if (sequenceInputStyle === "tap") {
      setTapPlacedSlots(new Array<number | null>(sequenceParts.length).fill(null));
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
      },
      false
    );
  };

  // Sequence handlers (Any order: Active Unordered Enumeration Recall)
  const handleAddEnumEntry = () => {
    const cleaned = enumDraft.trim();
    if (!cleaned || enumResult) return;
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
    setEnumRevealedHints((prev) => [...prev, nextHint]);
    setHintsUsed((h) => h + 1);
  };

  const handleResetEnum = () => {
    setEnumEntries([]);
    setEnumDraft("");
    setEnumRevealedHints([]);
    setEnumResult(null);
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
      },
      false
    );
  };

  // ============================================================================
  // SESSION COMPLETION SUMMARY VIEW
  // ============================================================================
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
      <div className="mx-auto max-w-2xl space-y-5">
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
                          {res.accuracy}% recall · Next:{" "}
                          {formatNextReviewLabel(res.record.nextReviewAt)}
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

  // ============================================================================
  // ACTIVE MEMORIZATION STUDIO
  // ============================================================================
  const eyebrow =
    [currentItem.subjectName, currentItem.topicName, currentItem.reviewerTitle]
      .filter(Boolean)
      .slice(0, 2)
      .join(" · ") ||
    (currentItem.sourceKind === "manual" ? "MANUAL MATERIAL" : "SELECTED NOTE");

  // Only show the progress bar on multi-item sessions where it communicates
  // genuine session completion rather than duplicating a static 1 / 1 counter.
  const showSessionProgress = session.items.length > 1;
  const completedRatio = Math.round(
    (session.completedItemIds.length / Math.max(1, session.items.length)) * 100
  );

  return (
    <div
      className={cn(
        focusMode
          ? "fixed inset-0 z-40 overflow-y-auto bg-background px-3.5 py-4 sm:px-6 sm:py-6"
          : "mx-auto w-full max-w-3xl"
      )}
    >
      <div className={cn("flex flex-col gap-3.5", focusMode && "mx-auto max-w-3xl")}>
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

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="rounded-full border border-border bg-surface-subtle/60 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
              {session.currentIndex + 1} / {session.items.length}
            </span>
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

        {/* Multi-Item Session Completion Bar (omitted on single-item sessions to avoid clutter) */}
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

        {/* Guided Learning Flow Stepper OR Free Mode Tabs — clearly separated from both header and main card */}
        {isGuided ? (
          <nav
            aria-label="Guided memorization stages"
            className="grid grid-cols-5 gap-2"
          >
            {GUIDED_STEPS.map((step, idx) => {
              const currentStepIdx = GUIDED_STEPS.findIndex(
                (s) => s.id === session.guidedStage
              );
              const isCurrent = step.id === session.guidedStage;
              const isPast = idx < currentStepIdx;
              return (
                <button
                  key={step.id}
                  type="button"
                  disabled={step.id === "complete" && !latestFeedback}
                  onClick={() => advanceGuidedStage(step.id)}
                  className={cn(
                    "flex flex-col items-center rounded-[13px] border px-1.5 py-2 text-center transition-colors cursor-pointer disabled:cursor-default",
                    isCurrent
                      ? "border-brand bg-brand-soft/65 text-brand-text"
                      : isPast
                        ? "border-border bg-surface-subtle/65 text-foreground"
                        : "border-border/70 bg-card text-subtle-foreground"
                  )}
                >
                  <span className="text-[10px] font-semibold tabular-nums opacity-75">
                    {step.num}
                  </span>
                  <span className="text-[11px] font-medium truncate max-w-full">
                    {step.label}
                  </span>
                </button>
              );
            })}
          </nav>
        ) : (
          <div
            role="tablist"
            aria-label="Memorization mode"
            className="grid grid-cols-4 gap-2"
          >
            {CONCRETE_MODES.map((m) => {
              const Icon = m.icon;
              const active = effectiveMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (effectiveMode !== m.id) {
                      playSound("navTap");
                      setOverrideMode(m.id);
                    }
                  }}
                  className={cn(
                    "flex min-h-[42px] items-center justify-center gap-1.5 rounded-[13px] border px-2 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-brand bg-brand-soft/65 text-brand-text shadow-2xs"
                      : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{m.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* MAIN LEARNING CARD — clear visual breathing room from controls above */}
        <Card className="mt-0.5 overflow-hidden">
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
            {isGuided && session.guidedStage === "study" ? (
              <div className="space-y-4">
                <div className="rounded-[18px] border border-border bg-surface-subtle/45 p-4 sm:p-6">
                  <p className="whitespace-pre-wrap text-[15.5px] sm:text-[16.5px] leading-[1.85] text-foreground">
                    {currentItem.text}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Read carefully and note key terms before moving to Progressive
                  word hiding.
                </p>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={() => advanceGuidedStage("progressive")}
                  >
                    Start hiding words
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : isGuided &&
              session.guidedStage === "complete" &&
              latestFeedback ? (
              <div className="space-y-4">
                <div className="rounded-[18px] border border-brand/25 bg-brand-soft/45 p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">
                      Spaced review scheduled
                    </p>
                    <Badge variant="brand">{latestFeedback.stateLabel}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {latestFeedback.recommendation}
                  </p>
                  <p className="mt-2 text-xs font-medium text-brand-text">
                    Next review: {latestFeedback.nextReviewLabel}
                  </p>
                </div>
                <div className="flex justify-end">
                  <Button type="button" onClick={goToNextItem}>
                    {session.currentIndex + 1 < session.items.length
                      ? "Next item"
                      : "Finish session"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : effectiveMode === "progressive" ? (
              /* ============================================================
                 MODE 1: PROGRESSIVE WORD HIDING (ZERO-SHIFT, BREATHABLE LINES)
                 ============================================================ */
              <div className="space-y-5">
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
                              className="folio-mem-mask focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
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
                      : "Tap any hidden word if you need a hint."}
                  </p>
                </div>

                {/* Hidden Words Level Bar */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-muted-foreground">
                      Hidden words
                      {session.config.difficulty === "adaptive" ? (
                        <span className="ml-1.5 text-[11px] text-brand-text">
                          · Adaptive
                        </span>
                      ) : null}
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
                          onClick={() => {
                            if (lvl > hideLevel) {
                              playSound("memorizeDifficultyStep");
                            } else if (lvl < hideLevel) {
                              playSound("memorizeConceal");
                            }
                            setHideLevel(lvl);
                            setRevealedWordHints(new Set());
                            setRevealAll(false);
                          }}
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
                </div>

                {usedRevealAll ? (
                  <p className="rounded-[12px] border border-border bg-surface-subtle/60 px-3 py-2 text-xs text-muted-foreground">
                    Full reveal is great for reviewing, but does not count as
                    independent recall. Hide words again to test your memory.
                  </p>
                ) : null}

                {/* Progressive Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleToggleRevealAll}
                      className="rounded-full"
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
                      variant="ghost"
                      size="iconSm"
                      onClick={handleResetProgressive}
                      aria-label="Reset progressive hiding"
                      title="Reset"
                      className="h-9 w-9 rounded-full text-muted-foreground"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>

                  {isGuided ? (
                    <Button
                      type="button"
                      onClick={() => {
                        if (hideLevel < 75) {
                          handleNextProgressiveLevel();
                        } else {
                          advanceGuidedStage("first_letter");
                        }
                      }}
                    >
                      {hideLevel < 75
                        ? "Next level"
                        : "Continue to First letter"}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : hideLevel < 100 ? (
                    <Button type="button" onClick={handleNextProgressiveLevel}>
                      Next level
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setOverrideMode("type_memory")}
                      >
                        <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                        Type to verify
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          recordOutcomeAndAdvance(
                            {
                              mode: "progressive",
                              accuracy: 50,
                              hintsUsed: Math.max(1, hintsUsed),
                              wasIndependent: false,
                              wasPassiveReveal: false,
                              hideLevel,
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
                  <span className="text-xs font-medium text-muted-foreground">
                    Clue density
                  </span>
                  <div className="inline-flex rounded-full border border-border bg-surface-subtle/50 p-0.5">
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
                        onClick={() => {
                          setClueLevel(opt.id);
                          setFirstLetterHints(new Set());
                        }}
                        className={cn(
                          "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                          clueLevel === opt.id
                            ? "bg-card text-foreground shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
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
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      onClick={() => advanceGuidedStage("type_memory")}
                    >
                      Continue to active recall
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={() =>
                        recordOutcomeAndAdvance(
                          {
                            mode: "first_letter",
                            accuracy: 45,
                            hintsUsed: Math.max(1, hintsUsed),
                            wasIndependent: false,
                            wasPassiveReveal: false,
                          },
                          true
                        )
                      }
                    >
                      Missed
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={() =>
                        recordOutcomeAndAdvance(
                          {
                            mode: "first_letter",
                            accuracy: 85,
                            hintsUsed: Math.max(1, hintsUsed),
                            wasIndependent: false,
                            wasPassiveReveal: usedRevealAll,
                          },
                          true
                        )
                      }
                    >
                      Needed hints
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-full"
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
                          },
                          true
                        )
                      }
                    >
                      Recalled cleanly
                    </Button>
                  </div>
                )}
              </div>
            ) : effectiveMode === "type_memory" ? (
              /* ============================================================
                 MODE 3: TYPE FROM MEMORY (WORD-ALIGNED DIFF & KEYWORDS)
                 ============================================================ */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-full border border-border bg-surface-subtle/50 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTypeCheckMethod("exact");
                        setTypeResult(null);
                      }}
                      className={cn(
                        "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                        typeCheckMethod === "exact"
                          ? "bg-card text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Exact wording
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTypeCheckMethod("keywords");
                        setTypeResult(null);
                      }}
                      className={cn(
                        "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                        typeCheckMethod === "keywords"
                          ? "bg-card text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Keywords only
                    </button>
                  </div>

                  <span className="text-xs font-medium text-subtle-foreground">
                    {typePhase === "study"
                      ? "Study"
                      : typePhase === "recall"
                        ? "Type recall"
                        : "Result"}
                  </span>
                </div>

                {typeCheckMethod === "keywords" && typePhase !== "result" ? (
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
                        {currentItem.text}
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
                  <div className="space-y-3">
                    {peekOriginal ? (
                      <div className="rounded-[14px] border border-brand/30 bg-brand-soft/35 p-3.5 text-xs leading-relaxed text-foreground">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-brand-text">
                          Original text (counts as assisted)
                        </p>
                        <p className="whitespace-pre-wrap">
                          {currentItem.text}
                        </p>
                      </div>
                    ) : null}

                    <textarea
                      ref={textareaRef}
                      rows={5}
                      value={typedInput}
                      onChange={(e) => setTypedInput(e.target.value)}
                      onFocus={(e) => {
                        e.currentTarget.scrollIntoView({
                          block: "nearest",
                          behavior: "smooth",
                        });
                      }}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                          e.preventDefault();
                          handleCheckTypedAnswer();
                        }
                      }}
                      placeholder={
                        typeCheckMethod === "keywords"
                          ? "Write what you remember, making sure to include the required key terms..."
                          : "Type what you remember from memory..."
                      }
                      aria-label="Type your recalled answer"
                      className="w-full rounded-[16px] border border-border bg-background px-4 py-3 text-[15px] leading-relaxed text-foreground placeholder:text-subtle-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />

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
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {peekOriginal ? "Hide original" : "Peek original"}
                      </Button>

                      <Button
                        type="button"
                        onClick={handleCheckTypedAnswer}
                        disabled={!typedInput.trim()}
                        className="rounded-full px-5"
                      >
                        Check answer
                      </Button>
                    </div>
                  </div>
                ) : typeResult ? (
                  <div className="space-y-4">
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
                          {typeResult.correctCount}/{typeResult.totalExpected}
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
                                <Check className="h-3 w-3" aria-hidden="true" />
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

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-full"
                        onClick={() => {
                          setTypedInput("");
                          setTypeResult(null);
                          setPeekOriginal(false);
                          setUsedPeek(false);
                          setTypePhase("recall");
                          window.requestAnimationFrame(() =>
                            textareaRef.current?.focus()
                          );
                        }}
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Retry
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
                          : session.currentIndex + 1 < session.items.length
                            ? "Next item"
                            : "Finish session"}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              /* ============================================================
                 MODE 4: SEQUENCE MEMORIZATION
                 - Order required: Premium Pointer + FLIP Drag-to-Sort (or Tap-in-order)
                 - Any order: Genuine active enumeration recall (never auto-passes!)
                 ============================================================ */
              <div className="space-y-4">
                {sequenceParts.length < 2 ? (
                  <div className="space-y-3 rounded-[16px] border border-dashed border-border p-5 text-center">
                    <p className="text-sm font-medium text-foreground">
                      This item is a single passage rather than a multi-step
                      list.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Switch to Progressive Hiding or Type from Memory to study
                      this text cleanly.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full"
                        onClick={() => setOverrideMode("progressive")}
                      >
                        Progressive hiding
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                        onClick={() => setOverrideMode("type_memory")}
                      >
                        Type from memory
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Ordering Mode + Drag/Tap Switcher */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        {orderRequired
                          ? sequenceInputStyle === "drag"
                            ? "Drag the handle (or long-press on touch) to arrange items in order."
                            : "Tap chips in the right order to fill each numbered slot."
                          : `Recall all ${sequenceParts.length} items from memory in any order.`}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {orderRequired && !sequenceResult ? (
                          <div className="inline-flex rounded-full border border-border bg-surface-subtle/50 p-0.5">
                            <button
                              type="button"
                              onClick={() => setSequenceInputStyle("drag")}
                              className={cn(
                                "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                                sequenceInputStyle === "drag"
                                  ? "bg-card text-foreground shadow-2xs"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              Drag to sort
                            </button>
                            <button
                              type="button"
                              onClick={() => setSequenceInputStyle("tap")}
                              className={cn(
                                "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                                sequenceInputStyle === "tap"
                                  ? "bg-card text-foreground shadow-2xs"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              Tap in order
                            </button>
                          </div>
                        ) : null}

                        <div className="inline-flex rounded-full border border-border bg-surface-subtle/50 p-0.5">
                          <button
                            type="button"
                            disabled={Boolean(sequenceResult || enumResult)}
                            onClick={() => setOrderRequired(true)}
                            className={cn(
                              "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60",
                              orderRequired
                                ? "bg-card text-foreground shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            Order required
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(sequenceResult || enumResult)}
                            onClick={() => setOrderRequired(false)}
                            className={cn(
                              "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60",
                              !orderRequired
                                ? "bg-card text-foreground shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            Any order
                          </button>
                        </div>
                      </div>
                    </div>

                    {orderRequired ? (
                      /* ORDER REQUIRED: Pointer + FLIP Sortable List OR Tap-in-Order Bank */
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
                      </>
                    ) : (
                      /* ANY ORDER (UNORDERED ENUMERATION): GENUINE ACTIVE RECALL */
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
                          <>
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
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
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
    </div>
  );
}
