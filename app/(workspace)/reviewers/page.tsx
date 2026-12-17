"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  Hash,
  MoreHorizontal,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  DeleteIcon,
  EditIcon,
  ReviewersIcon,
  SearchIcon,
  SubjectsIcon,
  UploadIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { toggleReviewerBookmark } from "@/lib/storage/local-store";
import { deleteReviewerAction } from "@/lib/offline/study-actions";
import {
  invalidateCachedReviewer,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { notifySuccess, notifyWarning } from "@/lib/ui/toast";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { ReviewerGridSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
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
  IncrementalListFooter,
  useIncrementalList,
} from "@/components/ui/incremental-list";
import {
  classifySelection,
  createCustomSelection,
  resolveSelectedIds,
  selectAllItems,
  type MultiSelectOption,
  type MultiSelectionState,
} from "@/lib/ui/multi-select";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";

const ReviewerEditorDialog = dynamic(
  () =>
    import("@/components/reviewers/reviewer-editor-dialog").then(
      (m) => m.ReviewerEditorDialog
    ),
  { ssr: false }
);

export default function ReviewersPage() {
  const { userId, catalog, loading, refreshCatalog, subjectById, topicById } =
    useCatalog();
  const study = useLocalStudy();

  const [query, setQuery] = React.useState("");
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [subjectSelection, setSubjectSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [tagSelection, setTagSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingReviewer, setEditingReviewer] = React.useState<{
    id: string;
    topic_id: string;
    title: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<{
    id: string;
    title: string;
  } | null>(null);

  const hasTopics = (catalog?.topics.length ?? 0) > 0;

  const openCreate = React.useCallback(() => {
    if (!hasTopics) {
      notifyWarning("Create a topic first", {
        description:
          "Add a subject and at least one topic before creating a reviewer note.",
      });
      return;
    }
    setEditingReviewer(null);
    setEditorOpen(true);
  }, [hasTopics]);

  const bookmarkedIds = React.useMemo(
    () => new Set(study.bookmarkedReviewers.map((b) => b.reviewerId)),
    [study.bookmarkedReviewers]
  );

  const subjectOptions = React.useMemo<MultiSelectOption[]>(() => {
    const reviewers = catalog?.reviewers ?? [];
    const counts = new Map<string, number>();
    for (const r of reviewers) {
      const topic = topicById.get(r.topic_id);
      if (topic?.subject_id) {
        counts.set(topic.subject_id, (counts.get(topic.subject_id) ?? 0) + 1);
      }
    }
    return (catalog?.subjects ?? []).map((subject) => {
      const count = counts.get(subject.id) ?? 0;
      return {
        id: subject.id,
        label: subject.name,
        meta: `${count} ${count === 1 ? "note" : "notes"}`,
      };
    });
  }, [catalog, topicById]);

  const subjectEligibleIds = React.useMemo(
    () => subjectOptions.map((o) => o.id),
    [subjectOptions]
  );

  const tagOptions = React.useMemo<MultiSelectOption[]>(() => {
    const map = new Map<string, { display: string; count: number }>();
    for (const r of catalog?.reviewers ?? []) {
      const seenInReviewer = new Set<string>();
      for (const tag of r.tags ?? []) {
        const lower = tag.toLowerCase();
        if (seenInReviewer.has(lower)) continue;
        seenInReviewer.add(lower);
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
  }, [catalog]);

  const tagEligibleIds = React.useMemo(
    () => tagOptions.map((o) => o.id),
    [tagOptions]
  );

  const subjectStatus = React.useMemo(
    () => classifySelection(subjectSelection, subjectEligibleIds),
    [subjectSelection, subjectEligibleIds]
  );
  const tagStatus = React.useMemo(
    () => classifySelection(tagSelection, tagEligibleIds),
    [tagSelection, tagEligibleIds]
  );

  const selectedSubjectIdSet = React.useMemo(
    () => new Set(resolveSelectedIds(subjectSelection, subjectEligibleIds)),
    [subjectSelection, subjectEligibleIds]
  );
  const selectedTagIdSet = React.useMemo(
    () => new Set(resolveSelectedIds(tagSelection, tagEligibleIds)),
    [tagSelection, tagEligibleIds]
  );

  const filteredReviewers = React.useMemo(() => {
    const list = catalog?.reviewers ?? [];
    if (subjectEligibleIds.length > 0 && subjectStatus === "none") return [];
    if (tagEligibleIds.length > 0 && tagStatus === "none") return [];

    const q = query.trim().toLowerCase();
    return list.filter((reviewer) => {
      const topic = topicById.get(reviewer.topic_id);
      if (
        subjectStatus === "partial" &&
        (!topic?.subject_id || !selectedSubjectIdSet.has(topic.subject_id))
      ) {
        return false;
      }
      if (
        tagStatus === "partial" &&
        !(reviewer.tags ?? []).some((t) =>
          selectedTagIdSet.has(t.toLowerCase())
        )
      ) {
        return false;
      }
      if (!q) return true;
      const subject = topic ? subjectById.get(topic.subject_id) : undefined;
      return (
        reviewer.title.toLowerCase().includes(q) ||
        (topic?.name ?? "").toLowerCase().includes(q) ||
        (subject?.name ?? "").toLowerCase().includes(q) ||
        (reviewer.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    catalog,
    query,
    subjectEligibleIds.length,
    tagEligibleIds.length,
    subjectStatus,
    tagStatus,
    selectedSubjectIdSet,
    selectedTagIdSet,
    topicById,
    subjectById,
  ]);

  const listResetKey = `${query}|${subjectSelection.mode}:${
    subjectSelection.mode === "custom" ? subjectSelection.ids.join(",") : ""
  }|${tagSelection.mode}:${
    tagSelection.mode === "custom" ? tagSelection.ids.join(",") : ""
  }`;
  const reviewersList = useIncrementalList(filteredReviewers, {
    pageSize: 18,
    resetKey: listResetKey,
  });

  const resetFilters = () => {
    setQuery("");
    setSubjectSelection(selectAllItems());
    setTagSelection(selectAllItems());
  };

  const handleToggleBookmark = (
    reviewerId: string,
    topicId: string,
    subjectId: string
  ) => {
    const added = toggleReviewerBookmark(userId, {
      reviewerId,
      topicId,
      subjectId,
    });
    notifySuccess(added ? "Reviewer bookmarked" : "Bookmark removed");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await deleteReviewerAction(deleteTarget.id);
    if (!res.ok) {
      return res;
    }
    await invalidateCatalogCache(userId);
    await invalidateCachedReviewer(userId, deleteTarget.id);
    await refreshCatalog();
    notifySuccess("Reviewer deleted", {
      description: `"${deleteTarget.title}" was permanently removed.`,
    });
    setDeleteTarget(null);
  };

  const activeFilterCount =
    (subjectEligibleIds.length > 0 && subjectStatus !== "all" ? 1 : 0) +
    (tagEligibleIds.length > 0 && tagStatus !== "all" ? 1 : 0);

  const hasActiveFilters = Boolean(query.trim()) || activeFilterCount > 0;

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Reviewers"
        actions={
          (catalog?.reviewers.length ?? 0) > 0 && hasTopics ? (
            <div data-requires-online className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
              <Button
                asChild
                variant="outline"
                className="h-11 w-full rounded-full px-3.5 sm:h-10 sm:w-auto justify-center"
              >
                <Link href="/import" prefetch={false}>
                  <UploadIcon
                    className="h-4 w-4 shrink-0 text-brand-text"
                    aria-hidden="true"
                  />
                  <span className="truncate">Smart Import</span>
                </Link>
              </Button>
              <Button
                onClick={openCreate}
                className="h-11 w-full rounded-full px-3.5 sm:h-10 sm:w-auto justify-center"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">New reviewer</span>
              </Button>
            </div>
          ) : (
            <Button data-requires-online
              asChild
              variant="outline"
              className={cn(PRIMARY_ACTION_BUTTON_CLASS, "rounded-full px-4")}
            >
              <Link href="/import" prefetch={false}>
                <UploadIcon
                  className="h-4 w-4 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <span>Smart Import</span>
              </Link>
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="flex items-center gap-2 p-3.5 sm:p-4">
          <div className="relative min-w-0 flex-1 md:max-w-sm">
            <SearchIcon
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reviewers..."
              aria-label="Search reviewers"
              className="h-10 sm:h-9 rounded-full pl-9 pr-8 text-sm"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear reviewer search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 ml-auto shrink-0">
            <Button
              type="button"
              variant={activeFilterCount > 0 ? "soft" : "outline"}
              size="sm"
              onClick={() => setFiltersOpen(true)}
              aria-label="Filter reviewers"
              className="h-10 sm:h-9 rounded-full px-3.5 gap-1.5 text-xs sm:text-[13px]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Filters</span>
              {activeFilterCount > 0 ? (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white tabular-nums">
                  {activeFilterCount}
                </span>
              ) : null}
            </Button>

            {hasActiveFilters ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-9 shrink-0 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Reset
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {loading && !catalog ? (
        <ReviewerGridSkeleton count={4} />
      ) : filteredReviewers.length === 0 ? (
        <EmptyState
          icon={ReviewersIcon}
          title={
            hasActiveFilters ? "No matching reviewers" : "No reviewer notes yet"
          }
          description={
            hasActiveFilters
              ? "Try adjusting your search or subject filter."
              : hasTopics
                ? "Create your first reviewer note to start studying."
                : "Create a subject and topic first."
          }
          action={
            hasActiveFilters ? (
              <Button variant="outline" onClick={resetFilters}>
                Reset filters
              </Button>
            ) : hasTopics ? (
              <div data-requires-online className="flex flex-wrap items-center justify-center gap-2">
                <Button onClick={openCreate}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New reviewer
                </Button>
                <Button asChild variant="outline">
                  <Link href="/import" prefetch={false}>
                    <UploadIcon className="h-4 w-4 text-brand-text" aria-hidden="true" />
                    Smart Import
                  </Link>
                </Button>
              </div>
            ) : (
              <div data-requires-online className="flex flex-wrap items-center justify-center gap-2">
                <Button asChild variant="brand">
                  <Link href="/import" prefetch={false}>
                    <UploadIcon className="h-4 w-4" aria-hidden="true" />
                    Smart Import
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/subjects?new=1" prefetch={false}>
                    Create a subject first
                  </Link>
                </Button>
              </div>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          <div className={cn("grid grid-cols-1 md:grid-cols-2", CARD_GRID_GAP_CLASS)}>
            {reviewersList.visibleItems.map((reviewer) => {
            const topic = topicById.get(reviewer.topic_id);
            const subject = topic
              ? subjectById.get(topic.subject_id)
              : undefined;
            const isBookmarked = bookmarkedIds.has(reviewer.id);

            return (
              <Card
                key={reviewer.id}
                className="group relative isolate overflow-hidden cursor-pointer transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle/35 has-[a.card-stretch-link:focus-visible]:ring-2 has-[a.card-stretch-link:focus-visible]:ring-ring"
              >
                <Link
                  href={`/reviewers/${reviewer.id}`}
                  prefetch={false}
                  aria-label={`Open ${reviewer.title}`}
                  className="card-stretch-link absolute inset-0 z-[2] rounded-[22px] focus-visible:outline-none"
                />
                <CardContent className="flex h-full flex-col justify-between gap-4 p-5 sm:p-6">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        {subject ? (
                          <Badge
                            variant="brand"
                            title={subject.name}
                            className="max-w-full min-w-0"
                          >
                            <span className="truncate">{subject.name}</span>
                          </Badge>
                        ) : null}
                        {topic ? (
                          <Badge
                            variant="default"
                            title={topic.name}
                            className="max-w-full min-w-0"
                          >
                            <span className="truncate">{topic.name}</span>
                          </Badge>
                        ) : null}
                      </div>

                      <div className="relative z-10 flex items-center gap-0.5 shrink-0">
                        <IconTooltip
                          label={isBookmarked ? "Remove bookmark" : "Bookmark"}
                        >
                          <Button
                            variant="ghost"
                            size="iconSm"
                            onClick={() =>
                              handleToggleBookmark(
                                reviewer.id,
                                reviewer.topic_id,
                                topic?.subject_id ?? ""
                              )
                            }
                            aria-label={
                              isBookmarked
                                ? "Remove bookmark"
                                : "Bookmark reviewer"
                            }
                            aria-pressed={isBookmarked}
                          >
                            <Bookmark
                              className={`h-4 w-4 ${
                                isBookmarked
                                  ? "fill-brand text-brand"
                                  : "text-muted-foreground"
                              }`}
                              aria-hidden="true"
                            />
                          </Button>
                        </IconTooltip>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button data-requires-online
                              variant="ghost"
                              size="iconSm"
                              aria-label={`More actions for ${reviewer.title}`}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <MoreHorizontal
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuItem
                              onSelect={() => {
                                setEditingReviewer({
                                  id: reviewer.id,
                                  topic_id: reviewer.topic_id,
                                  title: reviewer.title,
                                });
                                setEditorOpen(true);
                              }}
                            >
                              <EditIcon
                                className="h-4 w-4 text-muted-foreground"
                                aria-hidden="true"
                              />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              destructive
                              onSelect={() =>
                                setDeleteTarget({
                                  id: reviewer.id,
                                  title: reviewer.title,
                                })
                              }
                            >
                              <DeleteIcon
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    <h2 className="line-clamp-2 text-lg font-medium leading-snug text-foreground group-hover:text-brand-text transition-colors break-words">
                      {reviewer.title}
                    </h2>

                    {reviewer.tags && reviewer.tags.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {reviewer.tags.slice(0, 4).map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setTagSelection(
                                createCustomSelection(
                                  [tag.toLowerCase()],
                                  tagEligibleIds
                                )
                              )
                            }
                            className="relative z-10 inline-flex items-center gap-0.5 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-brand-soft hover:text-brand-text transition-colors cursor-pointer"
                          >
                            <Hash className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
                            {tag}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3.5">
                    <span className="text-xs text-subtle-foreground">
                      Updated {formatRelativeDate(reviewer.updated_at)}
                    </span>
                    <span
                      aria-hidden="true"
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors group-hover:border-border-strong group-hover:bg-surface-subtle"
                    >
                      Read notes
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          </div>
          <IncrementalListFooter
            visibleCount={reviewersList.visibleItems.length}
            totalCount={reviewersList.totalCount}
            remainingCount={reviewersList.remainingCount}
            pageSize={reviewersList.pageSize}
            itemLabel="reviewers"
            onShowMore={reviewersList.showMore}
            onShowAll={reviewersList.showAll}
          />
        </div>
      )}

      {/* Unified Reviewer Filters Adaptive Sheet */}
      <AdaptiveSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        title="Filter reviewers"
        description="Filter your reviewer library by subjects or tags."
        size="sm"
        footer={
          <ModalActionFooter>
            <Button
              type="button"
              variant="cancel"
              disabled={activeFilterCount === 0}
              onClick={() => {
                setSubjectSelection(selectAllItems());
                setTagSelection(selectAllItems());
              }}
            >
              Reset filters
            </Button>
            <Button type="button" onClick={() => setFiltersOpen(false)}>
              Show {filteredReviewers.length}
            </Button>
          </ModalActionFooter>
        }
      >
        <ConfigRowGroup>
          <AdaptiveMultiSelect
            variant="row"
            label="Subjects"
            sheetTitle="Filter by subjects"
            options={subjectOptions}
            value={subjectSelection}
            onApply={setSubjectSelection}
            allLabel="All subjects"
            emptyLabel="Select subjects"
            singularNoun="subject"
            pluralNoun="subjects"
            icon={SubjectsIcon}
            searchPlaceholder="Search subjects..."
            grouped={false}
          />
          {tagOptions.length > 0 ? (
            <AdaptiveMultiSelect
              variant="row"
              label="Tags"
              sheetTitle="Filter by tags"
              options={tagOptions}
              value={tagSelection}
              onApply={setTagSelection}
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

      {editorOpen ? (
        <ReviewerEditorDialog
          key={editingReviewer?.id ?? "new-reviewer"}
          open={editorOpen}
          onOpenChange={setEditorOpen}
          userId={userId}
          subjects={catalog?.subjects ?? []}
          topics={catalog?.topics ?? []}
          editingReviewer={editingReviewer}
          onSaved={() => void refreshCatalog()}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        tone="destructive"
        icon={DeleteIcon}
        title="Delete reviewer?"
        description={
          <>
            <strong className="font-medium text-foreground">
              {deleteTarget?.title}
            </strong>{" "}
            will be permanently deleted. This action cannot be undone.
          </>
        }
        confirmLabel="Delete reviewer"
        loadingLabel="Deleting..."
        onConfirm={confirmDelete}
      />
    </div>
  );
}
