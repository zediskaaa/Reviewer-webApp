"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouteParams } from "@/hooks/use-route-params";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  FilePlus2,
  MoreHorizontal,
  Plus,
  X,
} from "lucide-react";
import {
  DeleteIcon,
  DiscardIcon,
  EditIcon,
  FlashcardsIcon,
  FOLION_ICON_TONES,
  PracticeQuizIcon,
  QuestionsIcon,
  ReviewersIcon,
  SearchIcon,
  SubjectsIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import {
  createTopicAction,
  deleteTopicAction,
  updateTopicAction,
} from "@/lib/offline/study-actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { topicInputSchema } from "@/lib/validation/schemas";
import { hasDuplicateByKey } from "@/lib/validation/duplicates";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import type { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SubjectDetailSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatRelativeDate, cn } from "@/lib/utils";
import { recordRecentSubject } from "@/lib/storage/local-store";
import { useResolvedStudyImage } from "@/hooks/use-resolved-study-image";
import { SUBJECT_COVER_GRADIENT } from "@/components/subjects/subject-cover-field";
import {
  getSubjectCardSurfaceStyle,
  normalizeSubjectHexColor,
} from "@/lib/subjects/colors";
import { PAGE_STACK_CLASS } from "@/components/layout/page-header";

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


/** Ids come from the address, also for pages opened offline (see the hook). */
const ROUTE_PATTERN = /^\/subjects\/([^/]+)$/;
const ROUTE_PARAMS = ["subjectId"] as const;
function SubjectDetailContent() {
  const params = useRouteParams<{ subjectId: string }>(ROUTE_PATTERN, ROUTE_PARAMS);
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
  const [discardDialogOpen, setDiscardDialogOpen] = React.useState(false);
  const [editingTopic, setEditingTopic] = React.useState<TopicSummary | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = React.useState<TopicSummary | null>(
    null
  );
  const [reviewerDialogTopicId, setReviewerDialogTopicId] = React.useState<
    string | null
  >(null);

  const topicForm = useForm<TopicFormInput>({
    resolver: zodResolver(topicInputSchema),
    defaultValues: { subject_id: params.subjectId, name: "", description: "" },
  });

  useBeforeUnloadWarning(topicDialogOpen && topicForm.formState.isDirty);

  const subject = subjectById.get(params.subjectId);
  const subjectIdForRecency = subject?.id ?? null;

  React.useEffect(() => {
    if (!userId || !subjectIdForRecency) return;
    recordRecentSubject(userId, subjectIdForRecency);
  }, [userId, subjectIdForRecency]);
  const resolvedCover = useResolvedStudyImage(userId, subject?.cover_image_id);
  const [loadedCoverUrl, setLoadedCoverUrl] = React.useState<string | null>(
    null
  );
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

  const openEditTopic = (topic: TopicSummary) => {
    setEditingTopic(topic);
    topicForm.reset({
      subject_id: topic.subject_id,
      name: topic.name,
      description: topic.description ?? "",
    });
    setTopicDialogOpen(true);
  };

  const requestCloseTopicDialog = (): "close" | "stay" => {
    if (topicForm.formState.isSubmitting) return "stay";
    if (topicForm.formState.isDirty) {
      setDiscardDialogOpen(true);
      return "stay";
    }
    setTopicDialogOpen(false);
    return "close";
  };

  useBackNavigationLayer(topicDialogOpen, () => {
    if (discardDialogOpen) {
      setDiscardDialogOpen(false);
      return "stay";
    }
    return requestCloseTopicDialog();
  });

  const onSaveTopic = async (values: TopicFormInput) => {
    if (
      hasDuplicateByKey(
        values.name,
        topics,
        (t) => t.name,
        editingTopic?.id
      )
    ) {
      const msg = `A topic named "${values.name.trim()}" already exists in this subject.`;
      topicForm.setError("name", { type: "manual", message: msg });
      return;
    }
    try {
      const payload = { ...values, subject_id: params.subjectId };
      const res = editingTopic
        ? await updateTopicAction(editingTopic.id, payload)
        : await createTopicAction(payload);

      if (!res.ok) {
        if (res.error.toLowerCase().includes("already exists")) {
          topicForm.setError("name", { type: "manual", message: res.error });
        } else {
          notifyError(
            editingTopic ? "Unable to update topic" : "Unable to create topic",
            res.error
          );
        }
        return;
      }

      await invalidateCatalogCache(userId);
      await refreshCatalog();
      notifySuccess(editingTopic ? "Topic updated" : "Topic created", {
        description: editingTopic
          ? "Your changes have been saved."
          : "You can now add reviewer notes and questions to this topic.",
      });
      topicForm.reset(payload);
      setTopicDialogOpen(false);
    } catch (err) {
      notifyError("Unable to save topic", err);
    }
  };

  const confirmDeleteTopic = async () => {
    if (!deleteTarget) return;
    const res = await deleteTopicAction(deleteTarget.id);
    if (!res.ok) {
      return res;
    }
    await invalidateCatalogCache(userId);
    await invalidateCachedTopicQuestions(userId, deleteTarget.id);
    await refreshCatalog();
    notifySuccess("Topic deleted", {
      description: `"${deleteTarget.name}" and its linked materials were removed.`,
    });
    setDeleteTarget(null);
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

  const topicsList = useIncrementalList(filteredTopics, {
    pageSize: 15,
    resetKey: topicQuery,
  });

  const [expandedNoteTopics, setExpandedNoteTopics] = React.useState<Set<string>>(
    () => new Set()
  );

  const toggleExpandedNotes = React.useCallback((topicId: string) => {
    setExpandedNoteTopics((prev) => {
      const next = new Set(prev);
      if (next.has(topicId)) next.delete(topicId);
      else next.add(topicId);
      return next;
    });
  }, []);

  if (loading && !catalog) {
    return <SubjectDetailSkeleton />;
  }

  if (!subject) {
    return (
      <EmptyState
        icon={SubjectsIcon}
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
  const coverUrl = resolvedCover?.url ?? null;
  const hasCover = Boolean(subject.cover_image_id && coverUrl);
  const isCoverReady = Boolean(coverUrl && loadedCoverUrl === coverUrl);
  const subjectColor = normalizeSubjectHexColor(subject.color);
  const heroColorStyle = getSubjectCardSurfaceStyle(subjectColor, hasCover);
  const deleteNoteCount = deleteTarget
    ? (reviewersByTopic.get(deleteTarget.id)?.length ?? 0)
    : 0;
  const deleteQuestionCount = deleteTarget
    ? (questionCountByTopic.get(deleteTarget.id) ?? 0)
    : 0;

  return (
    <div className={PAGE_STACK_CLASS}>
      {/* Subject Hero Card */}
      <Card
        style={heroColorStyle}
        className={cn(
          "relative isolate overflow-hidden",
          hasCover && "border-black/10 dark:border-white/12 bg-[#121218]"
        )}
      >
        {hasCover && coverUrl ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverUrl}
              alt=""
              decoding="async"
              onLoad={() => setLoadedCoverUrl(coverUrl)}
              style={{
                objectPosition: `${subject.cover_position_x}% ${subject.cover_position_y}%`,
              }}
              className={cn(
                "h-full w-full object-cover transition-opacity duration-300 ease-out",
                isCoverReady ? "opacity-100" : "opacity-0"
              )}
            />
            <div
              style={{ background: SUBJECT_COVER_GRADIENT }}
              className="absolute inset-0"
            />
          </div>
        ) : null}
        <CardContent className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl min-w-0">
            <h1
              className={cn(
                "text-2xl sm:text-[30px] font-semibold leading-tight tracking-tight break-words",
                hasCover
                  ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
                  : "text-foreground"
              )}
            >
              {subject.name}
            </h1>
            {subject.description ? (
              <p
                className={cn(
                  "text-sm sm:text-base leading-relaxed",
                  hasCover ? "text-white/80" : "text-muted-foreground"
                )}
              >
                {subject.description}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 pt-1 tabular-nums">
              <Badge
                variant="default"
                className={cn(
                  hasCover &&
                    "border border-white/15 bg-black/45 text-white/95 backdrop-blur-md"
                )}
              >
                {topics.length} {topics.length === 1 ? "topic" : "topics"}
              </Badge>
              <Badge
                variant="default"
                className={cn(
                  hasCover &&
                    "border border-white/15 bg-black/45 text-white/95 backdrop-blur-md"
                )}
              >
                {totalReviewers}{" "}
                {totalReviewers === 1 ? "reviewer" : "reviewers"}
              </Badge>
              <Badge
                variant="brand"
                className={cn(
                  hasCover &&
                    "border border-white/15 bg-brand/80 text-white backdrop-blur-md"
                )}
              >
                {totalQuestions}{" "}
                {totalQuestions === 1 ? "question" : "questions"}
              </Badge>
            </div>
          </div>

          {topics.length > 0 ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
              <Button data-requires-online
                onClick={openCreateTopic}
                size="sm"
                className={cn(
                  "h-10 w-full sm:h-9 sm:w-auto px-4",
                  hasCover &&
                    "bg-white text-neutral-950 hover:bg-white/90"
                )}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New topic
              </Button>
              {totalQuestions > 0 ? (
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className={cn(
                      "h-10 w-full sm:h-9 sm:w-auto px-3.5 justify-center",
                      hasCover &&
                        "border-white/20 bg-black/45 text-white backdrop-blur-md hover:border-white/35 hover:bg-black/65 hover:text-white"
                    )}
                  >
                    <Link href={`/quiz?subject=${subject.id}`} prefetch={false}>
                      <PracticeQuizIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Practice quiz</span>
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className={cn(
                      "h-10 w-full sm:h-9 sm:w-auto px-3.5 justify-center",
                      hasCover &&
                        "border-white/20 bg-black/45 text-white backdrop-blur-md hover:border-white/35 hover:bg-black/65 hover:text-white"
                    )}
                  >
                    <Link
                      href={`/flashcards?subject=${subject.id}`}
                      prefetch={false}
                    >
                      <FlashcardsIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Flashcards</span>
                    </Link>
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Topic Header & Filter */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="shrink-0 text-xl font-semibold tracking-tight text-foreground">
          Topics
        </h2>
        <div className="relative min-w-0 flex-1 max-w-[230px] sm:max-w-xs">
          <SearchIcon
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={topicQuery}
            onChange={(e) => setTopicQuery(e.target.value)}
            placeholder="Filter topics..."
            aria-label="Filter topics or reviewer notes"
            className="h-10 sm:h-9 rounded-full pl-9 pr-8 text-sm"
          />
          {topicQuery ? (
            <button
              type="button"
              onClick={() => setTopicQuery("")}
              aria-label="Clear topic filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {filteredTopics.length === 0 ? (
        <EmptyState
          icon={SubjectsIcon}
          title={topicQuery ? "No matching topics" : "Add your first topic"}
          description={
            topicQuery
              ? `No topics matched "${topicQuery}".`
              : "Add a topic to organize notes and questions."
          }
          action={
            topicQuery ? (
              <Button variant="outline" onClick={() => setTopicQuery("")}>
                Clear filter
              </Button>
            ) : (
              <Button data-requires-online onClick={openCreateTopic}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New topic
              </Button>
            )
          }
        />
      ) : (
        <div className={PAGE_STACK_CLASS}>
          {topicsList.visibleItems.map((topic) => {
            const notes = reviewersByTopic.get(topic.id) ?? [];
            const notesExpanded = expandedNoteTopics.has(topic.id);
            const visibleNotes =
              notesExpanded || notes.length <= 5 ? notes : notes.slice(0, 5);
            const hiddenNoteCount = notes.length - visibleNotes.length;
            const qCount = questionCountByTopic.get(topic.id) ?? 0;
            const highlighted = highlightedTopicId === topic.id;

            return (
              <Card
                key={topic.id}
                className={
                  highlighted ? "border-brand ring-1 ring-brand/25" : undefined
                }
              >
                <CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-3 lg:flex lg:flex-row lg:items-start lg:justify-between lg:gap-4">
                  <div className="order-1 min-w-0 flex-1 space-y-1">
                    <CardTitle className="line-clamp-2 text-base sm:text-lg font-semibold leading-snug break-words">
                      {topic.name}
                    </CardTitle>
                    {topic.description ? (
                      <p className="line-clamp-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        {topic.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="col-span-2 order-3 flex flex-wrap items-center gap-2 lg:order-2 lg:shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-3"
                      onClick={() => setReviewerDialogTopicId(topic.id)}
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      New note
                    </Button>

                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-8 px-3"
                    >
                      <Link
                        href={`/subjects/${subject.id}/topics/${topic.id}`}
                        prefetch={false}
                      >
                        <QuestionsIcon
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Questions ({qCount})
                      </Link>
                    </Button>

                    {qCount > 0 ? (
                      <>
                        <Button
                          asChild
                          variant="soft"
                          size="sm"
                          className="h-8 px-3"
                        >
                          <Link
                            href={`/quiz?subject=${subject.id}&topic=${topic.id}`}
                            prefetch={false}
                          >
                            Quiz
                          </Link>
                        </Button>
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-8 px-3"
                        >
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

                  <div className="order-2 shrink-0 lg:order-3">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button data-requires-online
                          variant="ghost"
                          size="iconSm"
                          aria-label={`More actions for ${topic.name}`}
                          className="-mr-1.5 -mt-1 h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                        >
                          <MoreHorizontal
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem
                          onSelect={() => openEditTopic(topic)}
                        >
                          <EditIcon
                            className="h-4 w-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                          Edit topic
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          destructive
                          onSelect={() => setDeleteTarget(topic)}
                        >
                          <DeleteIcon
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                          Delete topic
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardHeader>

                <CardContent>
                  {notes.length === 0 ? (
                    <p className="rounded-[14px] border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                      No reviewer notes for this topic yet. Select &ldquo;New
                      note&rdquo; to write one.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <ul className="space-y-2">
                        {visibleNotes.map((reviewer) => (
                          <li key={reviewer.id}>
                            <Link
                              href={`/reviewers/${reviewer.id}`}
                              prefetch={false}
                              className="group flex items-center justify-between gap-3 rounded-[16px] border border-border bg-surface-subtle/60 px-4 py-3.5 transition-colors hover:border-border-strong hover:bg-surface-subtle"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <ReviewersIcon
                                  className={cn(
                                    "h-5 w-5 shrink-0",
                                    FOLION_ICON_TONES.reviewers
                                  )}
                                  aria-hidden="true"
                                />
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
                      {notes.length > 5 ? (
                        <div className="flex justify-center pt-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleExpandedNotes(topic.id)}
                            className="h-8 rounded-full px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
                          >
                            {notesExpanded
                              ? "Show fewer notes"
                              : `Show ${hiddenNoteCount} more ${hiddenNoteCount === 1 ? "note" : "notes"}`}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
          <IncrementalListFooter
            visibleCount={topicsList.visibleItems.length}
            totalCount={topicsList.totalCount}
            remainingCount={topicsList.remainingCount}
            pageSize={topicsList.pageSize}
            itemLabel="topics"
            onShowMore={topicsList.showMore}
            onShowAll={topicsList.showAll}
          />
        </div>
      )}

      {/* Topic Form Dialog */}
      <Dialog
        open={topicDialogOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            requestCloseTopicDialog();
          } else {
            setTopicDialogOpen(true);
          }
        }}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (topicForm.formState.isSubmitting) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {editingTopic ? "Edit topic" : "New topic"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {editingTopic
                ? `Edit topic inside ${subject.name}.`
                : `Create a new topic inside ${subject.name}.`}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={topicForm.handleSubmit(onSaveTopic)}
            className="space-y-3.5"
            noValidate
          >
            <input type="hidden" {...topicForm.register("subject_id")} />

            <div className="space-y-2">
              <Label htmlFor="topic-name">
                Topic name{" "}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
                <span className="sr-only"> (required)</span>
              </Label>
              <Input
                id="topic-name"
                placeholder="e.g., Cellular Respiration & Bioenergetics"
                aria-invalid={Boolean(topicForm.formState.errors.name)}
                disabled={topicForm.formState.isSubmitting}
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
                aria-invalid={Boolean(topicForm.formState.errors.description)}
                disabled={topicForm.formState.isSubmitting}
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
                variant="cancel"
                disabled={topicForm.formState.isSubmitting}
                onClick={requestCloseTopicDialog}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={topicForm.formState.isSubmitting}
                loadingText={editingTopic ? "Saving..." : "Creating..."}
              >
                {editingTopic ? "Save changes" : "Create topic"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unsaved Topic Changes Confirmation */}
      <ConfirmDialog
        open={discardDialogOpen}
        onOpenChange={setDiscardDialogOpen}
        tone="destructive"
        icon={DiscardIcon}
        title="Discard unsaved changes?"
        description="Your edits to this topic have not been saved yet and will be lost if you close this dialog."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onConfirm={() => {
          topicForm.reset();
          setTopicDialogOpen(false);
        }}
      />

      {/* Delete Topic Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        tone="destructive"
        icon={DeleteIcon}
        title={`Delete topic "${deleteTarget?.name ?? ""}"?`}
        description={
          <>
            This permanently deletes this topic along with{" "}
            <strong className="font-medium text-foreground">
              {deleteNoteCount}{" "}
              {deleteNoteCount === 1 ? "reviewer note" : "reviewer notes"} and{" "}
              {deleteQuestionCount}{" "}
              {deleteQuestionCount === 1 ? "question" : "questions"}
            </strong>
            . This action cannot be undone.
          </>
        }
        confirmLabel="Delete topic"
        loadingLabel="Deleting..."
        onConfirm={confirmDeleteTopic}
      />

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
    <React.Suspense fallback={<SubjectDetailSkeleton />}>
      <SubjectDetailContent />
    </React.Suspense>
  );
}
