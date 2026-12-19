"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  Clock,
  EyeOff,
  Keyboard,
  ListOrdered,
  Play,
  Plus,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { SearchIcon } from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { loadReviewerContent } from "@/lib/cache/repository";
import {
  customItemToMemorizeItem,
  extractMemorizeItemsFromReviewer,
} from "@/lib/memorize/extractor";
import { evaluateMemorizeModeCompatibility } from "@/lib/memorize/compatibility";
import {
  computeMemorizeProgressPercent,
  formatNextReviewLabel,
  isMemorizeItemDue,
  reconcileMemorizeSessionWithSource,
} from "@/lib/memorize/scheduler";
import {
  consumePendingMemorizeLaunch,
  deleteMemorizeCustomItem,
  saveActiveMemorizeSession,
} from "@/lib/storage/local-store";
import { notifyError, notifyInfo, notifySuccess } from "@/lib/ui/toast";
import {
  MemorizeConfigSheet,
  type MemorizeConfigPreset,
} from "@/components/memorize/memorize-config-sheet";
import { MemorizeStudio } from "@/components/memorize/memorize-studio";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { Button } from "@/components/ui/button";
import { FeatureCard, LineArt } from "@/components/ui/spotlight";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";
import {
  DEFAULT_MEMORIZE_CONFIG,
  MEMORIZE_STATE_LABELS,
  type MemorizeConfig,
  type MemorizeItem,
  type MemorizeMode,
  type MemorizeProgressRecord,
  type MemorizeSession,
} from "@/types/memorize";

const MODE_CARDS: Array<{
  id: MemorizeMode;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "progressive",
    title: "Progressive hiding",
    description: "Gradually hide words from 0% to 100%.",
    icon: EyeOff,
  },
  {
    id: "first_letter",
    title: "First letter",
    description: "Recall verbatim with first-letter clues.",
    icon: Type,
  },
  {
    id: "type_memory",
    title: "Type from memory",
    description: "Write from recall with word-aligned diff.",
    icon: Keyboard,
  },
  {
    id: "sequence",
    title: "Sequence",
    description: "Order steps, layers, timelines, or lists.",
    icon: ListOrdered,
  },
];

type LibraryFilter = "all" | "due" | "learning" | "difficult" | "mastered" | "custom";

function createSessionId(): string {
  return `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function resolveInitialMemorizeLaunch(
  reviewerParam: string | null,
  modeParam: string | null
): { preset: MemorizeConfigPreset | null; openConfig: boolean } {
  const pending = consumePendingMemorizeLaunch();
  if (pending) {
    if (pending.sourceKind === "selection" && pending.selectedText) {
      return {
        preset: {
          sourceTab: "selection",
          selectedText: pending.selectedText,
          selectedTitle: pending.title,
          reviewerId: pending.reviewerId,
          topicId: pending.topicId,
          subjectId: pending.subjectId,
          preferredMode: pending.preferredMode,
        },
        openConfig: pending.autoOpenConfig !== false,
      };
    }
    if (pending.sourceKind === "reviewer" && pending.reviewerId) {
      return {
        preset: {
          sourceTab: "reviewer",
          reviewerId: pending.reviewerId,
          topicId: pending.topicId,
          subjectId: pending.subjectId,
          preferredMode: pending.preferredMode,
        },
        openConfig: pending.autoOpenConfig !== false,
      };
    }
    return {
      preset: { preferredMode: pending.preferredMode },
      openConfig: pending.autoOpenConfig !== false,
    };
  }

  const validMode =
    modeParam &&
    ["progressive", "first_letter", "type_memory", "sequence", "guided"].includes(
      modeParam
    )
      ? (modeParam as MemorizeMode)
      : undefined;

  if (reviewerParam || validMode) {
    return {
      preset: {
        sourceTab: reviewerParam ? "reviewer" : undefined,
        reviewerId: reviewerParam || undefined,
        preferredMode: validMode,
      },
      openConfig: true,
    };
  }

  return { preset: null, openConfig: false };
}

export function MemorizeWorkspace() {
  const searchParams = useSearchParams();
  const { userId, reviewerById, topicById, subjectById } = useCatalog();
  const study = useLocalStudy();

  const [initialLaunch] = React.useState(() =>
    resolveInitialMemorizeLaunch(
      searchParams.get("reviewer"),
      searchParams.get("mode")
    )
  );

  const [inStudio, setInStudio] = React.useState(false);
  const [configOpen, setConfigOpen] = React.useState(initialLaunch.openConfig);
  const [configPreset, setConfigPreset] =
    React.useState<MemorizeConfigPreset | null>(initialLaunch.preset);

  const [allItemsOpen, setAllItemsOpen] = React.useState(false);
  const [libraryFilter, setLibraryFilter] =
    React.useState<LibraryFilter>("all");
  const [libraryQuery, setLibraryQuery] = React.useState("");
  const [openingItemId, setOpeningItemId] = React.useState<string | null>(null);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  // Refresh clock once per minute so due badges stay current while keeping render pure
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const activeSession = study.activeMemorizeSession;

  const progressRecords = React.useMemo(
    () => Object.values(study.memorizeProgress),
    [study.memorizeProgress]
  );

  const stats = React.useMemo(() => {
    let learning = 0;
    let due = 0;
    let difficult = 0;
    let mastered = 0;

    for (const rec of progressRecords) {
      if (rec.state === "mastered") {
        mastered += 1;
      } else if (rec.state !== "new") {
        learning += 1;
      }
      if (rec.state === "difficult" || rec.incorrectAttempts > 0) {
        difficult += 1;
      }
      if (isMemorizeItemDue(rec, nowMs)) {
        due += 1;
      }
    }

    return { learning, due, difficult, mastered };
  }, [progressRecords, nowMs]);

  // Sort tracked items: due first, then difficult, then most recently practiced
  const sortedProgress = React.useMemo(() => {
    return [...progressRecords].sort((a, b) => {
      const aDue = isMemorizeItemDue(a, nowMs) ? 1 : 0;
      const bDue = isMemorizeItemDue(b, nowMs) ? 1 : 0;
      if (aDue !== bDue) return bDue - aDue;
      const aDiff = a.state === "difficult" ? 1 : 0;
      const bDiff = b.state === "difficult" ? 1 : 0;
      if (aDiff !== bDiff) return bDiff - aDiff;
      return b.lastReviewedAt - a.lastReviewedAt;
    });
  }, [progressRecords, nowMs]);

  const continuePreview = React.useMemo(
    () => sortedProgress.slice(0, 3),
    [sortedProgress]
  );

  const filteredSheetRecords = React.useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return sortedProgress.filter((rec) => {
      if (libraryFilter === "due" && !isMemorizeItemDue(rec, nowMs))
        return false;
      if (
        libraryFilter === "learning" &&
        rec.state !== "learning" &&
        rec.state !== "reviewing"
      )
        return false;
      if (libraryFilter === "difficult" && rec.state !== "difficult")
        return false;
      if (libraryFilter === "mastered" && rec.state !== "mastered")
        return false;
      if (q) {
        const hay = `${rec.title} ${rec.sourceLabel ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedProgress, libraryFilter, libraryQuery, nowMs]);

  const filteredCustomItems = React.useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return study.memorizeCustomItems.filter((item) => {
      if (!q) return true;
      return `${item.title} ${item.text}`.toLowerCase().includes(q);
    });
  }, [study.memorizeCustomItems, libraryQuery]);

  const handleUpdateSession = React.useCallback(
    (next: MemorizeSession | null) => {
      saveActiveMemorizeSession(userId, next);
      setNowMs(Date.now());
    },
    [userId]
  );

  const handleResumeActiveSession = React.useCallback(async () => {
    if (!activeSession) return;
    // Safely reconcile active item against cached reviewer content (zero extra network calls)
    const activeItem =
      activeSession.items[activeSession.currentIndex] ?? activeSession.items[0];
    if (activeItem?.reviewerId) {
      try {
        const meta = reviewerById.get(activeItem.reviewerId);
        const res = await loadReviewerContent(
          userId,
          activeItem.reviewerId,
          meta?.updated_at,
          false
        );
        if (res.reviewer) {
          const topic = topicById.get(res.reviewer.topic_id);
          const subject = topic ? subjectById.get(topic.subject_id) : undefined;
          const freshItems = extractMemorizeItemsFromReviewer({
            reviewerId: res.reviewer.id,
            reviewerTitle: res.reviewer.title,
            topicId: res.reviewer.topic_id,
            topicName: topic?.name,
            subjectId: subject?.id,
            subjectName: subject?.name,
            content: res.reviewer.content,
            content_json: res.reviewer.content_json,
          });
          const freshMap = new Map(freshItems.map((i) => [i.id, i]));
          const reconciled = reconcileMemorizeSessionWithSource(
            activeSession,
            freshMap
          );
          if (reconciled !== activeSession) {
            handleUpdateSession(reconciled);
            notifyInfo("Source note updated", {
              description:
                "Memorize pattern was safely refreshed to match your latest note.",
            });
          }
        }
      } catch {
        // Offline / cache miss: resume cleanly with stored session snapshot
      }
    }
    setInStudio(true);
  }, [
    activeSession,
    reviewerById,
    userId,
    topicById,
    subjectById,
    handleUpdateSession,
  ]);

  const handleStartSession = React.useCallback(
    (payload: {
      items: MemorizeItem[];
      config: MemorizeConfig;
      sourceLabel: string;
    }) => {
      if (payload.items.length === 0) return;
      const next: MemorizeSession = {
        id: createSessionId(),
        startedAt: Date.now(),
        updatedAt: Date.now(),
        config: payload.config,
        sourceLabel: payload.sourceLabel,
        items: payload.items,
        currentIndex: 0,
        completedItemIds: [],
        requeueCounts: {},
        guidedStage: "study",
      };
      handleUpdateSession(next);
      setInStudio(true);
    },
    [handleUpdateSession]
  );

  const handleLaunchTrackedRecord = async (rec: MemorizeProgressRecord) => {
    if (openingItemId) return;
    setOpeningItemId(rec.itemId);
    try {
      // Check saved custom items first
      const customMatch = study.memorizeCustomItems.find(
        (c) => c.id === rec.itemId
      );
      if (customMatch) {
        const item = customItemToMemorizeItem(customMatch, {
          subjectName: customMatch.subjectId
            ? subjectById.get(customMatch.subjectId)?.name
            : undefined,
          topicName: customMatch.topicId
            ? topicById.get(customMatch.topicId)?.name
            : undefined,
        });
        setAllItemsOpen(false);
        handleStartSession({
          items: [item],
          config: {
            ...DEFAULT_MEMORIZE_CONFIG,
            smartShuffle: study.memorizePreferences.smartShuffle,
            maskStrategy: study.memorizePreferences.maskStrategy,
            keywordPriorityHiding:
              study.memorizePreferences.maskStrategy === "keywords",
            adaptiveFirstLetter: study.memorizePreferences.adaptiveFirstLetter,
            guidedAutoAdjust: study.memorizePreferences.guidedAutoAdjust,
            contentScope:
              study.memorizePreferences.contentScope ?? "answer_only",
            mode: rec.lastMode,
          },
          sourceLabel: item.title,
        });
        return;
      }

      // Otherwise load source reviewer from IndexedDB / network
      if (rec.reviewerId) {
        const meta = reviewerById.get(rec.reviewerId);
        const res = await loadReviewerContent(
          userId,
          rec.reviewerId,
          meta?.updated_at,
          false
        );
        if (res.reviewer) {
          const topic = topicById.get(res.reviewer.topic_id);
          const subject = topic ? subjectById.get(topic.subject_id) : undefined;
          const items = extractMemorizeItemsFromReviewer({
            reviewerId: res.reviewer.id,
            reviewerTitle: res.reviewer.title,
            topicId: res.reviewer.topic_id,
            topicName: topic?.name,
            subjectId: subject?.id,
            subjectName: subject?.name,
            content: res.reviewer.content,
            content_json: res.reviewer.content_json,
          });
          const matched = items.find((i) => i.id === rec.itemId);
          if (matched) {
            setAllItemsOpen(false);
            handleStartSession({
              items: [matched],
              config: {
                ...DEFAULT_MEMORIZE_CONFIG,
                smartShuffle: study.memorizePreferences.smartShuffle,
                maskStrategy: study.memorizePreferences.maskStrategy,
                keywordPriorityHiding:
                  study.memorizePreferences.maskStrategy === "keywords",
                adaptiveFirstLetter:
                  study.memorizePreferences.adaptiveFirstLetter,
                guidedAutoAdjust: study.memorizePreferences.guidedAutoAdjust,
                contentScope:
                  study.memorizePreferences.contentScope ?? "answer_only",
                mode: rec.lastMode,
              },
              sourceLabel: matched.title,
            });
            return;
          }
          if (items.length > 0) {
            setAllItemsOpen(false);
            setConfigPreset({
              sourceTab: "reviewer",
              reviewerId: rec.reviewerId,
              preferredMode: rec.lastMode,
            });
            setConfigOpen(true);
            notifyInfo("Source note was updated", {
              description: "Choose the updated section from this reviewer.",
            });
            return;
          }
        }
      }

      notifyInfo("Open source to practice again", {
        description:
          "Start a new session from your reviewer or manual notes to continue.",
      });
      setAllItemsOpen(false);
      setConfigPreset({ preferredMode: rec.lastMode });
      setConfigOpen(true);
    } catch {
      notifyError(
        "Unable to load item",
        "Check your connection or ensure this reviewer is cached offline."
      );
    } finally {
      setOpeningItemId(null);
    }
  };

  const handleStartCustomItem = (itemId: string) => {
    const found = study.memorizeCustomItems.find((c) => c.id === itemId);
    if (!found) return;
    const item = customItemToMemorizeItem(found);
    setAllItemsOpen(false);
    handleStartSession({
      items: [item],
      config: {
        ...DEFAULT_MEMORIZE_CONFIG,
        smartShuffle: study.memorizePreferences.smartShuffle,
        maskStrategy: study.memorizePreferences.maskStrategy,
        keywordPriorityHiding:
          study.memorizePreferences.maskStrategy === "keywords",
        adaptiveFirstLetter: study.memorizePreferences.adaptiveFirstLetter,
        guidedAutoAdjust: study.memorizePreferences.guidedAutoAdjust,
        contentScope: study.memorizePreferences.contentScope ?? "answer_only",
        mode: evaluateMemorizeModeCompatibility(
          item,
          study.memorizePreferences.contentScope ?? "answer_only"
        ).recommendedMode,
      },
      sourceLabel: item.title,
    });
  };

  const handleDeleteCustom = (itemId: string, title: string) => {
    deleteMemorizeCustomItem(userId, itemId);
    notifySuccess("Removed manual item", {
      description: `"${title}" was removed from your local Memorize library.`,
    });
  };

  // Render distraction-free Studio when a session is active in studio view
  if (inStudio && activeSession) {
    return (
      <>
        <MemorizeStudio
          userId={userId}
          session={activeSession}
          progressMap={study.memorizeProgress}
          memorizePreferences={study.memorizePreferences}
          onUpdateSession={handleUpdateSession}
          onExit={() => setInStudio(false)}
          onPracticeAgain={(retryItems) => {
            handleStartSession({
              items: retryItems,
              config: activeSession.config,
              sourceLabel: "Difficult items review",
            });
          }}
          onOpenNewSession={() => {
            setInStudio(false);
            setConfigPreset(null);
            setConfigOpen(true);
          }}
        />
        <MemorizeConfigSheet
          open={configOpen}
          onOpenChange={setConfigOpen}
          preset={configPreset}
          progressMap={study.memorizeProgress}
          customItems={study.memorizeCustomItems}
          memorizePreferences={study.memorizePreferences}
          onStartSession={handleStartSession}
        />
      </>
    );
  }

  return (
    <div className={cn("mx-auto w-full", PAGE_STACK_CLASS)}>
      {/* Minimal Header + Single Primary CTA */}
      <PageHeader
        title="Memorize"
        actions={
          <Button
            type="button"
            onClick={() => {
              setConfigPreset(null);
              setConfigOpen(true);
            }}
            className={cn(PRIMARY_ACTION_BUTTON_CLASS, "shrink-0 rounded-full px-5")}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Start memorizing
          </Button>
        }
      />

      {/* Unfinished Session Resume Banner */}
      {activeSession ? (
        <div className="folio-hero relative overflow-hidden rounded-[24px] p-7 sm:p-9">
          <Button
            type="button"
            variant="ghost"
            size="iconSm"
            aria-label="Discard active session"
            title="Discard session"
            onClick={() => handleUpdateSession(null)}
            className="absolute right-4 top-4 z-10 h-11 w-11 rounded-full text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
          <LineArt name="quill" className="-right-12 -top-14 h-64 w-64 sm:h-80 sm:w-80" />
          <div className="relative flex flex-col gap-7">
            <div className="min-w-0 space-y-3">
              <p className="folio-label mb-16 pr-12">
                Active session
              </p>
              <p className="line-clamp-2 break-words pb-1 text-foreground font-sans text-[28px] sm:text-[36px] font-semibold leading-[1.2] tracking-[-0.02em]">
                {activeSession.sourceLabel}
              </p>
              <p className="text-[15px] text-muted-foreground tabular-nums">
                Item {activeSession.currentIndex + 1} of{" "}
                {activeSession.items.length} ·{" "}
                {activeSession.completedItemIds.length} practiced
                {activeSession.liveState
                  ? activeSession.liveState.activeMode === "progressive"
                    ? ` · ${activeSession.liveState.hideLevel}% hidden saved`
                    : activeSession.liveState.activeMode === "type_memory" &&
                        activeSession.liveState.typedDraft.trim().length > 0
                      ? " · Draft saved"
                      : " · Progress saved"
                  : ""}
              </p>
            </div>
            <div>
              <Button
                type="button"
                onClick={() => void handleResumeActiveSession()}
                className="w-full sm:w-auto"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Resume
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Progress summary: today's reviews up front, mastery split below */}
      {(() => {
        const trackedTotal = stats.learning + stats.mastered;
        const masteryPct =
          trackedTotal > 0 ? Math.round((stats.mastered / trackedTotal) * 100) : 0;
        const hasDue = stats.due > 0;
        return (
          <section
            aria-label="Memorize progress summary"
            className="border-y border-border py-7 tabular-nums"
          >
            <div className="relative flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="folio-label">
                  Due today
                </p>
                <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span
                    className={cn(
                      "font-editorial text-[56px] leading-none tracking-[-0.02em] sm:text-[64px]",
                      hasDue ? "text-brand-text" : "text-muted-foreground"
                    )}
                  >
                    {stats.due}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {hasDue
                      ? `${stats.due === 1 ? "item" : "items"} to review`
                      : "All caught up"}
                  </span>
                </p>
              </div>

              <div className="shrink-0 text-right">
                <p className="folio-label">
                  Mastery
                </p>
                <p className="mt-1.5 font-editorial text-[36px] leading-none text-foreground sm:text-[44px]">
                  {masteryPct}
                  <span className="text-[0.6em] text-muted-foreground">
                    %
                  </span>
                </p>
              </div>
            </div>

            <div
              className="relative mt-6 flex h-0.5 w-full gap-[3px] overflow-hidden rounded-full bg-border"
              role="img"
              aria-label={`${stats.mastered} mastered, ${stats.learning} learning`}
            >
              {stats.mastered > 0 ? (
                <span
                  className="h-full rounded-full bg-success"
                  style={{ width: `${(stats.mastered / trackedTotal) * 100}%` }}
                />
              ) : null}
              {stats.learning > 0 ? (
                <span
                  className="h-full rounded-full bg-highlight"
                  style={{ width: `${(stats.learning / trackedTotal) * 100}%` }}
                />
              ) : null}
            </div>

            <div className="relative mt-4 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                Mastered
                <strong className="font-medium text-foreground">
                  {stats.mastered}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-highlight" aria-hidden="true" />
                Learning
                <strong className="font-medium text-foreground">
                  {stats.learning}
                </strong>
              </span>
            </div>

            {hasDue || stats.difficult > 0 ? (
              <div className="relative mt-6 flex gap-2.5">
                {hasDue ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="brand"
                    onClick={() => {
                      setConfigPreset({ strategy: "due" });
                      setConfigOpen(true);
                    }}
                    className="min-h-[44px] flex-1 rounded-full sm:flex-none sm:px-5"
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Review now
                  </Button>
                ) : null}
                {stats.difficult > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setConfigPreset({ strategy: "difficult" });
                      setConfigOpen(true);
                    }}
                    className="min-h-[44px] flex-1 rounded-full sm:flex-none sm:px-5"
                  >
                    Practice difficult
                    <span className="text-highlight-text tabular-nums">
                      {stats.difficult}
                    </span>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>
        );
      })()}

      {/* Continue Learning (Max 3 Preview + View All Sheet) */}
      <section aria-labelledby="continue-learning-title">
        <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
          <h2
            id="continue-learning-title"
            className="font-editorial text-[28px] leading-[1.1] text-foreground sm:text-[36px]"
          >
            Continue learning
          </h2>
          {progressRecords.length > 0 || study.memorizeCustomItems.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setLibraryFilter("all");
                setLibraryQuery("");
                setAllItemsOpen(true);
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              View all ({progressRecords.length})
            </Button>
          ) : null}
        </div>

        <div>
          {continuePreview.length === 0 ? (
            <div className="py-8">
              <p className="font-editorial text-2xl text-foreground">
                No memorization history yet
              </p>
              <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
                Highlight any passage in a reviewer and tap{" "}
                <strong className="font-medium text-foreground">
                  Memorize
                </strong>
                , or start a session from your notes.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {continuePreview.map((rec) => {
                const pct = computeMemorizeProgressPercent(rec);
                const due = isMemorizeItemDue(rec);
                const busy = openingItemId === rec.itemId;
                return (
                  <li key={rec.itemId}>
                    <button
                      type="button"
                      disabled={Boolean(openingItemId)}
                      onClick={() => void handleLaunchTrackedRecord(rec)}
                      className="group flex w-full flex-col gap-3 py-5 text-left transition-colors duration-200 hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer disabled:opacity-60"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-foreground font-sans text-[17px] font-medium leading-[1.4] tracking-[-0.005em]">
                            {rec.title}
                          </p>
                          <p className="mt-1 truncate text-sm text-muted-foreground">
                            {rec.sourceLabel || "Memorize material"} ·{" "}
                            {formatNextReviewLabel(rec.nextReviewAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {rec.contentChanged ? (
                            <Badge variant="highlight">Updated</Badge>
                          ) : null}
                          <Badge
                            variant={
                              rec.state === "mastered"
                                ? "success"
                                : due || rec.state === "difficult"
                                  ? "brand"
                                  : "default"
                            }
                          >
                            {busy
                              ? "Opening..."
                              : due && rec.state !== "mastered"
                                ? "Due"
                                : MEMORIZE_STATE_LABELS[rec.state]}
                          </Badge>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div
                          aria-hidden="true"
                          className="h-0.5 flex-1 overflow-hidden rounded-full bg-border"
                        >
                          <div
                            className={cn(
                              "h-full rounded-full transition-[width] duration-300",
                              rec.state === "mastered"
                                ? "bg-success"
                                : "bg-brand"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium text-muted-foreground tabular-nums">
                          {pct}%
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Memorization Modes */}
      <section aria-label="Memorization modes" className="space-y-5 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-editorial text-[28px] sm:text-[36px] font-normal leading-[1.08] tracking-[-0.015em] text-foreground">
            Memorization modes
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr] lg:gap-12">
          {/* Guided flow leads; the single-mode drills follow as a plain list */}
          <FeatureCard
            title="Guided learning flow"
            description="Study → Progressive hiding → First letter → Independent recall → Spaced review"
            art="quill"
            onClick={() => {
              setConfigPreset({ preferredMode: "guided" });
              setConfigOpen(true);
            }}
            className="min-h-[260px]"
          />

          <div className="divide-y divide-border border-y border-border">
          {MODE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setConfigPreset({ preferredMode: card.id });
                  setConfigOpen(true);
                }}
                className="group flex w-full cursor-pointer items-center justify-between gap-4 py-4 text-left transition-colors duration-200 hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Icon
                    className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium text-foreground">
                      {card.title}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {card.description}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
          </div>
        </div>
      </section>

      {/* Progressive Disclosure Configuration Sheet */}
      <MemorizeConfigSheet
        open={configOpen}
        onOpenChange={setConfigOpen}
        preset={configPreset}
        progressMap={study.memorizeProgress}
        customItems={study.memorizeCustomItems}
        memorizePreferences={study.memorizePreferences}
        onStartSession={handleStartSession}
      />

      {/* Full Memorize Progress & Custom Library Sheet */}
      <AdaptiveSheet
        open={allItemsOpen}
        onOpenChange={setAllItemsOpen}
        title="Memorize library"
        description="Track recall progress, due schedules, and saved manual notes."
        size="lg"
        headerExtra={
          <div className="space-y-2.5">
            <div className="relative">
              <SearchIcon
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
                placeholder="Search memorized items..."
                aria-label="Search memorized items"
                className="h-10 rounded-full pl-9 pr-8 text-sm"
              />
              {libraryQuery ? (
                <button
                  type="button"
                  onClick={() => setLibraryQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "due", label: `Due (${stats.due})` },
                  { id: "learning", label: "Learning" },
                  { id: "difficult", label: "Difficult" },
                  { id: "mastered", label: "Mastered" },
                  {
                    id: "custom",
                    label: `Manual (${study.memorizeCustomItems.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLibraryFilter(tab.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                    libraryFilter === tab.id
                      ? "border-brand text-brand-text"
                      : "border-border text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        }
      >
        {libraryFilter === "custom" ? (
          filteredCustomItems.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-muted-foreground">
                No saved manual memorization items yet.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setAllItemsOpen(false);
                  setConfigPreset({ sourceTab: "manual" });
                  setConfigOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add manual item
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {filteredCustomItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 py-4"
                >
                  <button
                    type="button"
                    onClick={() => handleStartCustomItem(item.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="truncate text-sm font-medium text-foreground hover:text-brand-text">
                      {item.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {item.text}
                    </p>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => handleDeleteCustom(item.id, item.title)}
                    className="h-8 w-8 shrink-0 rounded-full text-destructive-text hover:bg-surface-subtle"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )
        ) : filteredSheetRecords.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No items match this filter yet.
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {filteredSheetRecords.map((rec) => {
              const due = isMemorizeItemDue(rec);
              return (
                <li key={rec.itemId}>
                  <button
                    type="button"
                    disabled={Boolean(openingItemId)}
                    onClick={() => void handleLaunchTrackedRecord(rec)}
                    className="flex w-full cursor-pointer items-start justify-between gap-3 py-4 text-left transition-colors duration-200 hover:bg-surface-subtle/60"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {rec.title}
                        </p>
                        {rec.contentChanged ? (
                          <Badge variant="highlight">Updated</Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {rec.lastAccuracy}% recall (
                        {rec.lastEvaluationKind === "evaluated"
                          ? "Evaluated"
                          : "Self-rated"}
                        ) · {rec.attempts}{" "}
                        {rec.attempts === 1 ? "attempt" : "attempts"} ·{" "}
                        {rec.totalHintsUsed} hints
                      </p>
                      <p className="text-xs text-subtle-foreground">
                        {rec.lastReviewedAt
                          ? `Reviewed ${formatRelativeDate(new Date(rec.lastReviewedAt).toISOString())}`
                          : "Not reviewed yet"}{" "}
                        · Next: {formatNextReviewLabel(rec.nextReviewAt)}
                      </p>
                    </div>
                    <Badge
                      variant={
                        rec.state === "mastered"
                          ? "success"
                          : due || rec.state === "difficult"
                            ? "brand"
                            : "default"
                      }
                      className="shrink-0"
                    >
                      {due && rec.state !== "mastered"
                        ? "Due"
                        : MEMORIZE_STATE_LABELS[rec.state]}
                    </Badge>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </AdaptiveSheet>
    </div>
  );
}
