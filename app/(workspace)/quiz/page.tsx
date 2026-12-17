"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight, Clock, Play, SlidersHorizontal } from "lucide-react";
import {
  DeleteIcon,
  PracticeQuizIcon,
  QuestionsIcon,
  RotationUnseenIcon,
  SettingsIcon,
  SubjectsIcon,
  TopicIcon,
} from "@/components/icons/folion-icons";
import {
  useCatalog,
  useSuppressFloatingDock,
} from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  getCachedQuizQuestionIdsByTopic,
  loadQuestionSelectionIndex,
  loadQuestionsByIds,
  type QuestionSelectionIndexEntry,
} from "@/lib/cache/repository";
import { evaluateQuizSession, generateQuizSession } from "@/lib/quiz/engine";
import {
  appendQuizHistory,
  clearQuizHistory,
  getQuizReport,
  getQuizReports,
  saveQuizReport,
  recordMistakes,
  recordQuestionAnswers,
  saveActiveQuizSession,
} from "@/lib/storage/local-store";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyError, notifyInfo, notifySuccess } from "@/lib/ui/toast";
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type QuestionType,
} from "@/types/database";
import {
  clampQuestionCount,
  computeQuestionCountBounds,
} from "@/lib/quiz/question-count";
import {
  computeCatalogPoolCoverage,
  computeExactPoolCoverage,
  getDefaultSelectionMode,
  selectRotatedQuestions,
} from "@/lib/quiz/rotation";
import type {
  ActiveQuizSession,
  CompletedQuizReport,
  QuizConfig,
  QuizMode,
  QuizSelectionMode,
} from "@/types/quiz";
import { QuestionCountSelector } from "@/components/quiz/question-count-selector";
import {
  QuestionSelectionSelector,
  SELECTION_MODE_LABELS,
} from "@/components/quiz/question-selection-selector";
import { QuizPlayer } from "@/components/quiz/quiz-player";
import { QuizResults } from "@/components/quiz/quiz-results";
import { AdaptiveMultiSelect } from "@/components/ui/adaptive-multi-select";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { ConfigRow, ConfigRowGroup } from "@/components/ui/config-row";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import {
  classifySelection,
  createCustomSelection,
  resolveSelectedIds,
  selectAllItems,
  type MultiSelectOption,
  type MultiSelectionState,
} from "@/lib/ui/multi-select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { QuizSetupSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
} from "@/components/layout/page-header";
import { cn, formatElapsedDuration, formatRelativeDate } from "@/lib/utils";

const TIME_LIMIT_OPTIONS: Array<{ label: string; value: string }> = [
  { label: "No time limit", value: "none" },
  { label: "5 minutes", value: "5" },
  { label: "10 minutes", value: "10" },
  { label: "15 minutes", value: "15" },
  { label: "30 minutes", value: "30" },
  { label: "45 minutes", value: "45" },
  { label: "60 minutes", value: "60" },
];

function PracticeQuizContent() {
  const searchParams = useSearchParams();
  const initialSubjectParam = searchParams.get("subject");
  const initialTopicParam = searchParams.get("topic");
  const sourceParam = searchParams.get("source");
  const modeParam = searchParams.get("mode");

  const {
    userId,
    catalog,
    loading,
    subjectById,
    topicById,
    topicsBySubject,
    questionCountByTopic,
    questionCountBySubject,
  } = useCatalog();
  const study = useLocalStudy();

  const [subjectSelectionOverride, setSubjectSelectionOverride] =
    React.useState<MultiSelectionState | null>(null);
  const [topicSelectionOverride, setTopicSelectionOverride] =
    React.useState<MultiSelectionState | null>(null);
  const [showAllRecentSessions, setShowAllRecentSessions] =
    React.useState(false);
  const [questionTypeSelection, setQuestionTypeSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [selectionSheetOpen, setSelectionSheetOpen] = React.useState(false);
  const [draftSelectionMode, setDraftSelectionMode] =
    React.useState<QuizSelectionMode>("unseen_first");
  const [countSheetOpen, setCountSheetOpen] = React.useState(false);
  const [draftQuestionCount, setDraftQuestionCount] = React.useState<number>(20);
  const [questionCountOverride, setQuestionCountOverride] = React.useState<
    number | null
  >(null);
  const [randomizeOverride, setRandomizeOverride] = React.useState<
    boolean | null
  >(null);
  const [shuffleOverride, setShuffleOverride] = React.useState<boolean | null>(
    null
  );
  const [timeLimitOverride, setTimeLimitOverride] = React.useState<
    number | null | undefined
  >(undefined);
  const [modeOverride, setModeOverride] = React.useState<QuizMode | null>(null);
  const [selectionModeOverride, setSelectionModeOverride] =
    React.useState<QuizSelectionMode | null>(null);

  const [starting, setStarting] = React.useState(false);
  const [clearHistoryOpen, setClearHistoryOpen] = React.useState(false);
  const [localSession, setLocalSession] =
    React.useState<ActiveQuizSession | null>(null);
  const [sessionDismissed, setSessionDismissed] = React.useState(false);
  const [completedReport, setCompletedReport] =
    React.useState<CompletedQuizReport | null>(null);
  const [scopedIndex, setScopedIndex] = React.useState<{
    scopeKey: string;
    entries: QuestionSelectionIndexEntry[];
    failed: boolean;
  } | null>(null);
  const [cachedIdsByTopic, setCachedIdsByTopic] = React.useState<
    Map<string, Set<string>>
  >(() => new Map());
  const autoLaunchDoneRef = React.useRef(false);

  const initialTopicObj =
    initialTopicParam && topicById.has(initialTopicParam)
      ? topicById.get(initialTopicParam)!
      : null;

  const subjectSelection: MultiSelectionState = React.useMemo(() => {
    if (subjectSelectionOverride) return subjectSelectionOverride;
    if (initialTopicObj?.subject_id) {
      return { mode: "custom", ids: [initialTopicObj.subject_id] };
    }
    if (initialSubjectParam && subjectById.has(initialSubjectParam)) {
      return { mode: "custom", ids: [initialSubjectParam] };
    }
    return { mode: "all" };
  }, [
    subjectSelectionOverride,
    initialTopicObj,
    initialSubjectParam,
    subjectById,
  ]);

  const topicSelection: MultiSelectionState = React.useMemo(() => {
    if (topicSelectionOverride) return topicSelectionOverride;
    if (initialTopicObj) {
      return { mode: "custom", ids: [initialTopicObj.id] };
    }
    return { mode: "all" };
  }, [topicSelectionOverride, initialTopicObj]);

  const initialUrlMode: QuizMode | null =
    modeParam === "exam" || modeParam === "practice" ? modeParam : null;
  const mode: QuizMode =
    modeOverride ?? initialUrlMode ?? study.quizPreferences.defaultMode;
  const selectionMode: QuizSelectionMode =
    selectionModeOverride ?? getDefaultSelectionMode(mode);
  const questionCount: number =
    questionCountOverride ?? study.quizPreferences.defaultQuestionCount;
  const randomizeOrder: boolean =
    randomizeOverride ?? study.quizPreferences.randomizeOrder;
  const shuffleChoices: boolean =
    shuffleOverride ?? study.quizPreferences.shuffleChoices;
  const timeLimitMinutes: number | null =
    timeLimitOverride !== undefined
      ? timeLimitOverride
      : study.quizPreferences.defaultTimeLimitMinutes;

  const activeSession =
    localSession ??
    (!sessionDismissed && !sourceParam && !completedReport
      ? study.activeQuiz
      : null);

  useSuppressFloatingDock(Boolean(activeSession));

  React.useEffect(() => {
    if (
      !study.hydrated ||
      !sourceParam ||
      autoLaunchDoneRef.current ||
      !catalog
    ) {
      return;
    }

    const filterSubject = initialSubjectParam || "all";
    const filterTopic = initialTopicParam || "all";

    const launchSpecial = async () => {
      autoLaunchDoneRef.current = true;
      setStarting(true);
      try {
        let targetIds: string[] = [];
        let label = "Focused Practice";

        if (sourceParam === "mistakes") {
          targetIds = study.mistakes
            .filter(
              (m) =>
                (filterSubject === "all" || m.subjectId === filterSubject) &&
                (filterTopic === "all" || m.topicId === filterTopic)
            )
            .map((m) => m.questionId);
          label = "Mistakes Review";
        } else if (sourceParam === "bookmarks") {
          targetIds = study.bookmarkedQuestions
            .filter((b) => filterSubject === "all" || b.subjectId === filterSubject)
            .map((b) => b.questionId);
          label = "Bookmarked Questions";
        }

        if (targetIds.length === 0) {
          notifyError("No saved questions available for this session.");
          return;
        }

        const { questions } = await loadQuestionsByIds(userId, targetIds);
        if (questions.length === 0) {
          notifyError(
            "Unable to start session",
            "Saved questions could not be loaded because they may have been deleted."
          );
          return;
        }

        const config: QuizConfig = {
          subjectId: filterSubject,
          topicIds: [],
          questionTypes: [...QUESTION_TYPES],
          questionCount: questions.length,
          selectionMode:
            sourceParam === "mistakes" ? "mistakes_first" : "randomized",
          randomizeOrder: true,
          shuffleChoices: true,
          timeLimitMinutes: null,
          mode: "practice",
        };
        const session = generateQuizSession(questions, config, {
          sourceLabel: label,
          questionHistory: study.questionHistory,
          mistakes: study.mistakes,
        });
        saveActiveQuizSession(userId, session);
        setCompletedReport(null);
        setSessionDismissed(false);
        setLocalSession(session);
      } catch (err) {
        notifyError("Could not load questions for practice", err);
      } finally {
        setStarting(false);
      }
    };

    void launchSpecial();
  }, [
    userId,
    study.hydrated,
    study.mistakes,
    study.questionHistory,
    study.bookmarkedQuestions,
    sourceParam,
    initialSubjectParam,
    initialTopicParam,
    catalog,
  ]);

  const subjectOptions: MultiSelectOption[] = React.useMemo(() => {
    return (catalog?.subjects ?? []).map((subject) => {
      const count = questionCountBySubject.get(subject.id) ?? 0;
      const topicCount = topicsBySubject.get(subject.id)?.length ?? 0;
      return {
        id: subject.id,
        label: subject.name,
        meta: `${topicCount} ${topicCount === 1 ? "topic" : "topics"}`,
        count,
        disabled: count === 0,
      };
    });
  }, [catalog, questionCountBySubject, topicsBySubject]);

  const eligibleSubjectIds = React.useMemo(
    () => subjectOptions.filter((o) => !o.disabled).map((o) => o.id),
    [subjectOptions]
  );

  const effectiveSubjectIds = React.useMemo(
    () => resolveSelectedIds(subjectSelection, eligibleSubjectIds),
    [subjectSelection, eligibleSubjectIds]
  );

  const availableTopics = React.useMemo(() => {
    if (!catalog || effectiveSubjectIds.length === 0) return [];
    if (subjectSelection.mode === "all") return catalog.topics;
    const allowed = new Set(effectiveSubjectIds);
    return catalog.topics.filter((t) => allowed.has(t.subject_id));
  }, [catalog, effectiveSubjectIds, subjectSelection.mode]);

  const topicOptions: MultiSelectOption[] = React.useMemo(() => {
    return availableTopics.map((topic) => {
      const count = questionCountByTopic.get(topic.id) ?? 0;
      const subjectName = subjectById.get(topic.subject_id)?.name ?? "Subject";
      return {
        id: topic.id,
        label: topic.name,
        groupId: topic.subject_id,
        groupLabel: subjectName,
        meta: subjectName,
        count,
        disabled: count === 0,
      };
    });
  }, [availableTopics, questionCountByTopic, subjectById]);

  const eligibleTopicIds = React.useMemo(
    () => topicOptions.filter((o) => !o.disabled).map((o) => o.id),
    [topicOptions]
  );

  const effectiveTopicIds = React.useMemo(
    () => resolveSelectedIds(topicSelection, eligibleTopicIds),
    [topicSelection, eligibleTopicIds]
  );

  const effectiveScopeKey = React.useMemo(
    () => [...effectiveTopicIds].sort().join(","),
    [effectiveTopicIds]
  );

  const catalogTopicQuestionTotal = React.useMemo(() => {
    return effectiveTopicIds.reduce(
      (sum, tid) => sum + (questionCountByTopic.get(tid) ?? 0),
      0
    );
  }, [effectiveTopicIds, questionCountByTopic]);

  const selectedTypes = React.useMemo(
    () =>
      resolveSelectedIds(
        questionTypeSelection,
        QUESTION_TYPES
      ) as QuestionType[],
    [questionTypeSelection]
  );

  const allTypesSelected = selectedTypes.length === QUESTION_TYPES.length;
  const hasScopedIndexForCurrentScope =
    scopedIndex !== null && scopedIndex.scopeKey === effectiveScopeKey;
  const isLoadingTypeAvailability =
    !allTypesSelected &&
    selectedTypes.length > 0 &&
    catalogTopicQuestionTotal > 0 &&
    !hasScopedIndexForCurrentScope;

  // Question counts per type for the current scope; null while unknown.
  const typeCounts = React.useMemo<Map<QuestionType, number> | null>(() => {
    if (!hasScopedIndexForCurrentScope || !scopedIndex || scopedIndex.failed) {
      return null;
    }
    const counts = new Map<QuestionType, number>();
    for (const entry of scopedIndex.entries) {
      counts.set(entry.type, (counts.get(entry.type) ?? 0) + 1);
    }
    return counts;
  }, [hasScopedIndexForCurrentScope, scopedIndex]);

  // Types that have questions in scope (all types while counts are unknown).
  const availableTypes = React.useMemo<QuestionType[]>(
    () =>
      typeCounts
        ? QUESTION_TYPES.filter((t) => (typeCounts.get(t) ?? 0) > 0)
        : [...QUESTION_TYPES],
    [typeCounts]
  );

  // Chips: available types, plus any selected type so it can be turned off.
  const typeChips = React.useMemo<QuestionType[]>(
    () =>
      QUESTION_TYPES.filter(
        (t) =>
          availableTypes.includes(t) ||
          (!allTypesSelected && selectedTypes.includes(t))
      ),
    [availableTypes, allTypesSelected, selectedTypes]
  );

  const handleSelectAllTypes = () => {
    setQuestionTypeSelection(selectAllItems());
  };

  const handleToggleType = (type: QuestionType) => {
    setQuestionTypeSelection((prev) => {
      if (prev.mode === "all") {
        return createCustomSelection([type], QUESTION_TYPES);
      }
      const current = resolveSelectedIds(prev, QUESTION_TYPES);
      const next = current.includes(type)
        ? current.filter((t) => t !== type)
        : [...current, type];
      const coversAvailable =
        availableTypes.length > 0 &&
        availableTypes.every((t) => next.includes(t));
      if (next.length === 0 || coversAvailable) return selectAllItems();
      return createCustomSelection(next, QUESTION_TYPES);
    });
  };

  const subjectIdByTopic = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const topic of catalog?.topics ?? []) {
      map.set(topic.id, topic.subject_id);
    }
    return map;
  }, [catalog]);

  // Read already-cached IndexedDB topic question IDs locally (zero network requests)
  // so the pool coverage indicator excludes deleted questions in cached topics.
  React.useEffect(() => {
    if (!catalog || effectiveTopicIds.length === 0) return;
    let cancelled = false;
    void getCachedQuizQuestionIdsByTopic(userId, effectiveTopicIds)
      .then((map) => {
        if (!cancelled) setCachedIdsByTopic(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, catalog, effectiveScopeKey, effectiveTopicIds]);

  // Hydrate ONLY lightweight scalar index (id, topic_id, type, created_at) when
  // question-type filtering narrows the scope — 95%+ smaller than full payloads,
  // zero requests while dragging slider or toggling selection modes.
  React.useEffect(() => {
    if (
      !catalog ||
      catalogTopicQuestionTotal === 0 ||
      effectiveTopicIds.length === 0 ||
      hasScopedIndexForCurrentScope
    ) {
      return;
    }

    let cancelled = false;
    void loadQuestionSelectionIndex(userId, effectiveTopicIds, catalog)
      .then(({ entries }) => {
        if (cancelled) return;
        setScopedIndex({
          scopeKey: effectiveScopeKey,
          entries,
          failed: false,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setScopedIndex({
          scopeKey: effectiveScopeKey,
          entries: [],
          failed: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    catalog,
    catalogTopicQuestionTotal,
    effectiveScopeKey,
    effectiveTopicIds,
    hasScopedIndexForCurrentScope,
    userId,
  ]);

  const filteredScopedIndex = React.useMemo(() => {
    if (!hasScopedIndexForCurrentScope || !scopedIndex || scopedIndex.failed) {
      return null;
    }
    const typeSet = new Set(selectedTypes);
    return scopedIndex.entries.filter((entry) => typeSet.has(entry.type));
  }, [hasScopedIndexForCurrentScope, scopedIndex, selectedTypes]);

  const availableEligibleQuestions = React.useMemo(() => {
    if (catalogTopicQuestionTotal === 0 || selectedTypes.length === 0) return 0;
    if (allTypesSelected) return catalogTopicQuestionTotal;
    if (filteredScopedIndex !== null) return filteredScopedIndex.length;
    return catalogTopicQuestionTotal;
  }, [
    allTypesSelected,
    selectedTypes.length,
    catalogTopicQuestionTotal,
    filteredScopedIndex,
  ]);

  const poolCoverage = React.useMemo(() => {
    if (filteredScopedIndex !== null) {
      return computeExactPoolCoverage(filteredScopedIndex, {
        questionHistory: study.questionHistory,
        mistakes: study.mistakes,
      });
    }
    return computeCatalogPoolCoverage({
      topicIds: effectiveTopicIds,
      questionCountByTopic,
      cachedIdsByTopic,
      questionHistory: study.questionHistory,
      mistakes: study.mistakes,
    });
  }, [
    filteredScopedIndex,
    effectiveTopicIds,
    questionCountByTopic,
    cachedIdsByTopic,
    study.questionHistory,
    study.mistakes,
  ]);

  const countBounds = React.useMemo(
    () => computeQuestionCountBounds(availableEligibleQuestions),
    [availableEligibleQuestions]
  );

  const effectiveQuestionCount = clampQuestionCount(
    questionCount,
    countBounds.maximumQuestions
  );

  const handleApplySubjects = (nextSubjects: MultiSelectionState) => {
    setSubjectSelectionOverride(nextSubjects);
    // Automatically include all eligible topics in the newly chosen subject scope
    setTopicSelectionOverride({ mode: "all" });
  };

  const handleApplyTopics = (nextTopics: MultiSelectionState) => {
    setTopicSelectionOverride(nextTopics);
  };

  const handleOpenSelectionSheet = () => {
    setDraftSelectionMode(selectionMode);
    setSelectionSheetOpen(true);
  };

  const handleApplySelectionSheet = () => {
    setSelectionModeOverride(draftSelectionMode);
    setSelectionSheetOpen(false);
  };

  const handleOpenCountSheet = () => {
    setDraftQuestionCount(effectiveQuestionCount);
    setCountSheetOpen(true);
  };

  const handleApplyCountSheet = () => {
    setQuestionCountOverride(
      clampQuestionCount(draftQuestionCount, countBounds.maximumQuestions)
    );
    setCountSheetOpen(false);
  };

  const topicStatus = React.useMemo(
    () => classifySelection(topicSelection, eligibleTopicIds),
    [topicSelection, eligibleTopicIds]
  );

  const topicRowValue = React.useMemo(() => {
    if (effectiveSubjectIds.length === 0) return "Select subject";
    if (eligibleTopicIds.length === 0) return "No topics";
    if (topicStatus === "all") {
      return eligibleTopicIds.length === 1
        ? (topicOptions.find((t) => t.id === eligibleTopicIds[0])?.label ?? "1 topic")
        : `All ${eligibleTopicIds.length} topics`;
    }
    if (topicStatus === "none") return "Select topics";
    if (effectiveTopicIds.length === 1) {
      return (
        topicOptions.find((t) => t.id === effectiveTopicIds[0])?.label ??
        "1 topic"
      );
    }
    return `${effectiveTopicIds.length} of ${eligibleTopicIds.length} topics`;
  }, [
    effectiveSubjectIds.length,
    eligibleTopicIds,
    topicStatus,
    topicOptions,
    effectiveTopicIds,
  ]);

  const selectionRowHint = React.useMemo(() => {
    if (poolCoverage.total <= 0) return undefined;
    if (selectionMode === "unseen_first") {
      return `${poolCoverage.unseen} unseen of ${poolCoverage.total}`;
    }
    if (selectionMode === "mistakes_first") {
      return poolCoverage.mistakesInScope > 0
        ? `${poolCoverage.mistakesInScope} previously incorrect ${poolCoverage.mistakesInScope === 1 ? "question" : "questions"} queued`
        : "No previously incorrect questions in scope";
    }
    return `${poolCoverage.reviewed} of ${poolCoverage.total} reviewed`;
  }, [poolCoverage, selectionMode]);

  const handleStartQuiz = async () => {
    if (starting) return;
    if (effectiveTopicIds.length === 0) {
      notifyError("No topics available for the selected subject.");
      return;
    }
    if (!countBounds.hasQuestions || effectiveQuestionCount <= 0) {
      notifyError(
        "No eligible questions",
        "Adjust your subject, topics, or question types to include at least one question."
      );
      return;
    }

    setStarting(true);
    try {
      // Stage 1: Load ultra-lightweight scalar index (id, topic_id, type, created_at)
      // — avoids downloading hundreds/thousands of full question payloads just to pick <= 100
      let indexEntries: QuestionSelectionIndexEntry[];
      let indexOfflineFallback = false;

      if (hasScopedIndexForCurrentScope && scopedIndex && !scopedIndex.failed) {
        indexEntries = scopedIndex.entries;
      } else {
        const indexRes = await loadQuestionSelectionIndex(
          userId,
          effectiveTopicIds,
          catalog
        );
        indexEntries = indexRes.entries;
        indexOfflineFallback = indexRes.offlineFallback;
        setScopedIndex({
          scopeKey: effectiveScopeKey,
          entries: indexEntries,
          failed: false,
        });
      }

      // Apply Smart Question Rotation on the lightweight eligible index
      const rotation = selectRotatedQuestions(indexEntries, {
        mode: selectionMode,
        requestedCount: effectiveQuestionCount,
        topicIds: effectiveTopicIds,
        questionTypes: selectedTypes,
        randomizeOrder,
        questionHistory: study.questionHistory,
        mistakes: study.mistakes,
        subjectIdByTopic,
      });

      if (rotation.selected.length === 0) {
        notifyError(
          "No matching questions",
          "Try selecting additional topics or question types."
        );
        return;
      }

      // Stage 2: Fetch full question payloads ONLY for the <= 100 selected IDs
      // (reusing IndexedDB cache first in one single batched query)
      const selectedIds = rotation.selected.map((entry) => entry.id);
      const { questions: selectedQuestions, offlineFallback: payloadOffline } =
        await loadQuestionsByIds(userId, selectedIds);

      if (indexOfflineFallback || payloadOffline) {
        notifyInfo("Offline cache active", {
          description: "Using locally cached questions for this session.",
        });
      }

      if (selectedQuestions.length === 0) {
        notifyError(
          "Unable to load selected questions",
          "Check your connection or refresh your study library and try again."
        );
        return;
      }

      const singleSubjectId =
        subjectSelection.mode === "custom" && effectiveSubjectIds.length === 1
          ? effectiveSubjectIds[0]!
          : "all";

      const subjectLabel =
        subjectSelection.mode === "all"
          ? "All Subjects"
          : effectiveSubjectIds.length === 1
            ? subjectById.get(effectiveSubjectIds[0]!)?.name ?? "Selected Subject"
            : `${effectiveSubjectIds.length} Subjects`;

      const sourceLabel =
        topicSelection.mode === "custom" && effectiveTopicIds.length === 1
          ? `${subjectLabel} · ${topicById.get(effectiveTopicIds[0]!)?.name ?? ""}`
          : topicSelection.mode === "custom" && effectiveTopicIds.length > 1
            ? `${subjectLabel} (${effectiveTopicIds.length} topics)`
            : subjectLabel;

      const config: QuizConfig = {
        subjectId: singleSubjectId,
        topicIds: effectiveTopicIds,
        questionTypes: selectedTypes,
        questionCount: selectedQuestions.length,
        selectionMode,
        randomizeOrder,
        shuffleChoices,
        timeLimitMinutes,
        mode,
      };

      const session = generateQuizSession(selectedQuestions, config, {
        sourceLabel,
        preservePoolOrder: true,
      });
      saveActiveQuizSession(userId, session);
      setCompletedReport(null);
      setSessionDismissed(false);
      setLocalSession(session);
    } catch (err) {
      notifyError("Unable to start quiz", err);
    } finally {
      setStarting(false);
    }
  };

  const handleUpdateSession = React.useCallback(
    (next: ActiveQuizSession) => {
      setLocalSession(next);
      saveActiveQuizSession(userId, next);
    },
    [userId, setLocalSession]
  );

  // Recent sessions whose full report is saved can be reopened for review.
  const reviewableReportIds = React.useMemo(
    () =>
      study.quizHistory.length === 0
        ? new Set<string>()
        : new Set(getQuizReports(userId).map((report) => report.summary.id)),
    // quizHistory changes whenever a session is saved, which re-reads reports.
    [userId, study.quizHistory]
  );

  const handleOpenPastReport = (reportId: string) => {
    const report = getQuizReport(userId, reportId);
    if (!report) {
      notifyError(
        "Review unavailable",
        "This session's answers are no longer saved on this device."
      );
      return;
    }
    playSound("navTap");
    setCompletedReport(report);
  };

  const handleSubmitQuiz = React.useCallback(
    (
      finalSession: ActiveQuizSession,
      options?: { reason?: "manual" | "timeout" }
    ) => {
      const subjectLabel =
        finalSession.sourceLabel ||
        (finalSession.config.subjectId === "all"
          ? "All Subjects"
          : subjectById.get(finalSession.config.subjectId)?.name ?? "Quiz");

      const report = evaluateQuizSession(finalSession, subjectLabel);

      // Play signature perfectScore or warm quizComplete on manual submission
      // (timeout auto-submission already played the dedicated timeExpired chime)
      if (options?.reason !== "timeout") {
        const isPerfect =
          report.summary.totalQuestions > 0 && report.summary.percentage === 100;
        playSound(isPerfect ? "perfectScore" : "quizComplete", {
          dedupeKey: `quiz-complete:${report.summary.id}`,
          dedupeWindowMs: 5000,
        });
      }

      appendQuizHistory(userId, report.summary);

      // Record per-question answer history strictly for ACTUALLY ANSWERED questions
      // (skipping unanswered/displayed-only questions and deduplicating checked Practice items)
      const alreadyRecorded = new Set(finalSession.recordedHistoryIds ?? []);
      const answeredEntries: Array<{
        questionId: string;
        topicId: string;
        subjectId: string;
        isCorrect: boolean;
      }> = [];

      for (const question of finalSession.questions) {
        if (alreadyRecorded.has(question.id)) continue;
        const result = report.results[question.id];
        if (!result?.isAnswered) continue;
        const topic = topicById.get(question.topic_id);
        answeredEntries.push({
          questionId: question.id,
          topicId: question.topic_id,
          subjectId: topic?.subject_id ?? "",
          isCorrect: result.isCorrect,
        });
      }
      if (answeredEntries.length > 0) {
        recordQuestionAnswers(userId, answeredEntries, report.summary.completedAt);
      }

      // Record mistakes only for actually answered incorrect questions so skipped
      // or displayed-only questions never falsely mark themselves as seen/missed
      const answeredWrongIds = report.summary.incorrectQuestionIds.filter(
        (qid) => Boolean(report.results[qid]?.isAnswered)
      );
      if (answeredWrongIds.length > 0) {
        const missedEntries = answeredWrongIds.map((qid) => {
          const q = finalSession.questions.find((item) => item.id === qid);
          const topic = q ? topicById.get(q.topic_id) : undefined;
          return {
            questionId: qid,
            topicId: q?.topic_id ?? "",
            subjectId: topic?.subject_id ?? "",
          };
        });
        recordMistakes(userId, missedEntries);
      }

      saveActiveQuizSession(userId, null);
      // Save the full report after the finished session is cleared (frees space).
      if (!saveQuizReport(userId, report)) {
        notifyError(
          "Couldn't save this quiz for review",
          "Your browser storage is full, so this session can't be reopened later."
        );
      }
      setLocalSession(null);
      setCompletedReport(report);
    },
    [userId, subjectById, topicById, setLocalSession, setCompletedReport]
  );

  const handleDiscardQuiz = React.useCallback(() => {
    saveActiveQuizSession(userId, null);
    setSessionDismissed(true);
    setLocalSession(null);
    notifyInfo("Quiz attempt discarded");
  }, [userId, setSessionDismissed, setLocalSession]);

  const handleRestartQuiz = React.useCallback(() => {
    if (!activeSession) return;
    const restarted: ActiveQuizSession = {
      ...activeSession,
      startedAt: Date.now(),
      elapsedSeconds: 0,
      remainingSeconds:
        activeSession.config.timeLimitMinutes !== null
          ? activeSession.config.timeLimitMinutes * 60
          : null,
      currentIndex: 0,
      answers: {},
      checkedIds: [],
      recordedHistoryIds: [],
    };
    saveActiveQuizSession(userId, restarted);
    setLocalSession(restarted);
    notifyInfo("Quiz restarted");
  }, [activeSession, userId, setLocalSession]);

  const handleRetakeAll = () => {
    if (!completedReport) return;
    const session = generateQuizSession(
      completedReport.questions,
      {
        ...completedReport.config,
        questionCount: completedReport.questions.length,
      },
      { sourceLabel: completedReport.summary.subjectLabel }
    );
    saveActiveQuizSession(userId, session);
    setCompletedReport(null);
    setSessionDismissed(false);
    setLocalSession(session);
  };

  const handleRetakeIncorrect = () => {
    if (!completedReport) return;
    const missedSet = new Set(completedReport.summary.incorrectQuestionIds);
    const missedQuestions = completedReport.questions.filter((q) =>
      missedSet.has(q.id)
    );
    if (missedQuestions.length === 0) return;
    const session = generateQuizSession(
      missedQuestions,
      {
        ...completedReport.config,
        mode: "practice",
        questionCount: missedQuestions.length,
        timeLimitMinutes: null,
      },
      {
        sourceLabel: / · (Missed|Incorrect)$/.test(
          completedReport.summary.subjectLabel
        )
          ? completedReport.summary.subjectLabel.replace(/ · Missed$/, " · Incorrect")
          : `${completedReport.summary.subjectLabel} · Incorrect`,
      }
    );
    // Incorrect questions come back until each one is answered correctly.
    session.repeatUntilCorrect = true;
    saveActiveQuizSession(userId, session);
    setCompletedReport(null);
    setSessionDismissed(false);
    setLocalSession(session);
  };

  if (activeSession) {
    return (
      <QuizPlayer
        session={activeSession}
        onUpdateSession={handleUpdateSession}
        onSubmitQuiz={handleSubmitQuiz}
        onDiscardQuiz={handleDiscardQuiz}
        onRestartQuiz={handleRestartQuiz}
      />
    );
  }

  if (completedReport) {
    return (
      <QuizResults
        report={completedReport}
        onRetakeAll={handleRetakeAll}
        onRetakeIncorrect={handleRetakeIncorrect}
        onNewQuiz={() => setCompletedReport(null)}
      />
    );
  }

  if (loading && !catalog) {
    return <QuizSetupSkeleton />;
  }

  if (!catalog || catalog.totals.questions === 0) {
    return (
      <EmptyState
        icon={PracticeQuizIcon}
        title="No questions in your question bank yet"
        description="Open any topic under Subjects or use Smart Import to add questions via JSON or Plain Text."
        action={
          <Button asChild>
            <Link href="/subjects" prefetch={false}>
              Go to Subjects
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className={cn("mx-auto w-full max-w-[1040px]", PAGE_STACK_CLASS)}>
      <h1 className="sr-only">Practice Quiz</h1>

      <div className={cn("grid grid-cols-1 lg:grid-cols-12 items-start", CARD_GRID_GAP_CLASS)}>
        <div className="lg:col-span-8 space-y-3.5">
          {/* Compact Mode Segmented Switcher */}
          <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5 sm:text-left">
            <div
              role="group"
              aria-label="Assessment mode"
              className="inline-flex items-center gap-0.5 rounded-full border border-border-strong/65 bg-muted/75 p-1 shadow-[inset_0_1px_2px_rgba(17,17,24,0.05)] dark:border-border dark:bg-surface-subtle dark:shadow-none"
            >
              {(
                [
                  { id: "practice", label: "Practice" },
                  { id: "exam", label: "Exam" },
                ] as const
              ).map((item) => {
                const selected = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setModeOverride(item.id)}
                    aria-pressed={selected}
                    className={cn(
                      "min-h-[34px] rounded-full border px-4 text-xs sm:text-[13px] transition-[color,background-color,border-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-border-strong/75 bg-card font-semibold text-foreground shadow-[0_1px_3px_rgba(17,17,24,0.1)] dark:border-border-strong dark:bg-card dark:shadow-[0_1px_3px_rgba(0,0,0,0.4)]"
                        : "border-transparent font-medium text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-muted-foreground">
              {mode === "exam"
                ? "Answers hidden until submission"
                : "Instant feedback & explanations"}
            </p>
          </div>

          {/* Question type chips: pick what to review in one tap */}
          <section aria-labelledby="quiz-type-chips-label" className="space-y-2">
            <h2
              id="quiz-type-chips-label"
              className="flex items-center gap-1.5 px-0.5 text-xs font-semibold text-muted-foreground"
            >
              <QuestionsIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Question types
            </h2>
            <div
              role="group"
              aria-labelledby="quiz-type-chips-label"
              className="-mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4 folio-no-scrollbar sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0"
            >
              <button
                type="button"
                aria-pressed={allTypesSelected}
                onClick={handleSelectAllTypes}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:min-h-9 sm:text-[13px]",
                  allTypesSelected
                    ? "border border-primary bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                )}
              >
                <span>All</span>
                {catalogTopicQuestionTotal > 0 ? (
                  <span className="tabular-nums opacity-75">
                    {catalogTopicQuestionTotal}
                  </span>
                ) : null}
              </button>
              {typeChips.map((type) => {
                const selected = !allTypesSelected && selectedTypes.includes(type);
                const count = typeCounts?.get(type);
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleToggleType(type)}
                    className={cn(
                      "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:min-h-9 sm:text-[13px]",
                      selected
                        ? "border border-primary bg-primary text-primary-foreground"
                        : "border border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                    )}
                  >
                    <span>{QUESTION_TYPE_LABELS[type]}</span>
                    {count !== undefined ? (
                      <span className="tabular-nums opacity-75">{count}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Native Settings-Style Grouped Configuration Rows */}
          <ConfigRowGroup>
            <AdaptiveMultiSelect
              variant="row"
              label="Subjects"
              sheetTitle="Select subjects"
              options={subjectOptions}
              value={subjectSelection}
              onApply={handleApplySubjects}
              allLabel="All subjects"
              emptyLabel="Select subjects"
              singularNoun="subject"
              pluralNoun="subjects"
              countUnitLabel="available questions"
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
              onApply={handleApplyTopics}
              allLabel="All topics"
              emptyLabel={
                effectiveSubjectIds.length === 0
                  ? "Select subject"
                  : "Select topics"
              }
              rowValueText={topicRowValue}
              rowHint={
                effectiveTopicIds.length > 0
                  ? `${availableEligibleQuestions} eligible ${availableEligibleQuestions === 1 ? "question" : "questions"}`
                  : undefined
              }
              singularNoun="topic"
              pluralNoun="topics"
              countUnitLabel="available questions"
              icon={TopicIcon}
              searchPlaceholder="Search topics or subjects..."
              grouped={effectiveSubjectIds.length > 1}
              disabled={effectiveSubjectIds.length === 0}
            />

            <ConfigRow
              label="Question selection"
              value={SELECTION_MODE_LABELS[selectionMode]}
              hint={selectionRowHint}
              icon={RotationUnseenIcon}
              tone={selectionMode !== "randomized" ? "accent" : "default"}
              onClick={handleOpenSelectionSheet}
            />

            <ConfigRow
              label="Question count"
              value={
                isLoadingTypeAvailability
                  ? "Checking..."
                  : countBounds.hasQuestions
                    ? `${effectiveQuestionCount} ${effectiveQuestionCount === 1 ? "question" : "questions"}`
                    : "0 available"
              }
              hint={
                countBounds.hasQuestions
                  ? `${countBounds.totalAvailable} eligible${countBounds.isCappedAtSessionLimit ? " · max 100 per session" : ""}`
                  : "Adjust filters above"
              }
              icon={SlidersHorizontal}
              tone={countBounds.hasQuestions ? "accent" : "destructive"}
              onClick={handleOpenCountSheet}
              disabled={!countBounds.hasQuestions && !isLoadingTypeAvailability}
            />
          </ConfigRowGroup>

          {/* Collapsed-by-default Advanced Options */}
          <CollapsibleSection
            title="Advanced options"
            icon={SettingsIcon}
            summary={[
              timeLimitMinutes ? `${timeLimitMinutes} min limit` : "No time limit",
              randomizeOrder ? "Randomized order" : "Fixed order",
              shuffleChoices ? "Shuffled choices" : "Fixed choices",
            ].join(" · ")}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="quiz-timer-select">Optional time limit</Label>
                <Select
                  value={timeLimitMinutes ? String(timeLimitMinutes) : "none"}
                  onValueChange={(v) =>
                    setTimeLimitOverride(v === "none" ? null : Number(v))
                  }
                >
                  <SelectTrigger id="quiz-timer-select" className="h-11 sm:h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_LIMIT_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="toggle-randomize" className="cursor-pointer">
                    Randomize question order
                  </Label>
                  <Switch
                    id="toggle-randomize"
                    checked={randomizeOrder}
                    onCheckedChange={setRandomizeOverride}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="toggle-shuffle-choices"
                    className="cursor-pointer"
                  >
                    Shuffle choices &amp; matching options
                  </Label>
                  <Switch
                    id="toggle-shuffle-choices"
                    checked={shuffleChoices}
                    onCheckedChange={setShuffleOverride}
                  />
                </div>
              </div>
            </div>
          </CollapsibleSection>

          {/* Compact Session Summary & Launch Bar */}
          <div className="flex flex-col gap-3.5 rounded-[20px] border border-brand/25 bg-brand-soft/35 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                Session size
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="text-xl sm:text-2xl font-semibold tracking-tight text-brand-text tabular-nums">
                  {countBounds.hasQuestions
                    ? `${effectiveQuestionCount} ${effectiveQuestionCount === 1 ? "question" : "questions"}`
                    : "0 questions"}
                </p>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {countBounds.hasQuestions
                    ? `of ${countBounds.totalAvailable} eligible`
                    : "No questions match filters"}
                </span>
              </div>
            </div>

            <Button
              size="lg"
              loading={starting}
              loadingText="Preparing..."
              disabled={
                !countBounds.hasQuestions ||
                effectiveQuestionCount <= 0 ||
                selectedTypes.length === 0 ||
                isLoadingTypeAvailability
              }
              onClick={handleStartQuiz}
              className="w-full sm:w-auto min-h-[44px] sm:min-w-[172px] shrink-0"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Start {mode === "exam" ? "Exam" : "Practice Quiz"}
            </Button>
          </div>
        </div>

        <Card className="lg:col-span-4">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base font-semibold">
              Recent sessions
            </CardTitle>
            {study.quizHistory.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2.5 text-xs text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                onClick={() => setClearHistoryOpen(true)}
              >
                <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {study.quizHistory.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
                Completed quiz scores are saved locally here (last 30 sessions).
              </div>
            ) : (
              <div className="space-y-3">
                <ul className="space-y-2.5">
                  {study.quizHistory
                    .slice(0, showAllRecentSessions ? 10 : 3)
                    .map((item) => {
                      const reviewable = reviewableReportIds.has(item.id);
                      const RowTag = reviewable ? "button" : "div";
                      return (
                      <li key={item.id}>
                        <RowTag
                          {...(reviewable
                            ? {
                                type: "button" as const,
                                onClick: () => handleOpenPastReport(item.id),
                                "aria-label": `Review ${item.subjectLabel}, ${item.percentage}%`,
                              }
                            : {
                                title:
                                  "This session was completed before reviews were saved, so its answers can't be reopened.",
                              })}
                          className={cn(
                            "block w-full rounded-[16px] border border-border bg-surface-subtle/60 p-3.5 text-left",
                            reviewable &&
                              "cursor-pointer transition-[background-color,border-color,transform] duration-150 hover:border-border-strong hover:bg-surface-subtle active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                          )}
                        >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-medium text-foreground">
                            {item.subjectLabel}
                          </p>
                          <Badge
                            variant={item.percentage >= 75 ? "success" : "default"}
                            className="tabular-nums shrink-0"
                          >
                            {item.percentage}%
                          </Badge>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                          <span>
                            {item.correctCount}/{item.totalQuestions} ·{" "}
                            {item.mode === "exam" ? "Exam" : "Practice"}
                          </span>
                          <span
                            className="inline-flex items-center gap-1"
                            title={`Time spent: ${formatElapsedDuration(item.durationSeconds)}`}
                          >
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            {formatElapsedDuration(item.durationSeconds)} ·{" "}
                            {formatRelativeDate(
                              new Date(item.completedAt).toISOString()
                            )}
                            {reviewable ? (
                              <ChevronRight
                                className="ml-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            ) : null}
                          </span>
                        </div>
                        </RowTag>
                      </li>
                      );
                    })}
                </ul>
                {study.quizHistory.length > 3 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllRecentSessions((prev) => !prev)}
                    className="h-9 w-full rounded-full text-xs text-muted-foreground hover:text-foreground"
                  >
                    {showAllRecentSessions
                      ? "Show fewer"
                      : `Show more (${Math.min(10, study.quizHistory.length) - 3} more)`}
                  </Button>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Question Selection Strategy Adaptive Sheet */}
      <AdaptiveSheet
        open={selectionSheetOpen}
        onOpenChange={setSelectionSheetOpen}
        title="Question selection"
        description="Choose how Folion picks questions from your selected topics."
        size="md"
        footer={
          <ModalActionFooter>
            <Button
              type="button"
              variant="cancel"
              onClick={() => setSelectionSheetOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleApplySelectionSheet}>
              Apply strategy
            </Button>
          </ModalActionFooter>
        }
      >
        <QuestionSelectionSelector
          embedded
          value={draftSelectionMode}
          onChange={setDraftSelectionMode}
          coverage={poolCoverage}
        />
      </AdaptiveSheet>

      {/* Question Count Adaptive Modal (preserves exact approved layout) */}
      <AdaptiveSheet
        open={countSheetOpen}
        onOpenChange={setCountSheetOpen}
        title="Question count"
        description="Up to 100 questions per session."
        size="lg"
        footer={
          <ModalActionFooter>
            <Button
              type="button"
              variant="cancel"
              onClick={() => setCountSheetOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleApplyCountSheet}>
              Apply (
              {clampQuestionCount(
                draftQuestionCount,
                countBounds.maximumQuestions
              )}
              )
            </Button>
          </ModalActionFooter>
        }
      >
        <QuestionCountSelector
          embedded
          value={draftQuestionCount}
          availableCount={availableEligibleQuestions}
          loadingAvailability={isLoadingTypeAvailability}
          onChange={setDraftQuestionCount}
        />
      </AdaptiveSheet>

      <ConfirmDialog
        open={clearHistoryOpen}
        onOpenChange={setClearHistoryOpen}
        tone="destructive"
        icon={DeleteIcon}
        title="Clear quiz history?"
        description={`This permanently removes all ${study.quizHistory.length} saved quiz session scores from this browser. Your question bank and saved mistakes remain intact.`}
        confirmLabel="Clear quiz history"
        onConfirm={() => {
          clearQuizHistory(userId);
          notifySuccess("Quiz history cleared");
        }}
      />
    </div>
  );
}

export default function PracticeQuizPage() {
  return (
    <React.Suspense fallback={<QuizSetupSkeleton />}>
      <PracticeQuizContent />
    </React.Suspense>
  );
}
