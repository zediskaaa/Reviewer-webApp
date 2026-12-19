"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRouteParams } from "@/hooks/use-route-params";
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Hash,
  Info,
  List,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  RefreshCw,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import {
  useCatalog,
  useSuppressFloatingDock,
} from "@/components/providers/workspace-provider";
import {
  DeleteIcon,
  EditIcon,
  FlashcardsIcon,
  MemorizeIcon,
  OfflineIcon,
  ReviewersIcon,
  SearchIcon,
  UploadIcon,
} from "@/components/icons/folion-icons";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  detachBackNavigationSentinels,
  useBackNavigationLayer,
} from "@/hooks/use-back-navigation-layer";
import {
  useAnimatedPresence,
  useFloatingDismiss,
  useRetainedValue,
} from "@/hooks/use-floating-dismiss";
import {
  clearSelectionDismissed,
  createSelectionDismissGuard,
  markSelectionDismissed,
  shouldSuppressSelectionReopen,
} from "@/lib/ui/floating-dismiss";
import { MOTION_DURATIONS } from "@/lib/ui/motion";
import { loadReviewerContent } from "@/lib/cache/repository";
import {
  recordRecentReviewer,
  setPendingMemorizeLaunch,
  toggleReviewerBookmark,
} from "@/lib/storage/local-store";
import {
  deleteReviewerAction,
  updateReviewerAction,
} from "@/lib/offline/study-actions";
import { analyzeReviewerForRepair } from "@/lib/import/repair";
import { ReviewerRepairSheet } from "@/components/reviewers/reviewer-repair-sheet";
import {
  invalidateCachedReviewer,
  invalidateCatalogCache,
  type CachedReviewerRecord,
} from "@/lib/cache/indexed-db";
import {
  extractHeadingsFromRichDoc,
  extractImageIdsFromDoc,
} from "@/lib/rich-text/schema";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import {
  extractMarkdownHeadings,
  MarkdownReader,
} from "@/components/reviewers/markdown-reader";
import { ContentsShortcut } from "@/components/reviewers/contents-shortcut";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import {
  stripStudyMetaFromMarkdown,
  stripStudyMetaFromRichDoc,
} from "@/lib/reviewers/study-meta";
import {
  stripRedundantExplanationsFromMarkdown,
  stripRedundantExplanationsFromRichDoc,
} from "@/lib/reviewers/explanation-quality";
import type { FlashcardInitialDraft } from "@/components/flashcards/flashcard-editor-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ReviewerDetailSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CARD_GRID_GAP_CLASS, PAGE_STACK_CLASS } from "@/components/layout/page-header";
import { scrollToSectionSmart } from "@/lib/ui/smart-scroll";
import { cn, formatRelativeDate } from "@/lib/utils";

const ReviewerEditorDialog = dynamic(
  () =>
    import("@/components/reviewers/reviewer-editor-dialog").then(
      (m) => m.ReviewerEditorDialog
    ),
  { ssr: false }
);

const FlashcardEditorDialog = dynamic(
  () =>
    import("@/components/flashcards/flashcard-editor-dialog").then(
      (m) => m.FlashcardEditorDialog
    ),
  { ssr: false }
);


/** Ids come from the address, also for pages opened offline (see the hook). */
const ROUTE_PATTERN = /^\/reviewers\/([^/]+)$/;
const ROUTE_PARAMS = ["reviewerId"] as const;

/** False when the reader wants the link in a new tab or window. */
function isPlainClick(event: React.MouseEvent): boolean {
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

export default function ReviewerDetailPage() {
  const params = useRouteParams<{ reviewerId: string }>(ROUTE_PATTERN, ROUTE_PARAMS);
  const router = useRouter();
  const {
    userId,
    catalog,
    refreshCatalog,
    reviewerById,
    topicById,
    subjectById,
    questionCountByTopic,
    flashcardCountByTopic,
  } = useCatalog();
  const study = useLocalStudy();

  const [reviewer, setReviewer] = React.useState<CachedReviewerRecord | null>(
    null
  );
  const [source, setSource] = React.useState<
    "cache" | "network" | "offline-cache" | null
  >(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [inDocSearch, setInDocSearch] = React.useState("");
  const [matchCount, setMatchCount] = React.useState(0);
  const [activeMatch, setActiveMatch] = React.useState(0);
  const [mobileTocOpen, setMobileTocOpen] = React.useState(false);
  const [tocQuery, setTocQuery] = React.useState("");
  const [contentsButton, setContentsButton] =
    React.useState<HTMLButtonElement | null>(null);
  const openMobileToc = () => {
    setTocQuery("");
    setMobileTocOpen(true);
  };
  const [detailsSheetOpen, setDetailsSheetOpen] = React.useState(false);
  const [focusMode, setFocusMode] = React.useState(false);

  useSuppressFloatingDock(focusMode);
  useBackNavigationLayer(focusMode, () => {
    setFocusMode(false);
    return "close";
  });

  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [repairOpen, setRepairOpen] = React.useState(false);
  const [repairApplying, setRepairApplying] = React.useState(false);

  const repairPlan = React.useMemo(
    () =>
      reviewer
        ? analyzeReviewerForRepair({
            content: reviewer.content,
            content_json: reviewer.content_json,
          })
        : null,
    [reviewer]
  );

  // Convert Reviewer Notes -> Flashcard contextual selection state
  const articleRef = React.useRef<HTMLDivElement | null>(null);
  const snippetPillRef = React.useRef<HTMLDivElement | null>(null);
  const snippetDismissGuardRef = React.useRef(createSelectionDismissGuard());
  const [selectedSnippet, setSelectedSnippet] = React.useState<{
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const [flashcardDraft, setFlashcardDraft] =
    React.useState<FlashcardInitialDraft | null>(null);
  const [flashcardDialogOpen, setFlashcardDialogOpen] = React.useState(false);

  const catalogMeta = reviewerById.get(params.reviewerId);
  const expectedUpdatedAt = catalogMeta?.updated_at;

  React.useEffect(() => {
    let cancelled = false;
    void loadReviewerContent(userId, params.reviewerId, expectedUpdatedAt, false)
      .then((res) => {
        if (cancelled) return;
        setReviewer(res.reviewer);
        setSource(res.source);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          getFriendlyErrorMessage(
            err,
            "Unable to load reviewer content. Check your connection and try again."
          )
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, params.reviewerId, expectedUpdatedAt]);

  const fetchContent = React.useCallback(
    async (forceRefresh = true, showFeedback = false) => {
      setRefreshing(true);
      setError(null);
      try {
        const res = await loadReviewerContent(
          userId,
          params.reviewerId,
          expectedUpdatedAt,
          forceRefresh
        );
        setReviewer(res.reviewer);
        setSource(res.source);
        if (showFeedback) {
          notifySuccess("Reviewer synced");
        }
      } catch (err) {
        const friendly = getFriendlyErrorMessage(
          err,
          "Unable to refresh reviewer content."
        );
        setError(friendly);
        if (showFeedback && reviewer) {
          notifyError("Unable to sync reviewer", friendly);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId, params.reviewerId, expectedUpdatedAt, reviewer]
  );

  // Opened offline, this is the downloaded copy: fetch the latest one quietly
  // when the connection returns, so editing never starts from an old copy.
  React.useEffect(() => {
    if (source !== "offline-cache") return;
    let timer: number | null = null;
    const handleOnline = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        if (navigator.onLine) void fetchContent(true, false);
      }, 1500);
    };
    window.addEventListener("online", handleOnline);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("online", handleOnline);
    };
  }, [source, fetchContent]);

  const handleConfirmRepair = React.useCallback(
    async (repaired: {
      content: string;
      content_json: CachedReviewerRecord["content_json"];
      appliedCount: number;
    }) => {
      if (!reviewer || repaired.appliedCount === 0) {
        setRepairOpen(false);
        return;
      }
      setRepairApplying(true);
      try {
        const res = await updateReviewerAction(reviewer.id, {
          topic_id: reviewer.topic_id,
          title: reviewer.title,
          content: repaired.content,
          content_json: repaired.content_json ?? null,
          tags: reviewer.tags ?? [],
        });
        if (!res.ok) {
          notifyError("Unable to apply repair", res.error);
          return;
        }
        await invalidateCachedReviewer(userId, reviewer.id);
        await invalidateCatalogCache(userId);
        await refreshCatalog();
        await fetchContent(true, false);
        setRepairOpen(false);
        notifySuccess(
          `Repaired ${repaired.appliedCount} ${
            repaired.appliedCount === 1 ? "section" : "sections"
          }`,
          {
            description:
              "Answers, explanations, and metadata are now cleanly separated for Memorize.",
          }
        );
      } catch (err) {
        notifyError(
          "Unable to apply repair",
          getFriendlyErrorMessage(err, "Check your connection and try again.")
        );
      } finally {
        setRepairApplying(false);
      }
    },
    [reviewer, userId, refreshCatalog, fetchContent]
  );

  React.useEffect(() => {
    if (!reviewer) return;
    const topic = topicById.get(reviewer.topic_id);
    recordRecentReviewer(userId, {
      reviewerId: reviewer.id,
      topicId: reviewer.topic_id,
      subjectId: topic?.subject_id ?? "",
      title: reviewer.title,
    });
  }, [userId, reviewer, topicById]);

  const isRichDoc = Boolean(reviewer?.content_json);

  const headings = React.useMemo(() => {
    if (!reviewer) return [];
    if (reviewer.content_json) {
      return extractHeadingsFromRichDoc(reviewer.content_json);
    }
    return extractMarkdownHeadings(reviewer.content);
  }, [reviewer]);

  // A section picked in the sheet waits here until the sheet has closed: the page
  // behind an open sheet can't scroll.
  const pendingSectionRef = React.useRef<string | null>(null);

  const goToSection = React.useCallback((id: string) => {
    const heading = document.getElementById(id);
    if (!heading) return;
    window.history.replaceState(window.history.state, "", `#${id}`);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    scrollToSectionSmart(heading);
  }, []);

  const reviewerImageIds = React.useMemo(
    () => extractImageIdsFromDoc(reviewer?.content_json),
    [reviewer?.content_json]
  );

  // Sync match count for rich-text viewer DOM marks
  React.useEffect(() => {
    if (!isRichDoc) return;
    const raf = window.requestAnimationFrame(() => {
      if (inDocSearch.trim().length < 2) {
        setMatchCount(0);
        return;
      }
      const hits = articleRef.current?.querySelectorAll("[data-search-hit]") ?? [];
      setMatchCount(hits.length);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isRichDoc, inDocSearch, reviewer]);

  React.useEffect(() => {
    if (!inDocSearch.trim() || matchCount === 0) return;
    const el = document.querySelector<HTMLElement>(
      `[data-search-hit="${activeMatch}"]`
    );
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeMatch, inDocSearch, matchCount]);

  // Keyboard shortcuts: F for Focus Mode, Escape to exit Focus Mode
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (e.key === "Escape" && focusMode) {
        setFocusMode(false);
        return;
      }
      if (
        !inEditable &&
        !editOpen &&
        !flashcardDialogOpen &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        setFocusMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode, editOpen, flashcardDialogOpen]);

  // Contextual "Convert selection to flashcard" popover when selecting text inside reviewer
  const handleReaderSelection = React.useCallback(() => {
    const container = articleRef.current;
    // Holding a finger on text selects it, so on touch screens the pill would
    // pop up over the notes while reading. It is for mouse selections only.
    const isTouch = window.matchMedia("(pointer: coarse)").matches;
    if (!container || isTouch || editOpen || deleteOpen || flashcardDialogOpen) {
      setSelectedSnippet(null);
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      clearSelectionDismissed(snippetDismissGuardRef.current);
      setSelectedSnippet(null);
      return;
    }
    const text = sel.toString().trim();
    if (text.length < 3 || text.length > 1500) {
      clearSelectionDismissed(snippetDismissGuardRef.current);
      setSelectedSnippet(null);
      return;
    }
    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) {
      setSelectedSnippet(null);
      return;
    }

    const snippetKey = `${range.startOffset}:${range.endOffset}:${text.slice(0, 48)}`;
    if (shouldSuppressSelectionReopen(snippetDismissGuardRef.current, snippetKey)) {
      return;
    }

    const rangeRect = range.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    if (rangeRect.width <= 0 && rangeRect.height <= 0) {
      setSelectedSnippet(null);
      return;
    }
    const halfPill = Math.min(160, Math.max(96, containerRect.width / 2 - 8));
    const left =
      containerRect.width <= halfPill * 2 + 8
        ? containerRect.width / 2
        : Math.max(
            halfPill,
            Math.min(
              containerRect.width - halfPill,
              rangeRect.left + rangeRect.width / 2 - containerRect.left
            )
          );
    const top = Math.max(8, rangeRect.top - containerRect.top - 52);
    setSelectedSnippet({ text, top, left });
  }, [editOpen, deleteOpen, flashcardDialogOpen]);

  // Keep reader selection pill synced with native selection changes (keyboard select and clear)
  React.useEffect(() => {
    if (typeof document === "undefined") return;
    let rafId: number | null = null;
    const onSelectionChange = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        handleReaderSelection();
      });
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [handleReaderSelection]);

  const effectiveSelectedSnippet =
    editOpen || deleteOpen || flashcardDialogOpen ? null : selectedSnippet;

  useFloatingDismiss({
    open: Boolean(effectiveSelectedSnippet),
    refs: [snippetPillRef],
    onDismiss: (reason) => {
      if (reason !== "selection-cleared") {
        const sel = typeof window !== "undefined" ? window.getSelection() : null;
        if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          const text = sel.toString().trim();
          markSelectionDismissed(
            snippetDismissGuardRef.current,
            `${range.startOffset}:${range.endOffset}:${text.slice(0, 48)}`
          );
        }
      } else {
        clearSelectionDismissed(snippetDismissGuardRef.current);
      }
      setSelectedSnippet(null);
    },
  });

  const snippetPresence = useAnimatedPresence(
    Boolean(effectiveSelectedSnippet),
    MOTION_DURATIONS.dismissMs
  );
  const renderedSnippet = useRetainedValue(
    effectiveSelectedSnippet,
    snippetPresence.mounted
  );

  const openNoteToFlashcard = (mode: "flashcard_basic" | "flashcard_cloze") => {
    if (!reviewer) return;
    const snippet = selectedSnippet?.text ?? "";
    setFlashcardDraft({
      type: mode,
      topicId: reviewer.topic_id,
      frontText: snippet,
      tags: reviewer.tags ?? [],
      suggestedImageIds: reviewerImageIds,
    });
    setSelectedSnippet(null);
    window.getSelection()?.removeAllRanges();
    setFlashcardDialogOpen(true);
  };

  const openMemorizeFromSelection = () => {
    if (!reviewer) return;
    const snippet = selectedSnippet?.text?.trim() ?? "";
    if (!snippet) return;
    const matchedTopic = topicById.get(reviewer.topic_id);
    setPendingMemorizeLaunch({
      sourceKind: "selection",
      selectedText: snippet,
      reviewerId: reviewer.id,
      topicId: reviewer.topic_id,
      subjectId: matchedTopic?.subject_id,
      title: reviewer.title,
      autoOpenConfig: true,
      createdAt: Date.now(),
    });
    setSelectedSnippet(null);
    window.getSelection()?.removeAllRanges();
    router.push("/memorize");
  };

  const openMemorizeReviewer = () => {
    if (!reviewer) return;
    const matchedTopic = topicById.get(reviewer.topic_id);
    setPendingMemorizeLaunch({
      sourceKind: "reviewer",
      reviewerId: reviewer.id,
      topicId: reviewer.topic_id,
      subjectId: matchedTopic?.subject_id,
      title: reviewer.title,
      autoOpenConfig: true,
      createdAt: Date.now(),
    });
    router.push("/memorize");
  };

  const topic = reviewer ? topicById.get(reviewer.topic_id) : undefined;
  const subject = topic ? subjectById.get(topic.subject_id) : undefined;
  const topicQuestionCount = reviewer
    ? (questionCountByTopic.get(reviewer.topic_id) ?? 0)
    : 0;
  const topicFlashcardCount = reviewer
    ? (flashcardCountByTopic.get(reviewer.topic_id) ?? topicQuestionCount)
    : 0;

  const isBookmarked = study.bookmarkedReviewers.some(
    (b) => b.reviewerId === params.reviewerId
  );

  const handleToggleBookmark = () => {
    if (!reviewer) return;
    const added = toggleReviewerBookmark(userId, {
      reviewerId: reviewer.id,
      topicId: reviewer.topic_id,
      subjectId: topic?.subject_id ?? "",
    });
    playSound(added ? "bookmark" : "navTap");
    notifySuccess(added ? "Saved to Bookmarks" : "Bookmark removed");
  };

  const handleDelete = async () => {
    if (!reviewer) return;
    const res = await deleteReviewerAction(reviewer.id);
    if (!res.ok) {
      return res;
    }
    await invalidateCatalogCache(userId);
    await invalidateCachedReviewer(userId, reviewer.id);
    await refreshCatalog();
    notifySuccess("Reviewer deleted", {
      description: `"${reviewer.title}" was permanently removed.`,
    });
    router.replace("/reviewers");
  };

  if (loading && !reviewer) {
    return <ReviewerDetailSkeleton />;
  }

  if (error && !reviewer) {
    return (
      <EmptyState
        icon={OfflineIcon}
        title="Unable to open reviewer"
        description={error}
        action={
          <Button
            onClick={() => void fetchContent(true, true)}
            loading={refreshing}
            loadingText="Retrying..."
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        }
      />
    );
  }

  if (!reviewer) {
    return (
      <EmptyState
        icon={ReviewersIcon}
        title="Reviewer not found"
        description="This reviewer note does not exist in your workspace or was deleted."
        action={
          <Button asChild>
            <Link href="/reviewers" prefetch={false}>
              Back to reviewers
            </Link>
          </Button>
        }
      />
    );
  }

  const showToc = !focusMode && headings.length >= 2;
  const reviewerTags = reviewer.tags ?? [];
  const hasQuizAction = topicQuestionCount > 0;
  const hasFlashcardAction = topicFlashcardCount > 0;
  const hasBothStudyActions = hasQuizAction && hasFlashcardAction;
  const hasSingleStudyAction =
    (hasQuizAction || hasFlashcardAction) && !hasBothStudyActions;

  const utilityActionsCluster = (
    <div data-requires-online
      role="group"
      aria-label="Reviewer management actions"
      className="inline-flex items-center gap-0.5 shrink-0"
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setEditOpen(true)}
        aria-label="Edit reviewer"
        className="h-9 rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
      >
        <EditIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden min-[340px]:inline">Edit</span>
      </Button>

      <span
        aria-hidden="true"
        className="mx-1 h-4 w-px shrink-0 bg-border/90"
      />

      <IconTooltip label="Append via Smart Import">
        <Button
          asChild
          variant="ghost"
          size="iconSm"
          aria-label="Append questions via Smart Import"
          className="h-9 w-9 rounded-full text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
        >
          <Link href={`/import?appendReviewer=${reviewer.id}`} prefetch={false}>
            <UploadIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </IconTooltip>

      <IconTooltip label="Sync latest copy">
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => void fetchContent(true, true)}
          disabled={refreshing}
          aria-label="Refresh reviewer content"
          className="h-9 w-9 rounded-full text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
            aria-hidden="true"
          />
        </Button>
      </IconTooltip>

      <IconTooltip label="Delete reviewer">
        <Button
          variant="ghost"
          size="iconSm"
          className="h-9 w-9 rounded-full text-muted-foreground hover:text-destructive-text"
          aria-label="Delete reviewer"
          onClick={() => setDeleteOpen(true)}
        >
          <DeleteIcon className="h-4 w-4" aria-hidden="true" />
        </Button>
      </IconTooltip>
    </div>
  );

  const readerArticle = (
    <div
      ref={articleRef}
      onPointerDown={() => clearSelectionDismissed(snippetDismissGuardRef.current)}
      onMouseUp={handleReaderSelection}
      className="relative mx-auto max-w-[68ch]"
    >
      {/* Floating Contextual Study Selection Pill (Memorize, Flashcard, Cloze) */}
      {snippetPresence.mounted && renderedSnippet ? (
        <div
          ref={snippetPillRef}
          role="toolbar"
          aria-label="Study actions for selected text"
          data-state={snippetPresence.state}
          style={{
            top: renderedSnippet.top,
            left: renderedSnippet.left,
            transform: "translateX(-50%)",
          }}
          className={cn(
            "folio-selection-pill absolute z-20 flex max-w-[calc(100%-8px)] flex-wrap items-center justify-center gap-0.5 rounded-full border border-border-strong px-1.5 py-1",
            snippetPresence.state === "closed"
              ? "folio-selection-exit-above pointer-events-none"
              : "folio-selection-enter-above"
          )}
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 rounded-full px-2.5 text-xs font-medium text-brand-text hover:bg-surface-subtle"
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={openMemorizeFromSelection}
          >
            <MemorizeIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Memorize
          </Button>
          <span data-requires-online className="h-3.5 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 rounded-full px-2.5 text-xs text-foreground hover:bg-surface-subtle hover:text-brand-text"
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => openNoteToFlashcard("flashcard_basic")}
            data-requires-online
          >
            <FlashcardsIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden min-[380px]:inline">Create flashcard</span>
            <span className="min-[380px]:hidden">Card</span>
          </Button>
          <span data-requires-online className="h-3.5 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 rounded-full px-2.5 text-xs text-foreground hover:bg-surface-subtle hover:text-brand-text"
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => openNoteToFlashcard("flashcard_cloze")}
            data-requires-online
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden min-[380px]:inline">Create Cloze</span>
            <span className="min-[380px]:hidden">Cloze</span>
          </Button>
        </div>
      ) : null}

      {reviewer.content_json ? (
        <RichTextViewer
          doc={stripRedundantExplanationsFromRichDoc(
            stripStudyMetaFromRichDoc(reviewer.content_json)
          )}
          searchQuery={inDocSearch}
          activeMatchIndex={activeMatch}
        />
      ) : (
        <MarkdownReader
          content={stripRedundantExplanationsFromMarkdown(
            stripStudyMetaFromMarkdown(reviewer.content)
          )}
          searchQuery={inDocSearch}
          activeMatchIndex={activeMatch}
          onMatchCountChange={setMatchCount}
        />
      )}
    </div>
  );

  return (
    <div
      className={cn(
        focusMode
          ? "folio-page-gutter-x fixed inset-0 z-40 overflow-y-auto bg-background pt-[calc(1rem+var(--folion-safe-top))] pb-[calc(1.25rem+var(--folion-safe-bottom))] md:py-5 lg:py-6"
          : cn("mx-auto w-full max-w-[1160px]", PAGE_STACK_CLASS)
      )}
    >
      {focusMode ? (
        <div className={cn("mx-auto max-w-[820px]", PAGE_STACK_CLASS)}>
          <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
            <div className="min-w-0">
              <p className="folio-label">Focus Mode</p>
              <h1 className="truncate text-foreground font-sans text-[28px] sm:text-[36px] font-semibold leading-[1.2] tracking-[-0.02em]">
                {reviewer.title}
              </h1>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button data-requires-online
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <EditIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </Button>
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

          <div className="py-6 sm:py-10">{readerArticle}</div>
        </div>
      ) : (
        <>
          {repairPlan?.hasIssues ? (
            <div className="flex flex-col gap-4 border-y border-border py-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5 min-w-0">
                <Wrench
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Structure cleanup available for Memorize ({repairPlan.changes.length}{" "}
                    {repairPlan.changes.length === 1 ? "section" : "sections"})
                  </p>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                    Separate reviewer descriptions, explanations, and metadata cleanly without removing notes or study progress.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="brand"
                size="sm"
                onClick={() => setRepairOpen(true)}
                className="h-9 shrink-0 rounded-full px-4 text-xs"
              >
                Preview repair
              </Button>
            </div>
          ) : null}

          <header className="space-y-7">
              {/* Header Metadata Row (Desktop integrates right-aligned borderless utility controls here) */}
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-4 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {subject ? (
                      <Link
                        href={`/subjects/${subject.id}`}
                        prefetch={false}
                        className="inline-flex min-w-0 max-w-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Badge
                          variant="brand"
                          className="hover:opacity-85 transition-opacity"
                        >
                          {subject.name}
                        </Badge>
                      </Link>
                    ) : null}
                    {topic ? (
                      <Link
                        href={`/subjects/${topic.subject_id}?topic=${topic.id}`}
                        prefetch={false}
                        className="inline-flex min-w-0 max-w-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Badge
                          variant="default"
                          className="hover:border-border-strong transition-colors"
                        >
                          {topic.name}
                        </Badge>
                      </Link>
                    ) : null}
                    {source === "offline-cache" ? (
                      <Badge variant="highlight">Offline copy</Badge>
                    ) : null}
                    {reviewerTags.slice(0, 3).map((tag) => (
                      <Badge
                        key={tag}
                        variant="default"
                        className="gap-1 font-normal"
                      >
                        <Hash className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
                        {tag}
                      </Badge>
                    ))}
                    {reviewerTags.length > 3 ? (
                      <button
                        type="button"
                        onClick={() => setDetailsSheetOpen(true)}
                        className="inline-flex items-center rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground hover:border-border-strong hover:text-foreground transition-colors cursor-pointer tabular-nums"
                      >
                        +{reviewerTags.length - 3} more
                      </button>
                    ) : null}
                  </div>
                  <h1 className="text-foreground break-words font-sans text-[28px] sm:text-[36px] font-semibold leading-[1.2] tracking-[-0.02em]">
                    {reviewer.title}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Updated {formatRelativeDate(reviewer.updated_at)}
                  </p>
                </div>

                {/* Desktop right-aligned compact utility actions */}
                <div className="hidden lg:flex lg:items-center lg:pt-0.5">
                  {utilityActionsCluster}
                </div>

                {/* Mobile & Tablet compact More actions menu (eliminates extra utility row) */}
                <div className="flex items-center lg:hidden shrink-0">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label="More reviewer actions"
                        className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem data-requires-online onSelect={() => setEditOpen(true)}>
                        <EditIcon
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        Edit reviewer
                      </DropdownMenuItem>
                      <DropdownMenuItem data-requires-online
                        disabled={refreshing}
                        onSelect={() => void fetchContent(true, true)}
                      >
                        <RefreshCw
                          className={cn(
                            "h-4 w-4 text-muted-foreground",
                            refreshing && "animate-spin"
                          )}
                          aria-hidden="true"
                        />
                        Sync latest copy
                      </DropdownMenuItem>
                      <DropdownMenuItem data-requires-online asChild>
                        <Link
                          href={`/import?appendReviewer=${reviewer.id}`}
                          prefetch={false}
                        >
                          <UploadIcon
                            className="h-4 w-4 text-brand-text"
                            aria-hidden="true"
                          />
                          Append via Smart Import
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setDetailsSheetOpen(true)}>
                        <Info
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        Tags &amp; details
                      </DropdownMenuItem>
                      <DropdownMenuSeparator data-requires-online />
                      <DropdownMenuItem data-requires-online
                        destructive
                        onSelect={() => setDeleteOpen(true)}
                      >
                        <DeleteIcon className="h-4 w-4" aria-hidden="true" />
                        Delete reviewer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              {/* Grouped Reviewer & Study Action Toolbar */}
              <div className="space-y-2 lg:flex lg:items-center lg:justify-between lg:gap-3 lg:space-y-0">
                {/* Primary Reviewer Actions: Focus, New card, Bookmark */}
                <div
                  role="group"
                  aria-label="Reviewer actions"
                  className="grid grid-cols-3 gap-2 lg:flex lg:items-center lg:gap-1.5"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setFocusMode(true)}
                    title="Distraction-free Focus Mode (F)"
                    className="h-10 lg:h-9 w-full lg:w-auto px-2.5 lg:px-3 text-xs sm:text-[13px] justify-center"
                  >
                    <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Focus</span>
                  </Button>

                  <Button data-requires-online
                    variant="outline"
                    size="sm"
                    onClick={() => openNoteToFlashcard("flashcard_basic")}
                    className="h-10 lg:h-9 w-full lg:w-auto px-2.5 lg:px-3 text-xs sm:text-[13px] justify-center"
                  >
                    <Sparkles
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">New card</span>
                  </Button>

                  <Button
                    variant={isBookmarked ? "soft" : "outline"}
                    size="sm"
                    onClick={handleToggleBookmark}
                    aria-pressed={isBookmarked}
                    aria-label={
                      isBookmarked ? "Remove bookmark" : "Bookmark reviewer"
                    }
                    className="h-10 lg:h-9 w-full lg:w-auto px-2.5 lg:px-3 text-xs sm:text-[13px] justify-center"
                  >
                    <Bookmark
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        isBookmarked && "fill-current"
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {isBookmarked ? (
                        <>
                          <span className="hidden min-[390px]:inline">
                            Bookmarked
                          </span>
                          <span className="min-[390px]:hidden">Saved</span>
                        </>
                      ) : (
                        "Bookmark"
                      )}
                    </span>
                  </Button>
                </div>

                {/* Study Actions (Practice quiz, Flashcards & Memorize) */}
                <div
                  role="group"
                  aria-label="Study actions"
                  className={cn(
                    hasBothStudyActions
                      ? "grid grid-cols-2 sm:grid-cols-3 gap-2 lg:flex lg:items-center lg:gap-2"
                      : hasSingleStudyAction
                        ? "grid grid-cols-2 gap-2 lg:flex lg:items-center lg:gap-2"
                        : "flex items-center gap-2"
                  )}
                >
                  {hasQuizAction ? (
                    <Button
                      asChild
                      size="sm"
                      className="h-10 lg:h-9 w-full lg:w-auto px-3.5 lg:px-4 text-xs sm:text-[13px] justify-center"
                    >
                      <Link
                        href={`/quiz?subject=${topic?.subject_id ?? "all"}&topic=${reviewer.topic_id}`}
                        prefetch={false}
                      >
                        <span className="truncate">Practice quiz</span>
                      </Link>
                    </Button>
                  ) : null}

                  {hasFlashcardAction ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-10 lg:h-9 w-full lg:w-auto px-3.5 lg:px-4 text-xs sm:text-[13px] justify-center"
                    >
                      <Link
                        href={`/flashcards?subject=${topic?.subject_id ?? "all"}&topic=${reviewer.topic_id}`}
                        prefetch={false}
                      >
                        <span className="truncate tabular-nums">
                          Flashcards ({topicFlashcardCount})
                        </span>
                      </Link>
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={openMemorizeReviewer}
                    className={cn(
                      "h-10 lg:h-9 px-3.5 lg:px-4 text-xs sm:text-[13px] justify-center",
                      hasBothStudyActions
                        ? "col-span-2 sm:col-span-1 w-full lg:w-auto"
                        : hasSingleStudyAction
                          ? "w-full lg:w-auto"
                          : "w-full sm:w-auto"
                    )}
                  >
                    <span className="truncate">Memorize</span>
                  </Button>
                </div>
              </div>

              {/* Unified Single-Row Search & Contents Bar */}
              <div className="flex items-center gap-2 border-t border-border pt-5">
                <div
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-1.5",
                    !showToc && "sm:max-w-md",
                    showToc && "xl:max-w-md"
                  )}
                >
                  <div className="relative min-w-0 flex-1">
                    <SearchIcon
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      value={inDocSearch}
                      onChange={(e) => {
                        setInDocSearch(e.target.value);
                        setActiveMatch(0);
                      }}
                      placeholder="Find in this reviewer..."
                      aria-label="Search within current reviewer"
                      className="h-10 sm:h-9 rounded-full pl-9 pr-8 text-sm"
                    />
                    {inDocSearch ? (
                      <button
                        type="button"
                        onClick={() => {
                          setInDocSearch("");
                          setActiveMatch(0);
                        }}
                        aria-label="Clear find in reviewer"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  {inDocSearch.trim().length >= 2 ? (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <span className="text-xs text-muted-foreground tabular-nums px-1">
                        {matchCount > 0 ? `${activeMatch + 1}/${matchCount}` : "0"}
                      </span>
                      <IconTooltip label="Previous match">
                        <Button
                          variant="ghost"
                          size="iconSm"
                          disabled={matchCount === 0}
                          aria-label="Previous match"
                          onClick={() =>
                            setActiveMatch((prev) =>
                              prev <= 0 ? matchCount - 1 : prev - 1
                            )
                          }
                          className="h-8 w-8 rounded-full"
                        >
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </IconTooltip>
                      <IconTooltip label="Next match">
                        <Button
                          variant="ghost"
                          size="iconSm"
                          disabled={matchCount === 0}
                          aria-label="Next match"
                          onClick={() =>
                            setActiveMatch((prev) => (prev + 1) % matchCount)
                          }
                          className="h-8 w-8 rounded-full"
                        >
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </IconTooltip>
                    </div>
                  ) : null}
                </div>

                {showToc ? (
                  <Button
                    ref={setContentsButton}
                    variant="outline"
                    size="sm"
                    onClick={openMobileToc}
                    aria-expanded={mobileTocOpen}
                    aria-label={`Table of contents (${headings.length} sections)`}
                    className="h-10 sm:h-9 shrink-0 rounded-full px-3 sm:px-3.5 gap-1.5 text-xs sm:text-[13px] xl:hidden"
                  >
                    <List className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span
                      className={cn(
                        inDocSearch.trim().length >= 2
                          ? "hidden sm:inline"
                          : "hidden min-[380px]:inline"
                      )}
                    >
                      Contents
                    </span>
                    <span className="tabular-nums">({headings.length})</span>
                  </Button>
                ) : null}
              </div>
          </header>

          <div className={cn("grid grid-cols-1 xl:grid-cols-12 items-start", CARD_GRID_GAP_CLASS)}>
            <div
              className={cn(
                "min-w-0 py-4 sm:py-8",
                showToc ? "xl:col-span-9" : "xl:col-span-12"
              )}
            >
              {readerArticle}
            </div>

            {showToc ? (
              <aside className="hidden xl:block xl:col-span-3 sticky top-24">
                {/* Never taller than the viewport: the list scrolls on its own. */}
                <div className="flex max-h-[calc(100dvh-7.5rem)] flex-col overflow-hidden border-l border-border pl-6 pt-8">
                  <div className="flex min-h-0 flex-1 flex-col">
                    <p className="folio-label mb-4 shrink-0 pr-3">
                      Table of contents
                    </p>
                    <nav
                      aria-label="Table of contents"
                      className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-3"
                    >
                      <ul className="space-y-2 text-sm">
                        {headings.map((h) => (
                          <li
                            key={h.id}
                            className={h.level === 3 ? "pl-3.5" : undefined}
                          >
                            <a
                              href={`#${h.id}`}
                              onClick={(event) => {
                                if (!isPlainClick(event)) return;
                                event.preventDefault();
                                goToSection(h.id);
                              }}
                              className="block py-0.5 leading-snug text-muted-foreground transition-colors hover:text-foreground"
                            >
                              {h.text}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </nav>
                  </div>
                </div>
              </aside>
            ) : null}
          </div>
        </>
      )}

      {showToc ? (
        <ContentsShortcut
          anchor={contentsButton}
          sectionCount={headings.length}
          onOpen={openMobileToc}
        />
      ) : null}

      {/* Searchable Table of Contents Adaptive Sheet (Mobile & Tablet) */}
      {showToc ? (
        <AdaptiveSheet
          open={mobileTocOpen}
          onOpenChange={setMobileTocOpen}
          title="Table of contents"
          description={`${headings.length} sections in this reviewer`}
          size="sm"
          onCloseAutoFocus={(event) => {
            const id = pendingSectionRef.current;
            if (!id) return;
            pendingSectionRef.current = null;
            event.preventDefault();
            goToSection(id);
          }}
          headerExtra={
            headings.length > 6 ? (
              <div className="relative">
                <SearchIcon
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={tocQuery}
                  onChange={(e) => setTocQuery(e.target.value)}
                  placeholder="Jump to section..."
                  aria-label="Filter table of contents"
                  className="h-10 rounded-full pl-9 pr-8 text-sm"
                />
                {tocQuery ? (
                  <button
                    type="button"
                    onClick={() => setTocQuery("")}
                    aria-label="Clear section filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null
          }
        >
          <nav aria-label="Table of contents">
            {(() => {
              const q = tocQuery.trim().toLowerCase();
              const filteredHeadings = q
                ? headings.filter((h) => h.text.toLowerCase().includes(q))
                : headings;
              if (filteredHeadings.length === 0) {
                return (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    No sections matched &ldquo;{tocQuery}&rdquo;.
                  </p>
                );
              }
              return (
                <ul className="space-y-1">
                  {filteredHeadings.map((h) => (
                    <li
                      key={h.id}
                      className={h.level === 3 ? "pl-4" : undefined}
                    >
                      <a
                        href={`#${h.id}`}
                        onClick={(event) => {
                          if (!isPlainClick(event)) return;
                          event.preventDefault();
                          pendingSectionRef.current = h.id;
                          detachBackNavigationSentinels();
                          setMobileTocOpen(false);
                        }}
                        className="flex min-h-[44px] items-center rounded-[12px] px-3 py-2 text-sm text-foreground/90 transition-colors hover:bg-surface-subtle active:bg-surface-subtle hover:text-brand-text"
                      >
                        {h.text}
                      </a>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </nav>
        </AdaptiveSheet>
      ) : null}

      {/* On-Demand Reviewer Tags & Details Sheet */}
      <AdaptiveSheet
        open={detailsSheetOpen}
        onOpenChange={setDetailsSheetOpen}
        title="Tags & details"
        description={reviewer.title}
        size="sm"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-muted-foreground">Created</p>
              <p className="mt-1 font-medium text-foreground">
                {formatRelativeDate(reviewer.created_at)}
              </p>
            </div>
            <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-muted-foreground">Last updated</p>
              <p className="mt-1 font-medium text-foreground">
                {formatRelativeDate(reviewer.updated_at)}
              </p>
            </div>
            <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-muted-foreground">Sections</p>
              <p className="mt-1 font-medium tabular-nums text-foreground">
                {headings.length}
              </p>
            </div>
            <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-muted-foreground">Embedded images</p>
              <p className="mt-1 font-medium tabular-nums text-foreground">
                {reviewerImageIds.length}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Tags ({reviewerTags.length})
            </p>
            {reviewerTags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {reviewerTags.map((tag) => (
                  <Badge key={tag} variant="default" className="gap-1 font-normal">
                    <Hash className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
                    {tag}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No tags assigned to this reviewer.
              </p>
            )}
          </div>
        </div>
      </AdaptiveSheet>

      {editOpen ? (
        <ReviewerEditorDialog
          key={`edit-${reviewer.id}-${reviewer.updated_at}`}
          open={editOpen}
          onOpenChange={setEditOpen}
          userId={userId}
          subjects={catalog?.subjects ?? []}
          topics={catalog?.topics ?? []}
          editingReviewer={{
            id: reviewer.id,
            topic_id: reviewer.topic_id,
            title: reviewer.title,
            content: reviewer.content,
            content_json: reviewer.content_json,
            tags: reviewer.tags,
          }}
          onSaved={() => {
            void refreshCatalog();
            void fetchContent(true, false);
          }}
        />
      ) : null}

      {flashcardDialogOpen ? (
        <FlashcardEditorDialog
          key={`note-to-fc-${flashcardDraft?.type ?? "basic"}-${flashcardDraft?.frontText?.slice(0, 16) ?? "empty"}`}
          open={flashcardDialogOpen}
          onOpenChange={setFlashcardDialogOpen}
          userId={userId}
          subjects={catalog?.subjects ?? []}
          topics={catalog?.topics ?? []}
          defaultTopicId={reviewer.topic_id}
          initialDraft={flashcardDraft}
          onSaved={() => {
            void refreshCatalog();
          }}
        />
      ) : null}

      {repairPlan && repairPlan.hasIssues ? (
        <ReviewerRepairSheet
          open={repairOpen}
          onOpenChange={setRepairOpen}
          reviewerTitle={reviewer.title}
          plan={repairPlan}
          applying={repairApplying}
          onConfirmRepair={handleConfirmRepair}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="destructive"
        icon={DeleteIcon}
        title="Delete reviewer?"
        description={
          <>
            <strong className="font-medium text-foreground">
              {reviewer.title}
            </strong>{" "}
            will be permanently deleted. This action cannot be undone.
          </>
        }
        confirmLabel="Delete reviewer"
        loadingLabel="Deleting..."
        onConfirm={handleDelete}
      />
    </div>
  );
}
