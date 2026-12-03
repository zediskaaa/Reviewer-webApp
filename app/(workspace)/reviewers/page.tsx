"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  useCatalog,
  useContextualHeaderAction,
} from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { toggleReviewerBookmark } from "@/lib/storage/local-store";
import { deleteReviewerAction } from "@/features/study/actions";
import {
  invalidateCachedReviewer,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRelativeDate } from "@/lib/utils";
import { toast } from "sonner";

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
  const [selectedSubject, setSelectedSubject] = React.useState<string>("all");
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
  const [deleting, setDeleting] = React.useState(false);

  const hasTopics = (catalog?.topics.length ?? 0) > 0;

  const openCreate = React.useCallback(() => {
    if (!hasTopics) {
      toast.error("Create a subject and topic first before adding a reviewer.");
      return;
    }
    setEditingReviewer(null);
    setEditorOpen(true);
  }, [hasTopics]);

  useContextualHeaderAction("New Reviewer", openCreate);

  const bookmarkedIds = React.useMemo(
    () => new Set(study.bookmarkedReviewers.map((b) => b.reviewerId)),
    [study.bookmarkedReviewers]
  );

  const filteredReviewers = React.useMemo(() => {
    const list = catalog?.reviewers ?? [];
    const q = query.trim().toLowerCase();
    return list.filter((reviewer) => {
      const topic = topicById.get(reviewer.topic_id);
      if (selectedSubject !== "all" && topic?.subject_id !== selectedSubject) {
        return false;
      }
      if (!q) return true;
      const subject = topic ? subjectById.get(topic.subject_id) : undefined;
      return (
        reviewer.title.toLowerCase().includes(q) ||
        (topic?.name ?? "").toLowerCase().includes(q) ||
        (subject?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [catalog, query, selectedSubject, topicById, subjectById]);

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
    toast.success(added ? "Reviewer bookmarked" : "Bookmark removed");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteReviewerAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await invalidateCatalogCache(userId);
      await invalidateCachedReviewer(userId, deleteTarget.id);
      await refreshCatalog();
      toast.success("Reviewer deleted");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Reviewers
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your private Markdown study notes, fetched on demand and cached locally.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reviewers..."
              aria-label="Search reviewers"
              className="rounded-full pl-10"
            />
          </div>

          <Select value={selectedSubject} onValueChange={setSelectedSubject}>
            <SelectTrigger
              className="w-full sm:w-52 rounded-full"
              aria-label="Filter by subject"
            >
              <SelectValue placeholder="All subjects" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All subjects</SelectItem>
              {(catalog?.subjects ?? []).map((subject) => (
                <SelectItem key={subject.id} value={subject.id}>
                  {subject.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading && !catalog ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-36 rounded-[22px]" />
          <Skeleton className="h-36 rounded-[22px]" />
          <Skeleton className="h-36 rounded-[22px]" />
          <Skeleton className="h-36 rounded-[22px]" />
        </div>
      ) : filteredReviewers.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={
            query || selectedSubject !== "all"
              ? "No matching reviewers"
              : "No reviewer notes yet"
          }
          description={
            query || selectedSubject !== "all"
              ? "Try adjusting your search or subject filter."
              : hasTopics
                ? "Create your first Markdown reviewer note for distraction-free study."
                : "Create a subject and topic first to start writing reviewer notes."
          }
          action={
            query || selectedSubject !== "all" ? (
              <Button
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setSelectedSubject("all");
                }}
              >
                Reset filters
              </Button>
            ) : hasTopics ? (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Reviewer
              </Button>
            ) : (
              <Button asChild>
                <Link href="/subjects?new=1" prefetch={false}>
                  Create a subject first
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredReviewers.map((reviewer) => {
            const topic = topicById.get(reviewer.topic_id);
            const subject = topic
              ? subjectById.get(topic.subject_id)
              : undefined;
            const isBookmarked = bookmarkedIds.has(reviewer.id);

            return (
              <Card
                key={reviewer.id}
                className="group transition-colors duration-150 hover:border-border-strong"
              >
                <CardContent className="flex h-full flex-col justify-between gap-4 p-5 sm:p-6">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {subject ? (
                          <Badge variant="brand">{subject.name}</Badge>
                        ) : null}
                        {topic ? (
                          <Badge variant="default">{topic.name}</Badge>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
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
                            isBookmarked ? "Remove bookmark" : "Bookmark reviewer"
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
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label={`Edit ${reviewer.title}`}
                          onClick={() => {
                            setEditingReviewer({
                              id: reviewer.id,
                              topic_id: reviewer.topic_id,
                              title: reviewer.title,
                            });
                            setEditorOpen(true);
                          }}
                        >
                          <Pencil
                            className="h-3.5 w-3.5 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </Button>
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label={`Delete ${reviewer.title}`}
                          onClick={() =>
                            setDeleteTarget({
                              id: reviewer.id,
                              title: reviewer.title,
                            })
                          }
                        >
                          <Trash2
                            className="h-3.5 w-3.5 text-destructive-text"
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    </div>

                    <Link
                      href={`/reviewers/${reviewer.id}`}
                      prefetch={false}
                      className="block focus-visible:outline-none"
                    >
                      <h2 className="text-lg font-medium leading-snug text-foreground group-hover:text-brand-text transition-colors">
                        {reviewer.title}
                      </h2>
                    </Link>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3.5">
                    <span className="text-xs text-subtle-foreground">
                      Updated {formatRelativeDate(reviewer.updated_at)}
                    </span>
                    <Button asChild variant="outline" size="sm" className="h-8 px-3.5">
                      <Link href={`/reviewers/${reviewer.id}`} prefetch={false}>
                        Read notes
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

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

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete reviewer &ldquo;{deleteTarget?.title}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This reviewer note will be permanently removed from your workspace.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction destructive onClick={confirmDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete reviewer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
