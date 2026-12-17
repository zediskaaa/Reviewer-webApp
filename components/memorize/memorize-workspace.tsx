"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Clock,
  EyeOff,
  Keyboard,
  ListOrdered,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  MemorizeIcon,
  SearchIcon,
} from "@/components/icons/folion-icons";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className={cn("mx-auto w-full max-w-4xl", PAGE_STACK_CLASS)}>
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
        <div className="relative rounded-[20px] border border-brand/30 bg-brand-soft/50 p-4 sm:p-5">
          <Button
            type="button"
            variant="ghost"
            size="iconSm"
            aria-label="Discard active session"
            title="Discard session"
            onClick={() => handleUpdateSession(null)}
            className="absolute right-2.5 top-2.5 h-8 w-8 rounded-full text-muted-foreground hover:bg-card/60 hover:text-foreground sm:right-3 sm:top-3"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
            <div className="min-w-0 flex-1 space-y-1 pr-9 sm:pr-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-brand-text">
                Active session
              </p>
              <p className="truncate text-base font-semibold text-foreground sm:pr-8">
                {activeSession.sourceLabel}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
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
            <div className="flex shrink-0 justify-end sm:pt-7">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleResumeActiveSession()}
                className="min-h-[38px] rounded-full px-4 sm:min-h-0"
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
            className="relative overflow-hidden rounded-[20px] border border-border bg-card p-4 sm:p-5 tabular-nums"
          >
            {hasDue ? (
              <span
                className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-brand/15 blur-3xl"
                aria-hidden="true"
              />
            ) : null}

            <div className="relative flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Due today
                </p>
                <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span
                    className={cn(
                      "text-[38px] sm:text-[44px] font-semibold leading-none tracking-tight",
                      hasDue ? "text-foreground" : "text-subtle-foreground"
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
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Mastery
                </p>
                <p className="mt-1.5 text-xl sm:text-2xl font-semibold leading-none tracking-tight text-foreground">
                  {masteryPct}
                  <span className="text-[0.6em] font-medium text-muted-foreground">
                    %
                  </span>
                </p>
              </div>
            </div>

            <div
              className="relative mt-4 flex h-2 w-full gap-[3px] overflow-hidden rounded-full bg-border/50"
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

            <div className="relative mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                Mastered
                <strong className="font-semibold text-foreground">
                  {stats.mastered}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-highlight" aria-hidden="true" />
                Learning
                <strong className="font-semibold text-foreground">
                  {stats.learning}
                </strong>
              </span>
            </div>

            {hasDue || stats.difficult > 0 ? (
              <div className="relative mt-4 flex gap-2 border-t border-border pt-4">
                {hasDue ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="brand"
                    onClick={() => {
                      setConfigPreset({ strategy: "due" });
                      setConfigOpen(true);
                    }}
                    className="min-h-[40px] flex-1 rounded-full sm:flex-none sm:px-5"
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
                    className="min-h-[40px] flex-1 rounded-full sm:flex-none sm:px-5"
                  >
                    Practice difficult
                    <span className="rounded-full bg-highlight-soft px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-highlight-text tabular-nums">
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
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 pb-3">
          <CardTitle className="text-base sm:text-lg font-semibold">
            Continue learning
          </CardTitle>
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
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </CardHeader>

        <CardContent>
          {continuePreview.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-5 py-8 text-center">
              <MemorizeIcon
                className="mb-2.5 h-8 w-8 text-brand-text"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                No memorization history yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Highlight any passage in a reviewer and tap{" "}
                <strong className="font-medium text-foreground">
                  Memorize
                </strong>
                , or start a session from your notes.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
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
                      className="group flex w-full flex-col gap-2 rounded-[16px] border border-border bg-surface-subtle/40 p-3.5 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:opacity-60"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground group-hover:text-brand-text transition-colors">
                            {rec.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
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
                          className="h-1.5 flex-1 overflow-hidden rounded-full bg-border/80"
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
                        <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                          {pct}%
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Memorization Modes */}
      <section aria-label="Memorization modes" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Memorization modes
          </h2>
        </div>

        {/* Guided Flow Highlight Card */}
        <button
          type="button"
          onClick={() => {
            setConfigPreset({ preferredMode: "guided" });
            setConfigOpen(true);
          }}
          className="group flex w-full items-center justify-between gap-4 rounded-[20px] border border-brand/30 bg-brand-soft/35 p-4 text-left transition-colors hover:border-brand/55 hover:bg-brand-soft/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                Guided learning flow
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Study → Progressive hiding → First letter → Independent recall →
                Spaced review
              </p>
            </div>
          </div>
          <ArrowRight
            className="h-4 w-4 shrink-0 text-brand-text transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>

        {/* 2x2 Mode Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                className="group flex items-start justify-between gap-3 rounded-[18px] border border-border bg-card p-4 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Icon
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand-text"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      {card.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {card.description}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </button>
            );
          })}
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
                      ? "border-brand bg-brand-soft text-brand-text"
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
            <ul className="space-y-2">
              {filteredCustomItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-[14px] border border-border bg-card p-3.5"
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
                    className="h-8 w-8 shrink-0 rounded-full text-destructive-text hover:bg-destructive-soft"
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
          <ul className="space-y-2">
            {filteredSheetRecords.map((rec) => {
              const due = isMemorizeItemDue(rec);
              return (
                <li key={rec.itemId}>
                  <button
                    type="button"
                    disabled={Boolean(openingItemId)}
                    onClick={() => void handleLaunchTrackedRecord(rec)}
                    className="flex w-full items-start justify-between gap-3 rounded-[14px] border border-border bg-card p-3.5 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle/60 cursor-pointer"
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
                      <p className="text-[11px] text-subtle-foreground">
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
