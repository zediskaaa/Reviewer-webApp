"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  Layers,
  List,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { loadReviewerContent } from "@/lib/cache/repository";
import {
  recordRecentReviewer,
  toggleReviewerBookmark,
} from "@/lib/storage/local-store";
import { deleteReviewerAction } from "@/features/study/actions";
import {
  invalidateCachedReviewer,
  invalidateCatalogCache,
  type CachedReviewerRecord,
} from "@/lib/cache/indexed-db";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import {
  extractMarkdownHeadings,
  MarkdownReader,
} from "@/components/reviewers/markdown-reader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ReviewerDetailSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { formatRelativeDate } from "@/lib/utils";

const ReviewerEditorDialog = dynamic(
  () =>
    import("@/components/reviewers/reviewer-editor-dialog").then(
      (m) => m.ReviewerEditorDialog
    ),
  { ssr: false }
);

export default function ReviewerDetailPage() {
  const params = useParams<{ reviewerId: string }>();
  const router = useRouter();
  const {
    userId,
    catalog,
    refreshCatalog,
    reviewerById,
    topicById,
    subjectById,
    questionCountByTopic,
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

  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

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
        if (showFeedback) {
          notifyError("Unable to sync reviewer", friendly);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId, params.reviewerId, expectedUpdatedAt]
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

  const headings = React.useMemo(
    () => (reviewer ? extractMarkdownHeadings(reviewer.content) : []),
    [reviewer]
  );

  React.useEffect(() => {
    if (!inDocSearch.trim() || matchCount === 0) return;
    const el = document.querySelector<HTMLElement>(
      `[data-search-hit="${activeMatch}"]`
    );
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeMatch, inDocSearch, matchCount]);

  const topic = reviewer ? topicById.get(reviewer.topic_id) : undefined;
  const subject = topic ? subjectById.get(topic.subject_id) : undefined;
  const topicQuestionCount = reviewer
    ? (questionCountByTopic.get(reviewer.topic_id) ?? 0)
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
    notifySuccess(added ? "Saved to Bookmarks" : "Bookmark removed");
  };

  const handleDelete = async () => {
    if (!reviewer) return;
    const res = await deleteReviewerAction(reviewer.id);
    if (!res.ok) {
      notifyError("Unable to delete reviewer", res.error);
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
        icon={WifiOff}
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
        icon={FileText}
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

  const showToc = headings.length >= 2;

  return (
    <div className="mx-auto max-w-[1160px] space-y-5">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground min-w-0"
      >
        <Link
          href={subject ? `/subjects/${subject.id}` : "/reviewers"}
          prefetch={false}
          className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {subject ? subject.name : "Reviewers"}
        </Link>
        {topic ? (
          <>
            <span aria-hidden="true">/</span>
            <Link
              href={`/subjects/${topic.subject_id}?topic=${topic.id}`}
              prefetch={false}
              className="truncate max-w-[200px] hover:text-foreground transition-colors"
            >
              {topic.name}
            </Link>
          </>
        ) : null}
        <span aria-hidden="true">/</span>
        <span className="truncate max-w-[260px] font-medium text-foreground">
          {reviewer.title}
        </span>
      </nav>

      <Card>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {subject ? <Badge variant="brand">{subject.name}</Badge> : null}
                {topic ? <Badge variant="default">{topic.name}</Badge> : null}
                {source === "offline-cache" ? (
                  <Badge variant="highlight">Offline copy</Badge>
                ) : null}
              </div>
              <h1 className="text-[24px] sm:text-[32px] font-semibold leading-tight tracking-tight text-foreground break-words">
                {reviewer.title}
              </h1>
              <p className="text-xs text-subtle-foreground">
                Created {formatRelativeDate(reviewer.created_at)} · Updated{" "}
                {formatRelativeDate(reviewer.updated_at)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant={isBookmarked ? "soft" : "outline"}
                size="sm"
                onClick={handleToggleBookmark}
                aria-pressed={isBookmarked}
              >
                <Bookmark
                  className={`h-4 w-4 ${isBookmarked ? "fill-current" : ""}`}
                  aria-hidden="true"
                />
                {isBookmarked ? "Bookmarked" : "Bookmark"}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </Button>

              <IconTooltip label="Delete reviewer">
                <Button
                  variant="ghost"
                  size="iconSm"
                  aria-label="Delete reviewer"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2
                    className="h-4 w-4 text-destructive-text"
                    aria-hidden="true"
                  />
                </Button>
              </IconTooltip>

              <IconTooltip label="Sync latest copy">
                <Button
                  variant="outline"
                  size="iconSm"
                  onClick={() => void fetchContent(true, true)}
                  disabled={refreshing}
                  aria-label="Refresh reviewer content"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </Button>
              </IconTooltip>

              {topicQuestionCount > 0 ? (
                <>
                  <Button asChild size="sm">
                    <Link
                      href={`/quiz?subject=${topic?.subject_id ?? "all"}&topic=${reviewer.topic_id}`}
                      prefetch={false}
                    >
                      <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                      Practice quiz
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/flashcards?subject=${topic?.subject_id ?? "all"}&topic=${reviewer.topic_id}`}
                      prefetch={false}
                    >
                      <Layers className="h-4 w-4" aria-hidden="true" />
                      Flashcards
                    </Link>
                  </Button>
                </>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 w-full sm:max-w-sm">
              <div className="relative flex-1">
                <Search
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
                  className="h-9 rounded-full pl-9 pr-9 text-sm"
                />
                {inDocSearch ? (
                  <button
                    type="button"
                    onClick={() => {
                      setInDocSearch("");
                      setActiveMatch(0);
                    }}
                    aria-label="Clear find in reviewer"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              {inDocSearch.trim().length >= 2 ? (
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs text-muted-foreground tabular-nums px-1.5">
                    {matchCount > 0 ? `${activeMatch + 1}/${matchCount}` : "0"}
                  </span>
                  <IconTooltip label="Previous match">
                    <Button
                      variant="outline"
                      size="iconSm"
                      disabled={matchCount === 0}
                      aria-label="Previous match"
                      onClick={() =>
                        setActiveMatch((prev) =>
                          prev <= 0 ? matchCount - 1 : prev - 1
                        )
                      }
                      className="h-8 w-8"
                    >
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </IconTooltip>
                  <IconTooltip label="Next match">
                    <Button
                      variant="outline"
                      size="iconSm"
                      disabled={matchCount === 0}
                      aria-label="Next match"
                      onClick={() =>
                        setActiveMatch((prev) => (prev + 1) % matchCount)
                      }
                      className="h-8 w-8"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </IconTooltip>
                </div>
              ) : null}
            </div>

            {showToc ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMobileTocOpen((v) => !v)}
                aria-expanded={mobileTocOpen}
                className="xl:hidden self-start sm:self-auto"
              >
                <List className="h-4 w-4" aria-hidden="true" />
                Contents ({headings.length})
              </Button>
            ) : null}
          </div>

          {showToc && mobileTocOpen ? (
            <nav
              aria-label="Table of contents"
              className="rounded-[16px] border border-border bg-surface-subtle p-4 xl:hidden"
            >
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-subtle-foreground">
                On this page
              </p>
              <ul className="space-y-1.5 text-sm">
                {headings.map((h) => (
                  <li key={h.id} className={h.level === 3 ? "pl-4" : undefined}>
                    <a
                      href={`#${h.id}`}
                      onClick={() => setMobileTocOpen(false)}
                      className="block py-0.5 text-muted-foreground hover:text-brand-text transition-colors"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <Card className={showToc ? "xl:col-span-9" : "xl:col-span-12"}>
          <CardContent className="px-5 py-7 sm:px-10 sm:py-10">
            <div className="mx-auto max-w-[68ch]">
              <MarkdownReader
                content={reviewer.content}
                searchQuery={inDocSearch}
                activeMatchIndex={activeMatch}
                onMatchCountChange={setMatchCount}
              />
            </div>
          </CardContent>
        </Card>

        {showToc ? (
          <aside className="hidden xl:block xl:col-span-3 sticky top-24">
            <Card>
              <CardContent className="p-5">
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                  Table of contents
                </p>
                <nav aria-label="Table of contents">
                  <ul className="space-y-2 text-sm">
                    {headings.map((h) => (
                      <li
                        key={h.id}
                        className={h.level === 3 ? "pl-3.5" : undefined}
                      >
                        <a
                          href={`#${h.id}`}
                          className="block leading-snug text-muted-foreground hover:text-brand-text transition-colors"
                        >
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              </CardContent>
            </Card>
          </aside>
        ) : null}
      </div>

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
          }}
          onSaved={() => {
            void refreshCatalog();
            void fetchContent(true, false);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="destructive"
        icon={Trash2}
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
