"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FilePlus2,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  useCatalog,
  useContextualHeaderAction,
} from "@/components/providers/workspace-provider";
import {
  createTopicAction,
  deleteTopicAction,
  updateTopicAction,
} from "@/features/study/actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { topicInputSchema } from "@/lib/validation/schemas";
import type { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { formatRelativeDate } from "@/lib/utils";
import { toast } from "sonner";

const ReviewerEditorDialog = dynamic(
  () =>
    import("@/components/reviewers/reviewer-editor-dialog").then(
      (m) => m.ReviewerEditorDialog
    ),
  { ssr: false }
);

type TopicFormInput = z.input<typeof topicInputSchema>;

interface TopicSummary {
  id: string;
  subject_id: string;
  name: string;
  description: string | null;
}

function SubjectDetailContent() {
  const params = useParams<{ subjectId: string }>();
  const searchParams = useSearchParams();
  const highlightedTopicId = searchParams.get("topic");

  const {
    userId,
    catalog,
    loading,
    refreshCatalog,
    subjectById,
    topicsBySubject,
    reviewersByTopic,
    questionCountByTopic,
    questionCountBySubject,
    reviewerCountBySubject,
  } = useCatalog();

  const [topicQuery, setTopicQuery] = React.useState("");
  const [topicDialogOpen, setTopicDialogOpen] = React.useState(false);
  const [editingTopic, setEditingTopic] = React.useState<TopicSummary | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = React.useState<TopicSummary | null>(
    null
  );
  const [deleting, setDeleting] = React.useState(false);

  const [reviewerDialogTopicId, setReviewerDialogTopicId] = React.useState<
    string | null
  >(null);

  const topicForm = useForm<TopicFormInput>({
    resolver: zodResolver(topicInputSchema),
    defaultValues: { subject_id: params.subjectId, name: "", description: "" },
  });

  const subject = subjectById.get(params.subjectId);
  const topics = React.useMemo(
    () => topicsBySubject.get(params.subjectId) ?? [],
    [topicsBySubject, params.subjectId]
  );

  const openCreateTopic = React.useCallback(() => {
    setEditingTopic(null);
    topicForm.reset({
      subject_id: params.subjectId,
      name: "",
      description: "",
    });
    setTopicDialogOpen(true);
  }, [params.subjectId, topicForm]);

  useContextualHeaderAction(subject ? "New Topic" : null, openCreateTopic);

  const openEditTopic = (topic: TopicSummary) => {
    setEditingTopic(topic);
    topicForm.reset({
      subject_id: topic.subject_id,
      name: topic.name,
      description: topic.description ?? "",
    });
    setTopicDialogOpen(true);
  };

  const onSaveTopic = async (values: TopicFormInput) => {
    const payload = { ...values, subject_id: params.subjectId };
    const res = editingTopic
      ? await updateTopicAction(editingTopic.id, payload)
      : await createTopicAction(payload);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    await invalidateCatalogCache(userId);
    await refreshCatalog();
    toast.success(editingTopic ? "Topic updated" : "Topic created");
    setTopicDialogOpen(false);
  };

  const confirmDeleteTopic = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteTopicAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await invalidateCatalogCache(userId);
      await invalidateCachedTopicQuestions(userId, deleteTarget.id);
      await refreshCatalog();
      toast.success("Topic deleted");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filteredTopics = React.useMemo(() => {
    const q = topicQuery.trim().toLowerCase();
    if (!q) return topics;
    return topics.filter((topic) => {
      if (
        topic.name.toLowerCase().includes(q) ||
        (topic.description ?? "").toLowerCase().includes(q)
      ) {
        return true;
      }
      const notes = reviewersByTopic.get(topic.id) ?? [];
      return notes.some((r) => r.title.toLowerCase().includes(q));
    });
  }, [topics, topicQuery, reviewersByTopic]);

  if (loading && !catalog) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-32 rounded-[22px]" />
        <Skeleton className="h-48 rounded-[22px]" />
      </div>
    );
  }

  if (!subject) {
    return (
      <EmptyState
        icon={BookOpen}
        title="Subject not found"
        description="This subject does not exist in your workspace or was deleted."
        action={
          <Button asChild>
            <Link href="/subjects" prefetch={false}>
              Back to subjects
            </Link>
          </Button>
        }
      />
    );
  }

  const totalQuestions = questionCountBySubject.get(subject.id) ?? 0;
  const totalReviewers = reviewerCountBySubject.get(subject.id) ?? 0;
  const deleteNoteCount = deleteTarget
    ? (reviewersByTopic.get(deleteTarget.id)?.length ?? 0)
    : 0;
  const deleteQuestionCount = deleteTarget
    ? (questionCountByTopic.get(deleteTarget.id) ?? 0)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link
          href="/subjects"
          prefetch={false}
          className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Subjects
        </Link>
        <span aria-hidden="true">/</span>
        <span className="truncate font-medium text-foreground">{subject.name}</span>
      </div>

      {/* Subject Hero Card */}
      <Card>
        <CardContent className="flex flex-col gap-5 p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-[26px] sm:text-[32px] font-semibold leading-tight tracking-tight text-foreground">
              {subject.name}
            </h1>
            {subject.description ? (
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {subject.description}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 pt-1 tabular-nums">
              <Badge variant="default">
                {topics.length} {topics.length === 1 ? "topic" : "topics"}
              </Badge>
              <Badge variant="default">
                {totalReviewers} {totalReviewers === 1 ? "reviewer" : "reviewers"}
              </Badge>
              <Badge variant="brand">
                {totalQuestions} {totalQuestions === 1 ? "question" : "questions"}
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {totalQuestions > 0 ? (
              <>
                <Button asChild>
                  <Link href={`/quiz?subject=${subject.id}`} prefetch={false}>
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    Practice quiz
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={`/flashcards?subject=${subject.id}`} prefetch={false}>
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    Flashcards
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Topic Header & Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Topics
        </h2>
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={topicQuery}
            onChange={(e) => setTopicQuery(e.target.value)}
            placeholder="Filter topics or notes..."
            aria-label="Filter topics or reviewer notes"
            className="rounded-full pl-10"
          />
        </div>
      </div>

      {filteredTopics.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={topicQuery ? "No matching topics" : "Add your first topic"}
          description={
            topicQuery
              ? `No topics matched "${topicQuery}".`
              : "Create topics under this subject to organize your Markdown reviewer notes and question bank."
          }
          action={
            !topicQuery ? (
              <Button onClick={openCreateTopic}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Topic
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredTopics.map((topic) => {
            const notes = reviewersByTopic.get(topic.id) ?? [];
            const qCount = questionCountByTopic.get(topic.id) ?? 0;
            const highlighted = highlightedTopicId === topic.id;

            return (
              <Card
                key={topic.id}
                className={
                  highlighted ? "border-brand ring-1 ring-brand/25" : undefined
                }
              >
                <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-lg font-semibold">
                        {topic.name}
                      </CardTitle>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Edit ${topic.name}`}
                        onClick={() => openEditTopic(topic)}
                      >
                        <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Delete ${topic.name}`}
                        onClick={() => setDeleteTarget(topic)}
                      >
                        <Trash2
                          className="h-3.5 w-3.5 text-destructive-text"
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                    {topic.description ? (
                      <p className="text-sm text-muted-foreground">
                        {topic.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-3"
                      onClick={() => setReviewerDialogTopicId(topic.id)}
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      New note
                    </Button>

                    <Button asChild variant="outline" size="sm" className="h-8 px-3">
                      <Link
                        href={`/subjects/${subject.id}/topics/${topic.id}`}
                        prefetch={false}
                      >
                        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Questions ({qCount})
                      </Link>
                    </Button>

                    {qCount > 0 ? (
                      <>
                        <Button asChild variant="soft" size="sm" className="h-8 px-3">
                          <Link
                            href={`/quiz?subject=${subject.id}&topic=${topic.id}`}
                            prefetch={false}
                          >
                            Quiz
                          </Link>
                        </Button>
                        <Button asChild variant="outline" size="sm" className="h-8 px-3">
                          <Link
                            href={`/flashcards?subject=${subject.id}&topic=${topic.id}`}
                            prefetch={false}
                          >
                            Flashcards
                          </Link>
                        </Button>
                      </>
                    ) : null}
                  </div>
                </CardHeader>

                <CardContent>
                  {notes.length === 0 ? (
                    <p className="rounded-[14px] border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                      No reviewer notes for this topic yet. Select &ldquo;New note&rdquo; to write one.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {notes.map((reviewer) => (
                        <li key={reviewer.id}>
                          <Link
                            href={`/reviewers/${reviewer.id}`}
                            prefetch={false}
                            className="group flex items-center justify-between gap-3 rounded-[16px] border border-border bg-surface-subtle/60 px-4 py-3.5 transition-colors hover:border-border-strong hover:bg-surface-subtle"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-card border border-border text-brand-text">
                                <FileText className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-foreground group-hover:text-brand-text transition-colors">
                                  {reviewer.title}
                                </p>
                                <p className="text-xs text-subtle-foreground">
                                  Updated {formatRelativeDate(reviewer.updated_at)}
                                </p>
                              </div>
                            </div>
                            <ArrowRight
                              className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                              aria-hidden="true"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Topic Form Dialog */}
      <Dialog open={topicDialogOpen} onOpenChange={setTopicDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTopic ? "Edit topic" : "New topic"}</DialogTitle>
            <DialogDescription>
              Topics organize reviewer notes and quiz questions inside {subject.name}.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={topicForm.handleSubmit(onSaveTopic)}
            className="space-y-4"
            noValidate
          >
            <input type="hidden" {...topicForm.register("subject_id")} />

            <div className="space-y-2">
              <Label htmlFor="topic-name">Topic name</Label>
              <Input
                id="topic-name"
                placeholder="e.g., Cellular Respiration & Bioenergetics"
                {...topicForm.register("name")}
              />
              {topicForm.formState.errors.name ? (
                <p className="text-xs text-destructive-text">
                  {topicForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="topic-desc">Description (optional)</Label>
              <Textarea
                id="topic-desc"
                rows={3}
                placeholder="Key subtopics or focus areas..."
                {...topicForm.register("description")}
              />
              {topicForm.formState.errors.description ? (
                <p className="text-xs text-destructive-text">
                  {topicForm.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setTopicDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={topicForm.formState.isSubmitting}>
                {topicForm.formState.isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                {editingTopic ? "Save changes" : "Create topic"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Topic Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete topic &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes this topic along with{" "}
              <strong className="font-medium text-foreground">
                {deleteNoteCount} {deleteNoteCount === 1 ? "reviewer note" : "reviewer notes"}{" "}
                and {deleteQuestionCount}{" "}
                {deleteQuestionCount === 1 ? "question" : "questions"}
              </strong>
              . This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={confirmDeleteTopic}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete topic"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Quick Create Reviewer Dialog for a Topic */}
      {reviewerDialogTopicId ? (
        <ReviewerEditorDialog
          key={`new-rev-${reviewerDialogTopicId}`}
          open={Boolean(reviewerDialogTopicId)}
          onOpenChange={(open) => !open && setReviewerDialogTopicId(null)}
          userId={userId}
          subjects={catalog?.subjects ?? []}
          topics={catalog?.topics ?? []}
          defaultTopicId={reviewerDialogTopicId}
          onSaved={() => void refreshCatalog()}
        />
      ) : null}
    </div>
  );
}

export default function SubjectDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-32 rounded-[22px]" />
          <Skeleton className="h-48 rounded-[22px]" />
        </div>
      }
    >
      <SubjectDetailContent />
    </React.Suspense>
  );
}
