"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Hash,
  Lightbulb,
  ListChecks,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  RotateCw,
  Shuffle,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import {
  DeleteIcon,
  EditIcon,
  FlashcardsIcon,
  SettingsIcon,
  SubjectsIcon,
  SuccessIcon,
  TopicIcon,
} from "@/components/icons/folion-icons";
import {
  useCatalog,
  useSuppressFloatingDock,
} from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import {
  MOTION_DURATIONS,
  MOTION_EASINGS,
  classifyFlashcardRatingFeedback,
  prefersReducedMotion,
  type CardNavigationDirection,
  type FlashcardRatingFeedbackKind,
} from "@/lib/ui/motion";
import { loadStudyItemsForTopics } from "@/lib/cache/repository";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { deleteQuestionAction } from "@/lib/offline/study-actions";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import { shuffleArray } from "@/lib/quiz/engine";
import {
  expandStudyItemsToReviewCards,
  isSrsCardDifficult,
  isSrsCardDue,
  isSrsCardNew,
  previewSrsIntervals,
  type ReviewCardUnit,
} from "@/lib/study/spaced-repetition";
import {
  recordSrsCardReview,
  setQuizPreferences,
  toggleQuestionBookmark,
} from "@/lib/storage/local-store";
import { useSmartAutoScroll } from "@/hooks/use-smart-scroll";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { ImageOcclusionViewer } from "@/components/flashcards/image-occlusion-viewer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SoundMuteToggle } from "@/components/ui/sound-mute-toggle";
import {
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import {
  STUDY_ITEM_TYPE_LABELS,
  type FlashcardRecord,
  type QuestionRecord,
  type StudyItemRecord,
} from "@/types/database";
import type { SrsRating } from "@/types/storage";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { AdaptiveMultiSelect } from "@/components/ui/adaptive-multi-select";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { ConfigRowGroup } from "@/components/ui/config-row";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  classifySelection,
  resolveSelectedIds,
  selectAllItems,
  type MultiSelectOption,
  type MultiSelectionState,
} from "@/lib/ui/multi-select";
import { Skeleton } from "@/components/ui/skeleton";
import { FlashcardStageSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { stripExplanationSource } from "@/lib/study/explanation";

const FlashcardEditorDialog = dynamic(
  () =>
    import("@/components/flashcards/flashcard-editor-dialog").then(
      (m) => m.FlashcardEditorDialog
    ),
  { ssr: false }
);

type QueueFilter = "due" | "new" | "difficult" | "all";

function CardExplanation({
  item,
  animated = true,
}: {
  item: StudyItemRecord;
  animated?: boolean;
}) {
  const text = stripExplanationSource(item.explanation);
  if (!item.explanation_json && !text) return null;

  return (
    <div
      className={cn(
        "mx-auto max-w-xl rounded-[12px] border border-border bg-surface-subtle p-4 text-left text-sm",
        animated && "folio-panel-reveal",
        !item.explanation_json && "leading-relaxed text-muted-foreground"
      )}
    >
      {item.explanation_json ? (
        <RichTextViewer doc={item.explanation_json} />
      ) : (
        text
      )}
    </div>
  );
}

/** One side of a matching pair, under the instruction its question shares. */
function MatchingPairFace({
  question,
  text,
  isAnswer = false,
  showExplanation = false,
}: {
  question: QuestionRecord;
  text: string;
  isAnswer?: boolean;
  showExplanation?: boolean;
}) {
  return (
    <div className="space-y-5">
      {isAnswer ? (
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
          Answer
        </p>
      ) : question.question_json ? (
        <div className="text-left text-sm text-muted-foreground sm:text-center">
          <RichTextViewer doc={question.question_json} />
        </div>
      ) : (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {question.question}
        </p>
      )}
      <p className="break-words text-foreground font-sans text-lg sm:text-xl font-medium leading-[1.5] tracking-[-0.005em]">
        {text}
      </p>
      {showExplanation ? (
        <CardExplanation item={question} animated={false} />
      ) : null}
    </div>
  );
}

function QuizQuestionFront({
  question,
  showChoices,
  interactiveChoices = false,
  selectedChoiceId = null,
  onSelectChoice,
}: {
  question: QuestionRecord;
  showChoices: boolean;
  interactiveChoices?: boolean;
  selectedChoiceId?: string | null;
  onSelectChoice?: (choiceId: string) => void;
}) {
  const hasPicked =
    question.type === "multiple_choice" && selectedChoiceId !== null;

  return (
    <div className="space-y-5">
      {question.question_json ? (
        <div className="text-left sm:text-center">
          <RichTextViewer doc={question.question_json} />
        </div>
      ) : (
        <p className="text-foreground font-sans text-lg sm:text-xl font-medium leading-[1.5] tracking-[-0.005em]">
          {question.question}
        </p>
      )}

      {question.type === "multiple_choice" && showChoices ? (
        <div
          role={interactiveChoices ? "group" : undefined}
          aria-label={interactiveChoices ? "Answer choices" : undefined}
          className="space-y-2.5 text-left max-w-xl mx-auto"
        >
          {question.choices.map((c, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isSelected = selectedChoiceId === c.id;
            const isCorrectChoice = c.id === question.answer.correctChoiceId;
            const showCorrect = hasPicked && isCorrectChoice;
            const showWrong = hasPicked && isSelected && !isCorrectChoice;
            const isDimmed = hasPicked && !showCorrect && !showWrong;
            const canClick =
              interactiveChoices && !hasPicked && Boolean(onSelectChoice);

            if (interactiveChoices) {
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={!canClick}
                  data-interactive={canClick ? "true" : "false"}
                  aria-pressed={isSelected}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (canClick) onSelectChoice?.(c.id);
                  }}
                  className={cn(
                    "folio-mc-choice group flex min-h-[48px] w-full items-center gap-3 rounded-[12px] border px-4 py-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    canClick &&
                      "cursor-pointer border-border bg-surface-subtle/70 text-foreground hover:border-brand/55 hover:bg-surface-subtle",
                    !canClick && "cursor-default",
                    showCorrect &&
                      "folio-mc-choice-correct border-success/65 text-foreground",
                    showWrong &&
                      "folio-feedback-shake border-destructive/55 text-foreground",
                    isDimmed &&
                      "border-border/70 bg-surface-subtle/40 text-muted-foreground opacity-55"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium transition-colors duration-200",
                      showCorrect
                        ? "border-success bg-success text-background"
                        : showWrong
                          ? "border-destructive bg-destructive text-destructive-foreground"
                          : "border-border bg-card text-muted-foreground group-hover:border-brand/60 group-hover:text-brand-text"
                    )}
                  >
                    {letter}
                  </span>
                  <span className="min-w-0 flex-1 leading-snug break-words">
                    {c.text}
                  </span>
                  {showCorrect ? (
                    <CheckCircle2
                      className="folio-icon-pop h-4 w-4 shrink-0 text-success-text"
                      aria-label="Correct choice"
                    />
                  ) : showWrong ? (
                    <XCircle
                      className="folio-icon-pop h-4 w-4 shrink-0 text-destructive-text"
                      aria-label="Incorrect choice"
                    />
                  ) : null}
                </button>
              );
            }

            return (
              <div
                key={c.id}
                className="flex items-center gap-3 rounded-[12px] border border-border bg-surface-subtle/70 px-4 py-2.5 text-sm text-foreground"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xs font-medium text-muted-foreground">
                  {letter}
                </span>
                <span className="min-w-0 flex-1 break-words">{c.text}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      {question.type === "modified_true_or_false" &&
      question.choices?.underlinedTerm ? (
        <p className="text-sm text-muted-foreground">
          Evaluated term:{" "}
          <span className="font-medium underline decoration-brand decoration-2 underline-offset-4 text-foreground">
            {question.choices.underlinedTerm}
          </span>
        </p>
      ) : null}

      {question.type === "enumeration" ? (
        <p className="text-sm text-muted-foreground">
          Recall {question.answer.items.length} items{" "}
          {question.answer.ordered ? "(in sequence)" : "(any order)"}.
        </p>
      ) : null}

      {question.type === "matching" ? (
        <div className="mx-auto max-w-xl grid grid-cols-1 gap-2 sm:grid-cols-2 text-left">
          <div className="rounded-[12px] border border-border bg-surface-subtle/70 p-3.5">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1.5">
              Prompts
            </p>
            <ul className="space-y-1 text-sm text-foreground">
              {question.choices.prompts.map((p, idx) => (
                <li key={p.id}>
                  {idx + 1}. {p.text}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-[12px] border border-border bg-surface-subtle/70 p-3.5">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1.5">
              Options
            </p>
            <ul className="space-y-1 text-sm text-foreground">
              {question.choices.options.map((o, idx) => (
                <li key={o.id}>
                  {String.fromCharCode(65 + idx)}. {o.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function QuizQuestionBack({
  question,
  showExplanation,
  selectedChoiceId = null,
}: {
  question: QuestionRecord;
  showExplanation: boolean;
  selectedChoiceId?: string | null;
}) {
  const mcPickSummary =
    question.type === "multiple_choice" && selectedChoiceId
      ? (() => {
          const pickedIdx = question.choices.findIndex(
            (c) => c.id === selectedChoiceId
          );
          if (pickedIdx < 0) return null;
          return {
            letter: String.fromCharCode(65 + pickedIdx),
            text: question.choices[pickedIdx]!.text,
            isCorrect: selectedChoiceId === question.answer.correctChoiceId,
          };
        })()
      : null;

  return (
    <div className="space-y-4">
      {mcPickSummary ? (
        <div className="flex justify-center">
          <span
            className={cn(
              "folio-icon-pop inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
              mcPickSummary.isCorrect
                ? "border-success/35 text-success-text"
                : "border-destructive/35 text-destructive-text"
            )}
          >
            {mcPickSummary.isCorrect ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Correct
              </>
            ) : (
              <>
                <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Incorrect · You picked {mcPickSummary.letter}
              </>
            )}
          </span>
        </div>
      ) : null}

      <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
        Answer
      </p>

      {question.type === "enumeration" ? (
        <ol className="mx-auto max-w-xl space-y-2 text-left">
          {question.answer.items.map((item, idx) => (
            <li
              key={idx}
              className="flex items-center gap-3 rounded-[12px] border border-border bg-surface-subtle/70 px-4 py-2.5 text-base font-medium text-foreground"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium text-brand-text tabular-nums">
                {idx + 1}
              </span>
              <span>{item.accepted[0]}</span>
            </li>
          ))}
        </ol>
      ) : question.type === "matching" ? (
        <ul className="mx-auto max-w-xl space-y-2 text-left">
          {question.choices.prompts.map((p) => {
            const optId = question.answer.pairs[p.id];
            const optText =
              question.choices.options.find((o) => o.id === optId)?.text ?? "—";
            return (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border bg-surface-subtle/70 px-4 py-2.5 text-sm"
              >
                <span className="font-medium text-foreground">{p.text}</span>
                <span className="text-brand-text font-medium">→ {optText}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-foreground font-sans text-lg sm:text-xl font-medium leading-[1.5] tracking-[-0.005em]">
          {formatCorrectAnswer(question)}
        </p>
      )}

      {showExplanation ? (
        <CardExplanation item={question} animated={false} />
      ) : null}
    </div>
  );
}

/**
 * Both flip faces share one grid cell, so the card is as tall as the taller face.
 * On mobile, the face that is turned away is lifted out of the layout so a short
 * answer doesn't sit in a block sized for a long question (and vice versa).
 */
const DECK_TOOL_BUTTON_CLASS =
  "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-surface-subtle hover:text-foreground active:scale-[0.96] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45";

const PHONE_MEDIA_QUERY = "(max-width: 639px)";

export function FlashcardStudio() {
  const searchParams = useSearchParams();
  const initialSubject = searchParams.get("subject");
  const initialTopic = searchParams.get("topic");

  const {
    userId,
    catalog,
    loading: catalogLoading,
    refreshCatalog,
    subjectById,
    topicById,
    topicsBySubject,
  } = useCatalog();
  const study = useLocalStudy();

  const [subjectOverride, setSubjectOverride] =
    useState<MultiSelectionState | null>(null);
  const [topicOverride, setTopicOverride] =
    useState<MultiSelectionState | null>(null);
  const [tagSelection, setTagSelection] = useState<MultiSelectionState>(() =>
    selectAllItems()
  );
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [learnUntilMastered, setLearnUntilMastered] = useState(false);
  const [reverseDirection, setReverseDirection] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [filtersSheetOpen, setFiltersSheetOpen] = useState(false);
  const [studyOptionsSheetOpen, setStudyOptionsSheetOpen] = useState(false);

  const smartAutoScrollEnabled = study.quizPreferences.smartAutoScroll;
  const smartScroll = useSmartAutoScroll(smartAutoScrollEnabled);
  const showChoices = study.quizPreferences.flashcardChoices;
  const showExplanations = study.quizPreferences.flashcardExplanations;

  const stageTopRef = useRef<HTMLDivElement | null>(null);
  const cardSurfaceRef = useRef<HTMLDivElement | null>(null);
  const ratingBarRef = useRef<HTMLDivElement | null>(null);
  const sessionCompleteRef = useRef<HTMLDivElement | null>(null);

  useSuppressFloatingDock(focusMode);
  useBackNavigationLayer(focusMode, () => {
    setFocusMode(false);
    return "close";
  });

  const [fetchedScope, setFetchedScope] = useState<{
    key: string;
    items: StudyItemRecord[];
  }>({ key: "", items: [] });
  const [reloadNonce, setReloadNonce] = useState(0);

  // Active review session queue override (for shuffle / Learn-mode re-queue / retake missed)
  const [customSession, setCustomSession] = useState<{
    scopeKey: string;
    queue: ReviewCardUnit[];
  } | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [revealedMaskIds, setRevealedMaskIds] = useState<Set<string>>(
    () => new Set()
  );
  const [mcSelection, setMcSelection] = useState<{
    cardKey: string;
    choiceId: string;
  } | null>(null);
  const choiceRevealTimerRef = useRef<number | null>(null);
  const [missedCardKeys, setMissedCardKeys] = useState<string[]>([]);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [sessionReviewedCount, setSessionReviewedCount] = useState(0);

  // Coordinated card transition & rating feedback states (100% client-side, interruptible)
  const [cardTransition, setCardTransition] = useState<{
    nonce: number;
    direction: CardNavigationDirection;
  }>({ nonce: 0, direction: "neutral" });
  const [ratingFeedback, setRatingFeedback] = useState<{
    rating: SrsRating;
    kind: FlashcardRatingFeedbackKind;
    nonce: number;
  } | null>(null);
  const pendingAdvanceRef = useRef<{
    timerId: number;
    commit: () => void;
  } | null>(null);

  const clearPendingChoiceReveal = () => {
    if (choiceRevealTimerRef.current !== null) {
      window.clearTimeout(choiceRevealTimerRef.current);
      choiceRevealTimerRef.current = null;
    }
  };

  const cancelPendingAdvance = () => {
    clearPendingChoiceReveal();
    if (pendingAdvanceRef.current) {
      window.clearTimeout(pendingAdvanceRef.current.timerId);
      pendingAdvanceRef.current = null;
    }
    setRatingFeedback(null);
  };

  const flushPendingAdvance = () => {
    clearPendingChoiceReveal();
    const pending = pendingAdvanceRef.current;
    if (!pending) return false;
    window.clearTimeout(pending.timerId);
    pendingAdvanceRef.current = null;
    pending.commit();
    return true;
  };

  useEffect(() => {
    return () => {
      clearPendingChoiceReveal();
      if (pendingAdvanceRef.current) {
        window.clearTimeout(pendingAdvanceRef.current.timerId);
        pendingAdvanceRef.current = null;
      }
    };
  }, []);

  // Manual flashcard create / edit / delete dialogs
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<FlashcardRecord | null>(null);
  const [deletingCard, setDeletingCard] = useState<FlashcardRecord | null>(null);

  const derivedTopic =
    initialTopic && topicById.has(initialTopic)
      ? topicById.get(initialTopic)!
      : null;

  const subjectSelection = useMemo<MultiSelectionState>(() => {
    if (subjectOverride !== null) return subjectOverride;
    if (derivedTopic) return { mode: "custom", ids: [derivedTopic.subject_id] };
    if (initialSubject && subjectById.has(initialSubject)) {
      return { mode: "custom", ids: [initialSubject] };
    }
    return selectAllItems();
  }, [subjectOverride, derivedTopic, initialSubject, subjectById]);

  const topicSelection = useMemo<MultiSelectionState>(() => {
    if (topicOverride !== null) return topicOverride;
    if (derivedTopic) return { mode: "custom", ids: [derivedTopic.id] };
    return selectAllItems();
  }, [topicOverride, derivedTopic]);

  const subjectOptions = useMemo<MultiSelectOption[]>(() => {
    if (!catalog) return [];
    return catalog.subjects.map((subject) => {
      const topicCount = topicsBySubject.get(subject.id)?.length ?? 0;
      return {
        id: subject.id,
        label: subject.name,
        meta: `${topicCount} ${topicCount === 1 ? "topic" : "topics"}`,
      };
    });
  }, [catalog, topicsBySubject]);

  const subjectEligibleIds = useMemo(
    () => subjectOptions.map((o) => o.id),
    [subjectOptions]
  );

  const subjectStatus = useMemo(
    () => classifySelection(subjectSelection, subjectEligibleIds),
    [subjectSelection, subjectEligibleIds]
  );

  const effectiveSubjectIds = useMemo(
    () => resolveSelectedIds(subjectSelection, subjectEligibleIds),
    [subjectSelection, subjectEligibleIds]
  );

  const availableTopics = useMemo(() => {
    if (!catalog) return [];
    if (subjectStatus === "none") return [];
    if (subjectStatus === "all") return catalog.topics;
    return effectiveSubjectIds.flatMap((id) => topicsBySubject.get(id) ?? []);
  }, [catalog, subjectStatus, effectiveSubjectIds, topicsBySubject]);

  const topicOptions = useMemo<MultiSelectOption[]>(() => {
    return availableTopics.map((topic) => ({
      id: topic.id,
      label: topic.name,
      groupId: topic.subject_id,
      groupLabel: subjectById.get(topic.subject_id)?.name ?? "Other",
    }));
  }, [availableTopics, subjectById]);

  const topicEligibleIds = useMemo(
    () => topicOptions.map((o) => o.id),
    [topicOptions]
  );

  const topicStatus = useMemo(
    () => classifySelection(topicSelection, topicEligibleIds),
    [topicSelection, topicEligibleIds]
  );

  const targetTopicIds = useMemo(
    () => resolveSelectedIds(topicSelection, topicEligibleIds),
    [topicSelection, topicEligibleIds]
  );

  const openCreateFlashcard = () => {
    setEditingCard(null);
    setEditorOpen(true);
  };

  const fetchScopeKey = `${userId}|${targetTopicIds.join(",")}|${reloadNonce}`;

  // Load ALL study items (quiz bank + manual Basic/Cloze/Occlusion flashcards)
  useEffect(() => {
    if (!catalog || targetTopicIds.length === 0) return;

    let cancelled = false;
    void loadStudyItemsForTopics(
      userId,
      targetTopicIds,
      catalog,
      reloadNonce > 0
    )
      .then(({ items }) => {
        if (cancelled) return;
        setFetchedScope({ key: fetchScopeKey, items });
      })
      .catch((err) => {
        if (!cancelled) {
          setFetchedScope({ key: fetchScopeKey, items: [] });
          notifyError("Unable to load flashcards", err);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userId, catalog, targetTopicIds, reloadNonce, fetchScopeKey]);

  const hasTargets = Boolean(catalog && targetTopicIds.length > 0);
  const loadingCards = hasTargets && fetchedScope.key !== fetchScopeKey;
  const rawItems = useMemo(
    () => (hasTargets && fetchedScope.key === fetchScopeKey ? fetchedScope.items : []),
    [hasTargets, fetchedScope, fetchScopeKey]
  );

  const allUnits = useMemo(
    () => expandStudyItemsToReviewCards(rawItems),
    [rawItems]
  );

  const tagOptions = useMemo<MultiSelectOption[]>(() => {
    const map = new Map<string, { display: string; count: number }>();
    for (const unit of allUnits) {
      const seenInUnit = new Set<string>();
      for (const tag of unit.tags) {
        const lower = tag.toLowerCase();
        if (seenInUnit.has(lower)) continue;
        seenInUnit.add(lower);
        const existing = map.get(lower);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(lower, { display: tag, count: 1 });
        }
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[1].display.localeCompare(b[1].display))
      .map(([lower, info]) => ({
        id: lower,
        label: `#${info.display}`,
        meta: `${info.count}`,
      }));
  }, [allUnits]);

  const tagEligibleIds = useMemo(
    () => tagOptions.map((o) => o.id),
    [tagOptions]
  );

  const tagStatus = useMemo(
    () => classifySelection(tagSelection, tagEligibleIds),
    [tagSelection, tagEligibleIds]
  );

  const selectedTagSet = useMemo(
    () => new Set(resolveSelectedIds(tagSelection, tagEligibleIds)),
    [tagSelection, tagEligibleIds]
  );

  const tagFilteredUnits = useMemo(() => {
    if (tagEligibleIds.length > 0 && tagStatus === "none") return [];
    if (tagStatus === "all") return allUnits;
    return allUnits.filter((u) =>
      u.tags.some((t) => selectedTagSet.has(t.toLowerCase()))
    );
  }, [allUnits, tagEligibleIds.length, tagStatus, selectedTagSet]);

  const tagScopeKey =
    tagSelection.mode === "all" ? "all" : tagSelection.ids.join(",");

  // Snapshot timestamp for queue counts
  const [queueNow, setQueueNow] = useState<number>(() => Date.now());

  const queueCounts = useMemo(() => {
    let due = 0;
    let fresh = 0;
    let difficult = 0;
    let mastered = 0;
    for (const unit of tagFilteredUnits) {
      const s = study.srsProgress[unit.cardKey];
      if (isSrsCardNew(s)) fresh += 1;
      if (isSrsCardDue(s, queueNow)) due += 1;
      if (isSrsCardDifficult(s)) difficult += 1;
      if (s?.mastery === "mastered") mastered += 1;
    }
    return {
      all: tagFilteredUnits.length,
      due,
      new: fresh,
      difficult,
      mastered,
    };
  }, [tagFilteredUnits, study.srsProgress, queueNow]);

  const deckScopeKey = `${fetchScopeKey}|${tagScopeKey}|${queueFilter}`;

  const defaultQueue = useMemo(() => {
    return tagFilteredUnits.filter((unit) => {
      const s = study.srsProgress[unit.cardKey];
      if (queueFilter === "due") return isSrsCardDue(s, queueNow);
      if (queueFilter === "new") return isSrsCardNew(s);
      if (queueFilter === "difficult") return isSrsCardDifficult(s);
      return true;
    });
  }, [tagFilteredUnits, study.srsProgress, queueFilter, queueNow]);

  const sessionQueue = useMemo(() => {
    if (customSession && customSession.scopeKey === deckScopeKey) {
      return customSession.queue;
    }
    return defaultQueue;
  }, [customSession, deckScopeKey, defaultQueue]);

  const resetSessionCursor = (
    direction: CardNavigationDirection = "neutral"
  ) => {
    cancelPendingAdvance();
    setCurrentIndex(0);
    setRevealed(false);
    setMcSelection(null);
    setRevealedMaskIds(new Set());
    setMissedCardKeys([]);
    setSessionCompleted(false);
    setSessionReviewedCount(0);
    setCardTransition((prev) => ({ nonce: prev.nonce + 1, direction }));
  };

  const rebuildQueue = (
    filter: QueueFilter,
    sourceUnits: ReviewCardUnit[],
    shouldShuffle = false
  ) => {
    const now = Date.now();
    setQueueNow(now);
    const filtered = sourceUnits.filter((unit) => {
      const s = study.srsProgress[unit.cardKey];
      if (filter === "due") return isSrsCardDue(s, now);
      if (filter === "new") return isSrsCardNew(s);
      if (filter === "difficult") return isSrsCardDifficult(s);
      return true;
    });
    const nextQueue = shouldShuffle ? shuffleArray(filtered) : filtered;
    setCustomSession({
      scopeKey: `${fetchScopeKey}|${tagScopeKey}|${filter}`,
      queue: nextQueue,
    });
    resetSessionCursor(shouldShuffle ? "shuffle" : "neutral");
  };

  const safeIndex =
    sessionQueue.length > 0
      ? Math.min(currentIndex, sessionQueue.length - 1)
      : 0;
  const currentUnit = sessionQueue[safeIndex] ?? null;

  const currentCardKey = currentUnit?.cardKey ?? null;

  // Phones: the turned-away face is parked out of the layout (see
  // .folio-flip-face-parked), so the card hugs the visible face. When a card
  // flips, its height glides from the old face to the new one in step with
  // the 3D turn instead of snapping afterwards.
  const cardHeightRef = useRef<number | null>(null);
  const cardHeightAnimRef = useRef<Animation | null>(null);
  const prevFlipStateRef = useRef<{ cardKey: string | null; revealed: boolean }>({
    cardKey: null,
    revealed: false,
  });
  useLayoutEffect(() => {
    const card =
      (cardSurfaceRef.current?.firstElementChild as HTMLElement | null) ?? null;
    const prev = prevFlipStateRef.current;
    prevFlipStateRef.current = { cardKey: currentCardKey, revealed };
    if (!card) {
      cardHeightRef.current = null;
      return;
    }

    const isFlip =
      currentCardKey !== null &&
      prev.cardKey === currentCardKey &&
      prev.revealed !== revealed;
    const running = cardHeightAnimRef.current;

    if (!isFlip) {
      if (!running) cardHeightRef.current = card.getBoundingClientRect().height;
      return;
    }

    // Start from what is on screen right now (mid-animation if reversed early).
    const fromHeight = running
      ? card.getBoundingClientRect().height
      : cardHeightRef.current;
    running?.cancel();
    cardHeightAnimRef.current = null;
    const toHeight = card.getBoundingClientRect().height;
    cardHeightRef.current = toHeight;

    if (
      fromHeight === null ||
      Math.abs(fromHeight - toHeight) < 1 ||
      prefersReducedMotion() ||
      !window.matchMedia(PHONE_MEDIA_QUERY).matches
    ) {
      return;
    }

    const anim = card.animate(
      [{ height: `${fromHeight}px` }, { height: `${toHeight}px` }],
      {
        duration: MOTION_DURATIONS.flipMs,
        easing: MOTION_EASINGS.flip,
      }
    );
    cardHeightAnimRef.current = anim;
    anim.onfinish = () => {
      if (cardHeightAnimRef.current !== anim) return;
      cardHeightAnimRef.current = null;
      cardHeightRef.current = card.getBoundingClientRect().height;
    };
  });

  // Phones: keep the card controls (Reveal answer, Prev / Show answer / Next)
  // in view above the floating dock whenever a new card appears.
  const navBarRef = useRef<HTMLDivElement | null>(null);
  // Also runs when the answer is hidden again, since the card grows back to the
  // question and would otherwise push the controls under the dock.
  const lastMobileFitKeyRef = useRef<string | null>(null);
  const fitRevealedRef = useRef(revealed);
  useEffect(() => {
    const justHidden = fitRevealedRef.current && !revealed;
    fitRevealedRef.current = revealed;
    if (loadingCards || sessionCompleted || !currentCardKey || revealed) return;
    if (!window.matchMedia(PHONE_MEDIA_QUERY).matches) return;
    const fitKey = `${currentCardKey}-${cardTransition.nonce}`;
    if (!justHidden && lastMobileFitKeyRef.current === fitKey) return;
    lastMobileFitKeyRef.current = fitKey;
    // Follow the live layout so the scroll glides in step with the card
    // resizing during the flip, and lands with the controls fully in view.
    smartScroll.bringPairIntoView(navBarRef.current, stageTopRef.current, {
      topPadding: 12,
      bottomPadding: 16,
      trackLiveBounds: true,
      // The card may still be growing back to the question (height animation);
      // aim for where the controls will end up, not where they are this frame.
      resolvePendingShift: () => {
        const card = cardSurfaceRef.current?.firstElementChild;
        const settled = cardHeightRef.current;
        if (!card || settled === null || !cardHeightAnimRef.current) return 0;
        return settled - card.getBoundingClientRect().height;
      },
    });
  }, [
    loadingCards,
    sessionCompleted,
    currentCardKey,
    revealed,
    cardTransition.nonce,
    smartScroll,
  ]);

  // Smart Auto-scroll: bring all 4 rating buttons cleanly into view after revealing answer
  const prevRevealedForScrollRef = useRef(revealed);
  useEffect(() => {
    const justRevealed = revealed && !prevRevealedForScrollRef.current;
    prevRevealedForScrollRef.current = revealed;
    if (!justRevealed || !currentUnit) return;

    const flipInnerEl =
      cardSurfaceRef.current?.querySelector<HTMLElement>(".folio-flip-inner") ??
      null;

    smartScroll.bringIntoView(ratingBarRef.current, {
      topPadding: 14,
      bottomPadding: 24,
      tallPreference: "end",
      waitForTransitionEl: flipInnerEl,
      trackLiveBounds: true,
    });
  }, [revealed, currentUnit, smartScroll]);

  // Smart Auto-scroll: smoothly return to the new flashcard starting position after rating / navigation
  const prevCardTransitionNonceRef = useRef(cardTransition.nonce);
  useEffect(() => {
    if (cardTransition.nonce === prevCardTransitionNonceRef.current) return;
    prevCardTransitionNonceRef.current = cardTransition.nonce;
    if (sessionCompleted || !currentUnit) return;
    if (window.matchMedia(PHONE_MEDIA_QUERY).matches) return;

    smartScroll.scrollToReadingStart(cardSurfaceRef.current, stageTopRef.current, {
      topPadding: 12,
      bottomPadding: 18,
    });
  }, [cardTransition.nonce, sessionCompleted, currentUnit, smartScroll]);

  // Smart Auto-scroll: bring Session Complete summary into view cleanly
  const prevCompletedForScrollRef = useRef(sessionCompleted);
  useEffect(() => {
    const justCompleted = sessionCompleted && !prevCompletedForScrollRef.current;
    prevCompletedForScrollRef.current = sessionCompleted;
    if (!justCompleted) return;
    smartScroll.scrollToReadingStart(sessionCompleteRef.current);
  }, [sessionCompleted, smartScroll]);

  const handleSelectMultipleChoice = (choiceId: string) => {
    if (
      !currentUnit ||
      currentUnit.kind !== "quiz" ||
      currentUnit.item.type !== "multiple_choice" ||
      !showChoices ||
      reverseDirection ||
      revealed
    ) {
      return;
    }
    if (flushPendingAdvance()) return;
    if (mcSelection && mcSelection.cardKey === currentUnit.cardKey) return;

    const isCorrect = choiceId === currentUnit.item.answer.correctChoiceId;
    setMcSelection({ cardKey: currentUnit.cardKey, choiceId });
    playSound(isCorrect ? "correct" : "incorrect");

    const revealDelayMs = prefersReducedMotion()
      ? 180
      : isCorrect
        ? 480
        : 640;

    clearPendingChoiceReveal();
    choiceRevealTimerRef.current = window.setTimeout(() => {
      choiceRevealTimerRef.current = null;
      playSound("cardReveal");
      setRevealed(true);
    }, revealDelayMs);
  };

  const toggleReveal = () => {
    if (!currentUnit) return;
    if (flushPendingAdvance()) return;
    const next = !revealed;
    playSound(next ? "cardReveal" : "cardFlip");
    setRevealed(next);
    if (currentUnit.kind === "occlusion") {
      if (next) {
        setRevealedMaskIds(
          currentUnit.targetMaskId
            ? new Set([currentUnit.targetMaskId])
            : new Set(currentUnit.item.answer.masks.map((m) => m.id))
        );
      } else {
        setRevealedMaskIds(new Set());
      }
    }
  };

  const goPrev = () => {
    if (flushPendingAdvance()) return;
    if (sessionQueue.length === 0 || safeIndex <= 0) return;
    playSound("cardFlip");
    setCurrentIndex((prev) => Math.max(0, prev - 1));
    setRevealed(false);
    setMcSelection(null);
    setRevealedMaskIds(new Set());
    setCardTransition((prev) => ({
      nonce: prev.nonce + 1,
      direction: "backward",
    }));
  };

  const goNext = () => {
    if (flushPendingAdvance()) return;
    if (sessionQueue.length === 0 || safeIndex >= sessionQueue.length - 1) return;
    playSound("cardFlip");
    setCurrentIndex((prev) => Math.min(sessionQueue.length - 1, prev + 1));
    setRevealed(false);
    setMcSelection(null);
    setRevealedMaskIds(new Set());
    setCardTransition((prev) => ({
      nonce: prev.nonce + 1,
      direction: "forward",
    }));
  };

  const handleRate = (rating: SrsRating) => {
    if (!currentUnit) return;
    // Prevent duplicate rating while a brief post-rating feedback beat is finishing
    if (pendingAdvanceRef.current) {
      flushPendingAdvance();
      return;
    }

    recordSrsCardReview(userId, currentUnit.cardKey, rating);
    const nextReviewedCount = sessionReviewedCount + 1;
    setSessionReviewedCount(nextReviewedCount);

    const needsRetry = rating === "again" || rating === "hard";
    if (needsRetry) {
      setMissedCardKeys((prev) =>
        prev.includes(currentUnit.cardKey)
          ? prev
          : [...prev, currentUnit.cardKey]
      );
    }

    const willCompleteSession =
      !(learnUntilMastered && needsRetry) && safeIndex >= sessionQueue.length - 1;

    if (willCompleteSession) {
      playSound("sessionComplete", {
        dedupeKey: `flashcard-complete:${deckScopeKey}:${nextReviewedCount}`,
        dedupeWindowMs: 3000,
      });
    } else {
      const ratingSound =
        rating === "again"
          ? "ratingAgain"
          : rating === "hard"
            ? "ratingHard"
            : rating === "good"
              ? "ratingGood"
              : "ratingEasy";
      playSound(ratingSound);
    }

    const ratedUnit = currentUnit;
    const ratedIndex = safeIndex;
    const activeScopeKey = deckScopeKey;
    const snapshotQueue =
      customSession && customSession.scopeKey === deckScopeKey
        ? customSession.queue
        : sessionQueue;
    const shouldRequeue = learnUntilMastered && needsRetry;
    const shouldFreezeQueue =
      !customSession || customSession.scopeKey !== deckScopeKey;

    const commitAdvance = () => {
      setRatingFeedback(null);
      setMcSelection(null);
      if (shouldRequeue) {
        const insertAt = Math.min(snapshotQueue.length, ratedIndex + 3);
        const next = [...snapshotQueue];
        next.splice(insertAt, 0, ratedUnit);
        setCustomSession({ scopeKey: activeScopeKey, queue: next });
        setCurrentIndex(ratedIndex + 1);
        setRevealed(false);
        setRevealedMaskIds(new Set());
        setCardTransition((prev) => ({
          nonce: prev.nonce + 1,
          direction: "forward",
        }));
        return;
      }

      if (ratedIndex < snapshotQueue.length - 1) {
        if (shouldFreezeQueue) {
          setCustomSession({ scopeKey: activeScopeKey, queue: snapshotQueue });
        }
        setCurrentIndex(ratedIndex + 1);
        setRevealed(false);
        setRevealedMaskIds(new Set());
        setCardTransition((prev) => ({
          nonce: prev.nonce + 1,
          direction: "forward",
        }));
      } else {
        setSessionCompleted(true);
        setRevealed(false);
        setRevealedMaskIds(new Set());
      }
    };

    if (prefersReducedMotion()) {
      commitAdvance();
      return;
    }

    const feedbackKind = classifyFlashcardRatingFeedback(rating);
    setRatingFeedback((prev) => ({
      rating,
      kind: feedbackKind,
      nonce: (prev?.nonce ?? 0) + 1,
    }));

    const timerId = window.setTimeout(() => {
      pendingAdvanceRef.current = null;
      commitAdvance();
    }, MOTION_DURATIONS.cardAdvanceDelayMs);

    pendingAdvanceRef.current = { timerId, commit: commitAdvance };
  };

  const keyHandlersRef = useRef({
    toggleReveal,
    goPrev,
    goNext,
    handleRate,
    handleSelectMultipleChoice,
  });

  useEffect(() => {
    keyHandlersRef.current = {
      toggleReveal,
      goPrev,
      goNext,
      handleRate,
      handleSelectMultipleChoice,
    };
  });

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        editorOpen ||
        deletingCard ||
        (target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable))
      ) {
        return;
      }

      if (e.key === "Escape" && focusMode) {
        setFocusMode(false);
        return;
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        setFocusMode((prev) => !prev);
        return;
      }

      if (sessionCompleted || !currentUnit) return;

      if (e.key === " " || e.key === "Enter") {
        if (target && target.closest("button")) {
          return;
        }
        e.preventDefault();
        keyHandlersRef.current.toggleReveal();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        keyHandlersRef.current.goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        keyHandlersRef.current.goNext();
      } else if (revealed && e.key === "1") {
        e.preventDefault();
        keyHandlersRef.current.handleRate("again");
      } else if (revealed && e.key === "2") {
        e.preventDefault();
        keyHandlersRef.current.handleRate("hard");
      } else if (revealed && e.key === "3") {
        e.preventDefault();
        keyHandlersRef.current.handleRate("good");
      } else if (revealed && e.key === "4") {
        e.preventDefault();
        keyHandlersRef.current.handleRate("easy");
      } else if (
        !revealed &&
        !reverseDirection &&
        showChoices &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        currentUnit.kind === "quiz" &&
        currentUnit.item.type === "multiple_choice" &&
        /^[a-d]$/i.test(e.key)
      ) {
        const idx = e.key.toUpperCase().charCodeAt(0) - 65;
        const choice = currentUnit.item.choices[idx];
        if (choice) {
          e.preventDefault();
          keyHandlersRef.current.handleSelectMultipleChoice(choice.id);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    editorOpen,
    deletingCard,
    focusMode,
    sessionCompleted,
    currentUnit,
    revealed,
    reverseDirection,
    showChoices,
  ]);

  const handleDeleteManualCard = async () => {
    if (!deletingCard) return;
    const res = await deleteQuestionAction(deletingCard.id);
    if (!res.ok) {
      return res;
    }
    await invalidateCatalogCache(userId);
    await invalidateCachedTopicQuestions(userId, deletingCard.topic_id);
    await refreshCatalog();
    setDeletingCard(null);
    setReloadNonce((n) => n + 1);
    notifySuccess("Flashcard deleted");
  };

  const currentTopic = currentUnit ? topicById.get(currentUnit.topicId) : undefined;
  const currentSubject = currentTopic
    ? subjectById.get(currentTopic.subject_id)
    : undefined;
  const currentSrs = currentUnit
    ? study.srsProgress[currentUnit.cardKey]
    : undefined;
  const intervalPreview = useMemo(
    () => previewSrsIntervals(currentSrs),
    [currentSrs]
  );

  if (catalogLoading && !catalog) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-10 w-44" />
        <Skeleton className="h-16 rounded-[24px]" />
        <Skeleton className="h-96 rounded-[24px]" />
      </div>
    );
  }

  const isBookmarked = currentUnit
    ? study.bookmarkedQuestions.some(
        (b) => b.questionId === currentUnit.sourceId
      )
    : false;

  const isManualFlashcard =
    currentUnit !== null && currentUnit.kind !== "quiz";

  const progressPct =
    sessionQueue.length > 0
      ? Math.round(((safeIndex + 1) / sessionQueue.length) * 100)
      : 0;

  // Render front & back faces cleanly with realistic 3D flip for Basic/Quiz and
  // anchored smooth reveal for Cloze and Image Occlusion formats
  const renderCardStage = (unit: ReviewCardUnit) => {
    if (unit.kind === "basic") {
      const flippedByDirection = unit.reversedVariant !== reverseDirection;

      const frontContent = unit.item.question_json ? (
        <RichTextViewer doc={unit.item.question_json} />
      ) : (
        <p className="text-foreground font-sans text-lg sm:text-xl font-medium leading-[1.5] tracking-[-0.005em]">
          {unit.item.question}
        </p>
      );

      const backContent = unit.item.answer.backJson ? (
        <RichTextViewer doc={unit.item.answer.backJson} />
      ) : (
        <p className="text-foreground font-sans text-lg sm:text-xl font-medium leading-[1.5] tracking-[-0.005em]">
          {unit.item.answer.backText}
        </p>
      );

      const notesBlock = showExplanations ? (
        <CardExplanation item={unit.item} />
      ) : null;

      return (
        <div className="folio-flip-scene w-full">
          <div
            className="folio-flip-inner relative w-full"
            data-flipped={revealed ? "true" : "false"}
          >
            {/* Front face (0 deg) */}
            <div
              aria-hidden={revealed}
              className={cn(
                "folio-flip-face folio-flip-face-front flex flex-col justify-center space-y-4",
                revealed && "pointer-events-none",
                revealed && "folio-flip-face-parked"
              )}
            >
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                {flippedByDirection ? "Back (Reversed)" : "Front"}
              </p>
              <div className="text-left sm:text-center">
                {flippedByDirection ? backContent : frontContent}
              </div>
            </div>

            {/* Back face (180 deg) */}
            <div
              aria-hidden={!revealed}
              className={cn(
                "folio-flip-face folio-flip-face-back flex flex-col justify-center space-y-4",
                !revealed && "pointer-events-none",
                !revealed && "folio-flip-face-parked"
              )}
            >
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                {flippedByDirection ? "Front" : "Back"}
              </p>
              <div className="text-left sm:text-center">
                {flippedByDirection ? frontContent : backContent}
              </div>
              {revealed ? notesBlock : null}
            </div>
          </div>
        </div>
      );
    }

    if (unit.kind === "cloze") {
      return (
        <div className="space-y-4">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            Cloze Deletion · Group c{unit.clozeGroup}
          </p>
          <div className="text-left sm:text-center text-lg sm:text-xl leading-relaxed">
            <RichTextViewer
              doc={unit.item.question_json}
              clozeMode={revealed ? "revealed" : "hidden"}
              activeClozeGroup={unit.clozeGroup}
              onRevealCloze={() => {
                if (!revealed) playSound("cardReveal");
                setRevealed(true);
              }}
            />
          </div>
          {revealed && showExplanations ? (
            <CardExplanation item={unit.item} />
          ) : null}
        </div>
      );
    }

    if (unit.kind === "occlusion") {
      return (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Image Occlusion
              {unit.maskIndex !== null ? ` · Target #${unit.maskIndex + 1}` : ""}
            </p>
            <p className="text-base sm:text-lg font-medium text-foreground">
              {unit.item.question}
            </p>
          </div>
          <ImageOcclusionViewer
            userId={userId}
            imageId={unit.item.answer.imageId}
            masks={unit.item.answer.masks}
            revealedMaskIds={revealedMaskIds}
            activeMaskId={unit.targetMaskId}
            onToggleMask={(maskId) => {
              playSound("cardReveal");
              setRevealedMaskIds((prev) => {
                const next = new Set(prev);
                if (next.has(maskId)) next.delete(maskId);
                else next.add(maskId);
                return next;
              });
              setRevealed(true);
            }}
          />
          {revealed && showExplanations ? (
            <CardExplanation item={unit.item} />
          ) : null}
        </div>
      );
    }

    // Quiz question bank item — smooth 3D flip between Prompt and Answer (respects Reverse mode)
    const activeMcChoiceId =
      showChoices && mcSelection && mcSelection.cardKey === unit.cardKey
        ? mcSelection.choiceId
        : null;
    const pair = unit.matchingPair;

    return (
      <div className="folio-flip-scene w-full">
        <div
          className="folio-flip-inner relative w-full"
          data-flipped={revealed ? "true" : "false"}
        >
          <div
            aria-hidden={revealed}
            className={cn(
              "folio-flip-face folio-flip-face-front flex flex-col justify-center",
              revealed && "pointer-events-none",
              revealed && "folio-flip-face-parked"
            )}
          >
            {pair ? (
              <MatchingPairFace
                question={unit.item}
                text={reverseDirection ? pair.answer : pair.prompt}
              />
            ) : reverseDirection ? (
              <QuizQuestionBack
                question={unit.item}
                showExplanation={showExplanations}
              />
            ) : (
              <QuizQuestionFront
                question={unit.item}
                showChoices={showChoices}
                interactiveChoices={unit.item.type === "multiple_choice"}
                selectedChoiceId={activeMcChoiceId}
                onSelectChoice={handleSelectMultipleChoice}
              />
            )}
          </div>
          <div
            aria-hidden={!revealed}
            className={cn(
              "folio-flip-face folio-flip-face-back flex flex-col justify-center",
              !revealed && "pointer-events-none",
              !revealed && "folio-flip-face-parked"
            )}
          >
            {pair ? (
              <MatchingPairFace
                question={unit.item}
                text={reverseDirection ? pair.prompt : pair.answer}
                isAnswer
                showExplanation={showExplanations}
              />
            ) : reverseDirection ? (
              <QuizQuestionFront
                question={unit.item}
                showChoices={showChoices}
              />
            ) : (
              <QuizQuestionBack
                question={unit.item}
                showExplanation={showExplanations}
                selectedChoiceId={activeMcChoiceId}
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  const cardMotionClass =
    cardTransition.direction === "forward"
      ? "folio-slide-in-right"
      : cardTransition.direction === "backward"
        ? "folio-slide-in-left"
        : cardTransition.direction === "shuffle"
          ? "folio-card-shuffle"
          : cardTransition.direction === "reverse"
            ? "folio-card-reverse"
            : "";

  const activeFilterCount =
    (subjectEligibleIds.length > 0 && subjectStatus !== "all" ? 1 : 0) +
    (topicEligibleIds.length > 0 && topicStatus !== "all" ? 1 : 0) +
    (tagEligibleIds.length > 0 && tagStatus !== "all" ? 1 : 0);

  const activeStudyOptionLabels = [
    learnUntilMastered ? "Learn" : null,
    reverseDirection ? "Reverse" : null,
  ].filter(Boolean) as string[];

  const hasActiveDeckSettings =
    activeFilterCount > 0 || activeStudyOptionLabels.length > 0;

  const resetAllFilters = () => {
    setSubjectOverride(selectAllItems());
    setTopicOverride(selectAllItems());
    setTagSelection(selectAllItems());
    setCustomSession(null);
    resetSessionCursor();
  };

  return (
    <div
      className={cn(
        focusMode
          ? "folio-focus-enter folio-page-gutter-x fixed inset-0 z-40 overflow-y-auto bg-background pt-[calc(1rem+var(--folion-safe-top))] pb-[calc(1.25rem+var(--folion-safe-bottom))] md:py-5 lg:py-6"
          : "mx-auto w-full max-w-[920px]"
      )}
    >
      <div className={cn(PAGE_STACK_CLASS, focusMode && "mx-auto max-w-[820px]")}>
        {!focusMode ? (
          <>
            <PageHeader
              title="Flashcards"
              headerAction={
                <div className="flex items-center gap-0.5 shrink-0">
                  <SoundMuteToggle
                    variant="ghost"
                    size="iconSm"
                    className="h-10 w-10 sm:h-9 sm:w-9 shrink-0"
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={
                          hasActiveDeckSettings
                            ? "More flashcard actions (filters or study options active)"
                            : "More flashcard actions"
                        }
                        // Tablet/desktop show these actions as a toolbar instead.
                        className="relative h-10 w-10 rounded-full text-muted-foreground hover:text-foreground sm:hidden"
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        {hasActiveDeckSettings ? (
                          <span
                            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-brand ring-2 ring-background"
                            aria-hidden="true"
                          />
                        ) : null}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      {catalog && catalog.topics.length > 0 ? (
                        <DropdownMenuItem data-requires-online
                          onSelect={openCreateFlashcard}
                        >
                          <Plus className="h-4 w-4 text-brand-text" aria-hidden="true" />
                          Create flashcard
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem
                        onSelect={() => setFocusMode(true)}
                        disabled={!currentUnit}
                      >
                        <Maximize2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        Focus mode
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          rebuildQueue(queueFilter, tagFilteredUnits, true);
                          notifySuccess("Deck shuffled");
                        }}
                        disabled={sessionQueue.length < 2}
                      >
                        <Shuffle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        Shuffle deck
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => setFiltersSheetOpen(true)}>
                        <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        Filters
                        {activeFilterCount > 0 ? (
                          <span className="ml-auto text-xs font-medium text-brand-text tabular-nums">
                            {activeFilterCount} applied
                          </span>
                        ) : null}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setStudyOptionsSheetOpen(true)}>
                        <SettingsIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        Study options &amp; stats
                        {activeStudyOptionLabels.length > 0 ? (
                          <span className="ml-auto max-w-[84px] truncate text-xs font-medium text-brand-text">
                            {activeStudyOptionLabels.join(" · ")}
                          </span>
                        ) : null}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              }
              actions={
                catalog && catalog.topics.length > 0 && allUnits.length > 0 ? (
                  <Button data-requires-online
                    variant="outline"
                    onClick={openCreateFlashcard}
                    className={cn(PRIMARY_ACTION_BUTTON_CLASS, "hidden sm:inline-flex")}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create flashcard
                  </Button>
                ) : undefined
              }
            />

            {/* Queue controls. Filters & study options live in the ⋯ menu; when any
                are active, a compact chip row keeps them visible and one tap away. */}
            <div className="space-y-2.5">
              {hasActiveDeckSettings ? (
                <div className="flex flex-wrap items-center gap-1.5 sm:hidden">
                  {activeFilterCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setFiltersSheetOpen(true)}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-brand-text transition-colors hover:border-brand/70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      {activeFilterCount} {activeFilterCount === 1 ? "filter" : "filters"}
                    </button>
                  ) : null}
                  {activeStudyOptionLabels.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setStudyOptionsSheetOpen(true)}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-brand-text transition-colors hover:border-brand/70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <SettingsIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                  {activeFilterCount > 0 ? (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="inline-flex min-h-[32px] items-center px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                    >
                      Clear filters
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center gap-3">
              {/* Queue Pills: All / Due / New / Difficult (always one horizontal row) */}
              <div
                role="group"
                aria-label="Card queue filters"
                className="flex min-w-0 flex-1 flex-nowrap items-center gap-5 overflow-x-auto folio-no-scrollbar sm:gap-7"
              >
                {(
                  [
                    { id: "all", label: "All", count: queueCounts.all },
                    { id: "due", label: "Due", count: queueCounts.due },
                    { id: "new", label: "New", count: queueCounts.new },
                    {
                      id: "difficult",
                      label: "Difficult",
                      count: queueCounts.difficult,
                    },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    aria-pressed={queueFilter === q.id}
                    onClick={() => {
                      setQueueFilter(q.id);
                      setQueueNow(Date.now());
                      setCustomSession(null);
                      resetSessionCursor();
                    }}
                    className={cn(
                      "inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap border-b border-transparent text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer",
                      queueFilter === q.id
                        ? "border-brand text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span>{q.label}</span>
                    <span className="tabular-nums">{q.count}</span>
                  </button>
                ))}
              </div>

              {/* Tablet/desktop deck toolbar (phones use the ⋯ menu) */}
              <div
                role="toolbar"
                aria-label="Deck tools"
                className="hidden shrink-0 items-center gap-1 sm:flex"
              >
                <IconTooltip label={activeFilterCount > 0 ? `Filters · ${activeFilterCount} applied` : "Filters"}>
                  <button
                    type="button"
                    onClick={() => setFiltersSheetOpen(true)}
                    aria-label={
                      activeFilterCount > 0
                        ? `Filters, ${activeFilterCount} applied`
                        : "Filters"
                    }
                    className={cn(
                      DECK_TOOL_BUTTON_CLASS,
                      activeFilterCount > 0 && "text-brand-text"
                    )}
                  >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden lg:inline">Filters</span>
                    {activeFilterCount > 0 ? (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-medium leading-none text-brand-foreground tabular-nums">
                        {activeFilterCount}
                      </span>
                    ) : null}
                  </button>
                </IconTooltip>
                <IconTooltip
                  label={
                    activeStudyOptionLabels.length > 0
                      ? `Study options & stats · ${activeStudyOptionLabels.join(", ")}`
                      : "Study options & stats"
                  }
                >
                  <button
                    type="button"
                    onClick={() => setStudyOptionsSheetOpen(true)}
                    aria-label={
                      activeStudyOptionLabels.length > 0
                        ? `Study options and stats, ${activeStudyOptionLabels.join(" and ")} on`
                        : "Study options and stats"
                    }
                    className={cn(
                      DECK_TOOL_BUTTON_CLASS,
                      activeStudyOptionLabels.length > 0 &&
                        "text-brand-text"
                    )}
                  >
                    <SettingsIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden lg:inline">
                      {activeStudyOptionLabels.length > 0
                        ? activeStudyOptionLabels.join(" · ")
                        : "Options"}
                    </span>
                  </button>
                </IconTooltip>
                <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
                <IconTooltip label="Shuffle deck">
                  <button
                    type="button"
                    onClick={() => {
                      rebuildQueue(queueFilter, tagFilteredUnits, true);
                      notifySuccess("Deck shuffled");
                    }}
                    disabled={sessionQueue.length < 2}
                    aria-label="Shuffle deck"
                    className={DECK_TOOL_BUTTON_CLASS}
                  >
                    <Shuffle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </IconTooltip>
                <IconTooltip label="Focus mode (F)">
                  <button
                    type="button"
                    onClick={() => setFocusMode(true)}
                    disabled={!currentUnit}
                    aria-label="Focus mode"
                    className={DECK_TOOL_BUTTON_CLASS}
                  >
                    <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </IconTooltip>
              </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-text">Focus Mode</p>
              <p className="truncate text-sm font-medium text-foreground">
                Flashcard Review
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <SoundMuteToggle variant="ghost" size="iconSm" className="h-9 w-9" />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setFocusMode(false)}
              >
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                Exit Focus<span className="hidden sm:inline"> (Esc)</span>
              </Button>
            </div>
          </div>
        )}

        {/* Main Flashcard Stage */}
        {loadingCards ? (
          <FlashcardStageSkeleton />
        ) : sessionCompleted ? (
          <div ref={sessionCompleteRef}>
            <Card className="folio-stage-enter">
            <CardContent className="flex flex-col items-center justify-center gap-4 px-6 py-12 text-center">
              <SuccessIcon
                className="folio-icon-pop h-11 w-11 text-success-text"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 className="font-editorial text-[28px] sm:text-[36px] font-normal leading-[1.08] tracking-[-0.015em] text-foreground">
                  Session complete
                </h2>
                <p className="text-sm text-muted-foreground">
                  Completed {sessionReviewedCount} review
                  {sessionReviewedCount === 1 ? "" : "s"}.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {missedCardKeys.length > 0 ? (
                  <Button
                    onClick={() => {
                      const missedSet = new Set(missedCardKeys);
                      const retryUnits = tagFilteredUnits.filter((u) =>
                        missedSet.has(u.cardKey)
                      );
                      setCustomSession({
                        scopeKey: deckScopeKey,
                        queue: retryUnits,
                      });
                      resetSessionCursor();
                    }}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Retake difficult ({missedCardKeys.length})
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => rebuildQueue("all", tagFilteredUnits, false)}
                >
                  Study full deck again
                </Button>
              </div>
            </CardContent>
          </Card>
          </div>
        ) : !currentUnit ? (
          <EmptyState
            icon={FlashcardsIcon}
            title={
              targetTopicIds.length === 0 && (catalog?.topics.length ?? 0) > 0
                ? "No topics selected"
                : allUnits.length > 0 && tagFilteredUnits.length === 0
                  ? "No cards match selected tags"
                  : allUnits.length > 0
                    ? `No cards in "${queueFilter}" queue`
                    : "No flashcards in this scope yet"
            }
            description={
              targetTopicIds.length === 0 && (catalog?.topics.length ?? 0) > 0
                ? "Select one or more topics above to load your flashcard deck."
                : allUnits.length > 0
                  ? "Switch back to All cards or adjust your tag filter."
                  : "Create your first flashcard to start studying."
            }
            action={
              targetTopicIds.length === 0 && (catalog?.topics.length ?? 0) > 0 ? (
                <Button
                  onClick={() => {
                    setSubjectOverride(selectAllItems());
                    setTopicOverride(selectAllItems());
                    setTagSelection(selectAllItems());
                    setQueueFilter("all");
                    setCustomSession(null);
                    resetSessionCursor();
                  }}
                >
                  Select all topics
                </Button>
              ) : allUnits.length > 0 ? (
                <Button
                  onClick={() => {
                    setQueueFilter("all");
                    setTagSelection(selectAllItems());
                  }}
                >
                  Show all cards
                </Button>
              ) : catalog && catalog.topics.length > 0 ? (
                <Button data-requires-online onClick={openCreateFlashcard}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create flashcard
                </Button>
              ) : (
                <Button asChild variant="outline">
                  <Link href="/subjects" prefetch={false}>
                    Create a subject & topic first
                  </Link>
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-4">
            {/* Progress Bar */}
            <div ref={stageTopRef} className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>
                  Card {safeIndex + 1} of {sessionQueue.length}
                  {learnUntilMastered ? " · Learn mode active" : ""}
                </span>
                <span>{progressPct}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Flashcard deck progress"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-0.5 w-full overflow-hidden rounded-full bg-border"
              >
                <div
                  className="h-full rounded-full bg-brand transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Interactive Card Surface with directional transition & tactile rating feedback */}
            <div
              ref={cardSurfaceRef}
              key={`${currentUnit.cardKey}-${cardTransition.nonce}`}
              className={cn("relative", cardMotionClass)}
            >
              <Card
                className={cn(
                  "overflow-hidden transition-[border-color,background-color,box-shadow] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                  ratingFeedback?.kind === "incorrect" &&
                    "folio-feedback-shake border-destructive/45",
                  ratingFeedback?.kind === "hard" &&
                    "border-highlight/45",
                  ratingFeedback?.kind === "correct" &&
                    "folio-feedback-success border-success/45"
                )}
              >
              <CardContent className="p-0 sm:p-0">
                <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3.5 sm:px-6">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    {(currentUnit.item.type !== "multiple_choice" ||
                      showChoices) &&
                    !(currentUnit.kind === "quiz" && currentUnit.matchingPair) ? (
                      <Badge variant="brand">
                        {STUDY_ITEM_TYPE_LABELS[currentUnit.item.type]}
                      </Badge>
                    ) : null}
                    {currentSubject ? (
                      <Badge
                        variant="outline"
                        title={currentSubject.name}
                        className="max-w-full min-w-0"
                      >
                        <span className="truncate">{currentSubject.name}</span>
                      </Badge>
                    ) : null}
                    {currentSrs ? (
                      <Badge
                        variant={
                          currentSrs.mastery === "mastered"
                            ? "success"
                            : currentSrs.mastery === "learning"
                              ? "highlight"
                              : "default"
                        }
                        className="capitalize"
                      >
                        {currentSrs.mastery}
                      </Badge>
                    ) : (
                      <Badge variant="default">New</Badge>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isManualFlashcard ? (
                      <>
                        <IconTooltip label="Edit flashcard">
                          <Button data-requires-online
                            variant="ghost"
                            size="iconSm"
                            aria-label="Edit flashcard"
                            onClick={() => {
                              setEditingCard(currentUnit.item as FlashcardRecord);
                              setEditorOpen(true);
                            }}
                          >
                            <EditIcon className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </IconTooltip>
                        <IconTooltip label="Delete flashcard">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            className="text-destructive-text hover:bg-surface-subtle hover:text-destructive-text"
                            aria-label="Delete flashcard"
                            data-requires-online
                            onClick={() =>
                              setDeletingCard(currentUnit.item as FlashcardRecord)
                            }
                          >
                            <DeleteIcon
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </Button>
                        </IconTooltip>
                      </>
                    ) : null}

                    <IconTooltip
                      label={isBookmarked ? "Remove bookmark" : "Bookmark card"}
                    >
                      <Button
                        variant={isBookmarked ? "soft" : "ghost"}
                        size="iconSm"
                        aria-label={
                          isBookmarked ? "Remove bookmark" : "Bookmark card"
                        }
                        aria-pressed={isBookmarked}
                        onClick={() => {
                          const added = toggleQuestionBookmark(userId, {
                            questionId: currentUnit.sourceId,
                            topicId: currentUnit.topicId,
                            subjectId: currentTopic?.subject_id ?? "",
                          });
                          notifySuccess(
                            added ? "Card bookmarked" : "Bookmark removed"
                          );
                        }}
                      >
                        <Bookmark
                          className={`h-4 w-4 ${isBookmarked ? "fill-current" : ""}`}
                          aria-hidden="true"
                        />
                      </Button>
                    </IconTooltip>
                  </div>
                </div>

                {/* Card Body (body tap reveals non-occlusion cards; occlusion cards use per-mask taps & Reveal button) */}
                <div
                  role={currentUnit.kind !== "occlusion" ? "button" : undefined}
                  tabIndex={currentUnit.kind !== "occlusion" ? 0 : undefined}
                  onClick={
                    currentUnit.kind !== "occlusion" ? toggleReveal : undefined
                  }
                  onKeyDown={
                    currentUnit.kind !== "occlusion"
                      ? (e) => {
                          if (
                            e.target !== e.currentTarget &&
                            (e.target as HTMLElement).closest("button")
                          ) {
                            return;
                          }
                          if (e.key === " " || e.key === "Enter") {
                            e.preventDefault();
                            toggleReveal();
                          }
                        }
                      : undefined
                  }
                  aria-expanded={
                    currentUnit.kind !== "occlusion" ? revealed : undefined
                  }
                  className={cn(
                    "flex w-full flex-col items-center justify-center px-6 sm:min-h-[380px] sm:px-12 sm:py-8 text-center",
                    // Mobile: once the answer shows, hug the content instead of
                    // centering it in a tall fixed box (which left big gaps).
                    revealed && currentUnit.kind !== "occlusion"
                      ? "min-h-0 py-6"
                      : "min-h-[340px] py-8",
                    currentUnit.kind !== "occlusion" &&
                      "transition-colors duration-150 hover:bg-surface-subtle/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                  )}
                >
                  <div className="w-full max-w-2xl">
                    {renderCardStage(currentUnit)}
                  </div>

                  {/* Tapping a card turns it back over. Occlusion cards use taps for
                      their masks, so only they need a Hide answer button. */}
                  {(revealed && currentUnit.kind === "occlusion") ||
                  ratingFeedback ? (
                  <div className="mt-5 flex flex-col items-center gap-2.5 sm:mt-7">
                    {ratingFeedback ? (
                      <div
                        key={ratingFeedback.nonce}
                        role="status"
                        aria-live="polite"
                        className={cn(
                          "folio-icon-pop inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-medium",
                          ratingFeedback.kind === "correct" &&
                            "border-success/35 text-success-text",
                          ratingFeedback.kind === "hard" &&
                            "border-highlight/40 text-highlight-text",
                          ratingFeedback.kind === "incorrect" &&
                            "border-destructive/35 text-destructive-text"
                        )}
                      >
                        {ratingFeedback.kind === "correct" ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {ratingFeedback.rating === "easy"
                              ? "Easy recall"
                              : "Good recall"}
                          </>
                        ) : ratingFeedback.kind === "hard" ? (
                          <>
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {learnUntilMastered ? "Marked hard · Queued" : "Marked hard"}
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {learnUntilMastered ? "Queued for retry" : "Review again"}
                          </>
                        )}
                      </div>
                    ) : null}

                    {revealed && currentUnit.kind === "occlusion" ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleReveal();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-[color,background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Hide answer<span className="hidden sm:inline"> (Space)</span>
                        </span>
                      </button>
                    ) : null}
                  </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>
            </div>

            {/* SM-2 Confidence Rating Bar (shown once answer is revealed) + Navigation */}
            {revealed ? (
              <div
                ref={ratingBarRef}
                className="folio-panel-reveal space-y-2.5"
              >
                <p className="text-center text-xs font-medium text-muted-foreground">
                  How well did you recall this card?
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => handleRate("again")}
                    className="flex min-h-[54px] flex-col items-center justify-center rounded-[12px] border border-destructive/40 px-3 py-2 text-destructive-text transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] hover:bg-surface-subtle cursor-pointer"
                  >
                    <span className="text-sm font-medium">1 · Again</span>
                    <span className="text-xs">
                      {intervalPreview.again}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate("hard")}
                    className="flex min-h-[54px] flex-col items-center justify-center rounded-[12px] border border-highlight/40 px-3 py-2 text-highlight-text transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] hover:bg-surface-subtle cursor-pointer"
                  >
                    <span className="text-sm font-medium">2 · Hard</span>
                    <span className="text-xs">
                      {intervalPreview.hard}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate("good")}
                    className="flex min-h-[54px] flex-col items-center justify-center rounded-[12px] border border-brand/40 px-3 py-2 text-brand-text transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] hover:bg-surface-subtle cursor-pointer"
                  >
                    <span className="text-sm font-medium">3 · Good</span>
                    <span className="text-xs">
                      {intervalPreview.good}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRate("easy")}
                    className="flex min-h-[54px] flex-col items-center justify-center rounded-[12px] border border-success/40 px-3 py-2 text-success-text transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] hover:bg-surface-subtle cursor-pointer"
                  >
                    <span className="text-sm font-medium">4 · Easy</span>
                    <span className="text-xs">
                      {intervalPreview.easy}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                ref={navBarRef}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:flex sm:items-center sm:justify-between"
              >
                <Button
                  variant="outline"
                  onClick={goPrev}
                  disabled={safeIndex === 0}
                  className="min-h-[44px] min-w-0 w-full sm:w-auto gap-1.5 px-3 sm:gap-2 sm:px-5 text-xs min-[380px]:text-sm"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    <span className="min-[420px]:hidden">Prev</span>
                    <span className="hidden min-[420px]:inline">Previous</span>
                  </span>
                </Button>
                <Button
                  onClick={toggleReveal}
                  className="min-h-[44px] min-w-0 gap-1.5 px-4 min-[380px]:px-5 sm:gap-2 sm:px-6 text-xs min-[380px]:text-sm"
                >
                  <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Show answer</span>
                </Button>
                <Button
                  variant="outline"
                  onClick={goNext}
                  disabled={safeIndex >= sessionQueue.length - 1}
                  className="min-h-[44px] min-w-0 w-full sm:w-auto gap-1.5 px-3 sm:gap-2 sm:px-5 text-xs min-[380px]:text-sm"
                >
                  <span className="truncate">Next</span>
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Button>
              </div>
            )}

            <p className="hidden sm:block text-center text-xs text-subtle-foreground">
              Shortcuts: Space reveal · 1 Again · 2 Hard · 3 Good · 4 Easy · ←/→
              navigate · F Focus Mode
            </p>
          </div>
        )}
      </div>

      {/* Unified Deck Filters Adaptive Sheet */}
      <AdaptiveSheet
        open={filtersSheetOpen}
        onOpenChange={setFiltersSheetOpen}
        title="Deck filters"
        description="Narrow your flashcard deck by subjects, topics, or tags."
        size="sm"
        footer={
          <ModalActionFooter>
            <Button
              type="button"
              variant="cancel"
              disabled={activeFilterCount === 0}
              onClick={resetAllFilters}
            >
              Reset filters
            </Button>
            <Button type="button" onClick={() => setFiltersSheetOpen(false)}>
              Done ({queueCounts.all})
            </Button>
          </ModalActionFooter>
        }
      >
        <ConfigRowGroup>
          <AdaptiveMultiSelect
            variant="row"
            label="Subjects"
            sheetTitle="Select subjects"
            options={subjectOptions}
            value={subjectSelection}
            onApply={(next) => {
              setSubjectOverride(next);
              setTopicOverride(selectAllItems());
              setTagSelection(selectAllItems());
              setCustomSession(null);
              resetSessionCursor();
            }}
            allLabel="All subjects"
            emptyLabel="Select subjects"
            singularNoun="subject"
            pluralNoun="subjects"
            icon={SubjectsIcon}
            searchPlaceholder="Search subjects..."
            grouped={false}
          />

          <AdaptiveMultiSelect
            variant="row"
            label="Topics"
            sheetTitle="Select topics"
            options={topicOptions}
            value={topicSelection}
            onApply={(next) => {
              setTopicOverride(next);
              setTagSelection(selectAllItems());
              setCustomSession(null);
              resetSessionCursor();
            }}
            grouped={effectiveSubjectIds.length > 1}
            allLabel="All topics"
            emptyLabel="Select topics"
            singularNoun="topic"
            pluralNoun="topics"
            icon={TopicIcon}
            searchPlaceholder="Search topics or subjects..."
            disabled={topicOptions.length === 0}
          />

          {tagOptions.length > 0 ? (
            <AdaptiveMultiSelect
              variant="row"
              label="Tags"
              sheetTitle="Filter by tags"
              options={tagOptions}
              value={tagSelection}
              onApply={(next) => {
                setTagSelection(next);
                setCustomSession(null);
                resetSessionCursor();
              }}
              allLabel="All tags"
              emptyLabel="Select tags"
              singularNoun="tag"
              pluralNoun="tags"
              icon={Hash}
              searchPlaceholder="Search tags..."
              grouped={false}
            />
          ) : null}
        </ConfigRowGroup>
      </AdaptiveSheet>

      {/* Study Options & Deck Statistics Adaptive Sheet */}
      <AdaptiveSheet
        open={studyOptionsSheetOpen}
        onOpenChange={setStudyOptionsSheetOpen}
        title="Study options"
        description="Configure active recall preferences and inspect deck progress."
        size="sm"
        footer={
          <ModalActionFooter layout="single">
            <Button
              type="button"
              onClick={() => setStudyOptionsSheetOpen(false)}
            >
              Done
            </Button>
          </ModalActionFooter>
        }
      >
        <div className="space-y-5">
          <div className="divide-y divide-border/75 rounded-[24px] border border-border bg-surface-subtle/35">
            <label className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer">
              <div className="flex items-start gap-2.5 min-w-0">
                <Flame
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Learn mode
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Re-queue cards rated Again or Hard until mastered.
                  </p>
                </div>
              </div>
              <Switch
                checked={learnUntilMastered}
                onCheckedChange={setLearnUntilMastered}
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer">
              <div className="flex items-start gap-2.5 min-w-0">
                <ArrowLeftRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Reverse card sides
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Study answers on the front and prompts on the back.
                  </p>
                </div>
              </div>
              <Switch
                checked={reverseDirection}
                onCheckedChange={(checked) => {
                  cancelPendingAdvance();
                  setReverseDirection(checked);
                  setRevealed(false);
                  setCardTransition((prev) => ({
                    nonce: prev.nonce + 1,
                    direction: "reverse",
                  }));
                }}
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer">
              <div className="flex items-start gap-2.5 min-w-0">
                <Eye
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Smart auto-scroll
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Bring rating buttons and new flashcards into view smoothly.
                  </p>
                </div>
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
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer">
              <div className="flex items-start gap-2.5 min-w-0">
                <ListChecks
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Multiple choice
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Show answer choices. When off, the question is on the front
                    and the answer on the back.
                  </p>
                </div>
              </div>
              <Switch
                checked={showChoices}
                onCheckedChange={(checked) => {
                  playSound("navTap");
                  cancelPendingAdvance();
                  setMcSelection(null);
                  setRevealed(false);
                  setQuizPreferences(userId, {
                    ...study.quizPreferences,
                    flashcardChoices: checked,
                  });
                }}
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer">
              <div className="flex items-start gap-2.5 min-w-0">
                <Lightbulb
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Explanations
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Show the explanation or card notes with the answer.
                  </p>
                </div>
              </div>
              <Switch
                checked={showExplanations}
                onCheckedChange={(checked) => {
                  playSound("navTap");
                  setQuizPreferences(userId, {
                    ...study.quizPreferences,
                    flashcardExplanations: checked,
                  });
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={sessionQueue.length < 2}
              onClick={() => {
                rebuildQueue(queueFilter, tagFilteredUnits, true);
                setStudyOptionsSheetOpen(false);
                notifySuccess("Deck shuffled");
              }}
              className="h-10 rounded-full text-xs"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              Shuffle deck
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={!currentUnit}
              onClick={() => {
                setStudyOptionsSheetOpen(false);
                setFocusMode(true);
              }}
              className="h-10 rounded-full text-xs"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              Focus mode
            </Button>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Deck statistics
            </p>
            <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
              <div className="rounded-[12px] border border-border bg-surface-subtle/55 px-2 py-2.5">
                <p className="text-base font-medium text-foreground">
                  {queueCounts.all}
                </p>
                <p className="text-xs text-muted-foreground">Total</p>
              </div>
              <div className="rounded-[12px] border border-border bg-surface-subtle/55 px-2 py-2.5">
                <p className="text-base font-medium text-success-text">
                  {queueCounts.mastered}
                </p>
                <p className="text-xs text-muted-foreground">Mastered</p>
              </div>
              <div className="rounded-[12px] border border-border bg-surface-subtle/55 px-2 py-2.5">
                <p className="text-base font-medium text-brand-text">
                  {queueCounts.due}
                </p>
                <p className="text-xs text-muted-foreground">Due</p>
              </div>
              <div className="rounded-[12px] border border-border bg-surface-subtle/55 px-2 py-2.5">
                <p className="text-base font-medium text-highlight-text">
                  {queueCounts.difficult}
                </p>
                <p className="text-xs text-muted-foreground">Difficult</p>
              </div>
            </div>
          </div>
        </div>
      </AdaptiveSheet>

      {/* Create / Edit Manual Flashcard Modal */}
      {editorOpen && catalog ? (
        <FlashcardEditorDialog
          key={editingCard ? `edit-fc-${editingCard.id}` : "new-fc"}
          open={editorOpen}
          onOpenChange={setEditorOpen}
          userId={userId}
          subjects={catalog.subjects}
          topics={catalog.topics}
          defaultTopicId={
            targetTopicIds.length === 1
              ? targetTopicIds[0]
              : availableTopics[0]?.id
          }
          editingCard={editingCard}
          onSaved={() => {
            void refreshCatalog();
            setReloadNonce((n) => n + 1);
          }}
        />
      ) : null}

      {/* Delete Manual Flashcard Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingCard)}
        onOpenChange={(open) => !open && setDeletingCard(null)}
        tone="destructive"
        icon={DeleteIcon}
        title="Delete flashcard?"
        description="This manual flashcard will be permanently removed from your deck."
        confirmLabel="Delete flashcard"
        loadingLabel="Deleting..."
        onConfirm={handleDeleteManualCard}
      />
    </div>
  );
}
