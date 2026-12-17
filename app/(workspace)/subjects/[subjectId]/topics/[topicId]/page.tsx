"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouteParams } from "@/hooks/use-route-params";
import {
  Copy,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import {
  DeleteIcon,
  EditIcon,
  FlashcardsIcon,
  OfflineIcon,
  PracticeQuizIcon,
  QuestionsIcon,
  SearchIcon,
  UploadIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { loadQuestionsForTopics } from "@/lib/cache/repository";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import {
  bulkDeleteQuestionsAction,
  deleteQuestionAction,
  duplicateQuestionAction,
} from "@/lib/offline/study-actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { recordRecentSubject } from "@/lib/storage/local-store";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import {
  SELECTABLE_QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type QuestionRecord,
} from "@/types/database";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import {
  QuestionBankSkeleton,
  SubjectDetailSkeleton,
} from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import {
  IncrementalListFooter,
  useIncrementalList,
} from "@/components/ui/incremental-list";
import {
  PAGE_STACK_CLASS,
} from "@/components/layout/page-header";
import { cn } from "@/lib/utils";
import { stripExplanationSource } from "@/lib/study/explanation";

const QuestionFormDialog = dynamic(
  () =>
    import("@/components/questions/question-form-dialog").then(
      (m) => m.QuestionFormDialog
    ),
  { ssr: false }
);

const BulkImportDialog = dynamic(
  () =>
    import("@/components/questions/bulk-import-dialog").then(
      (m) => m.BulkImportDialog
    ),
  { ssr: false }
);


/** Ids come from the address, also for pages opened offline (see the hook). */
const ROUTE_PATTERN = /^\/subjects\/([^/]+)\/topics\/([^/]+)$/;
const ROUTE_PARAMS = ["subjectId", "topicId"] as const;
export default function TopicQuestionBankPage() {
  const params = useRouteParams<{ subjectId: string; topicId: string }>(ROUTE_PATTERN, ROUTE_PARAMS);
  const {
    userId,
    catalog,
    loading: catalogLoading,
    refreshCatalog,
    subjectById,
    topicById,
  } = useCatalog();

  const subject = subjectById.get(params.subjectId);
  const topic = topicById.get(params.topicId);
  const subjectIdForRecency = subject?.id ?? null;

  React.useEffect(() => {
    if (!userId || !subjectIdForRecency) return;
    recordRecentSubject(userId, subjectIdForRecency);
  }, [userId, subjectIdForRecency]);

  const [questions, setQuestions] = React.useState<QuestionRecord[]>([]);
  const [loadingQuestions, setLoadingQuestions] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string>("all");

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set()
  );
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingQuestion, setEditingQuestion] =
    React.useState<QuestionRecord | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<QuestionRecord | null>(
    null
  );
  const [duplicatingId, setDuplicatingId] = React.useState<string | null>(null);

  const openAdd = React.useCallback(() => {
    setEditingQuestion(null);
    setFormOpen(true);
  }, []);

  const reloadQuestions = React.useCallback(
    async (forceRefresh = true) => {
      setLoadingQuestions(true);
      setLoadError(null);
      try {
        const { questions: list } = await loadQuestionsForTopics(
          userId,
          [params.topicId],
          catalog,
          forceRefresh
        );
        setQuestions(list);
      } catch (err) {
        const msg = getFriendlyErrorMessage(
          err,
          "Unable to load questions for this topic."
        );
        setLoadError(msg);
        if (questions.length > 0) {
          notifyError("Unable to load questions", msg);
        }
      } finally {
        setLoadingQuestions(false);
      }
    },
    [userId, params.topicId, catalog, questions.length]
  );

  React.useEffect(() => {
    let cancelled = false;
    void loadQuestionsForTopics(userId, [params.topicId], catalog, false)
      .then(({ questions: list }) => {
        if (!cancelled) {
          setQuestions(list);
          setLoadError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            getFriendlyErrorMessage(
              err,
              "Unable to load questions for this topic."
            )
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingQuestions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, params.topicId, catalog]);

  const filteredQuestions = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        (item.explanation ?? "").toLowerCase().includes(q) ||
        formatCorrectAnswer(item).toLowerCase().includes(q)
      );
    });
  }, [questions, search, typeFilter]);

  const questionsList = useIncrementalList(filteredQuestions, {
    pageSize: 20,
    resetKey: `${search}|${typeFilter}`,
  });

  const validSelectedIds = React.useMemo(() => {
    const existingIds = new Set(questions.map((q) => q.id));
    return Array.from(selectedIds).filter((id) => existingIds.has(id));
  }, [selectedIds, questions]);

  const allVisibleSelected =
    filteredQuestions.length > 0 &&
    filteredQuestions.every((q) => selectedIds.has(q.id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const q of filteredQuestions) next.delete(q.id);
      } else {
        for (const q of filteredQuestions) next.add(q.id);
      }
      return next;
    });
  };

  const handleDuplicate = async (question: QuestionRecord) => {
    if (duplicatingId) return;
    setDuplicatingId(question.id);
    try {
      const res = await duplicateQuestionAction(question.id);
      if (!res.ok) {
        notifyError("Unable to duplicate question", res.error);
        return;
      }
      await invalidateCatalogCache(userId);
      await invalidateCachedTopicQuestions(userId, params.topicId);
      await Promise.all([refreshCatalog(), reloadQuestions(true)]);
      notifySuccess("Question duplicated");
    } catch (err) {
      notifyError("Unable to duplicate question", err);
    } finally {
      setDuplicatingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await deleteQuestionAction(deleteTarget.id);
    if (!res.ok) {
      return res;
    }
    await invalidateCatalogCache(userId);
    await invalidateCachedTopicQuestions(userId, params.topicId);
    await Promise.all([refreshCatalog(), reloadQuestions(true)]);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(deleteTarget.id);
      return next;
    });
    notifySuccess("Question deleted");
    setDeleteTarget(null);
  };

  const confirmBulkDelete = async () => {
    if (validSelectedIds.length === 0) return;
    const count = validSelectedIds.length;
    const res = await bulkDeleteQuestionsAction(validSelectedIds);
    if (!res.ok) {
      return res;
    }
    await invalidateCatalogCache(userId);
    await invalidateCachedTopicQuestions(userId, params.topicId);
    await Promise.all([refreshCatalog(), reloadQuestions(true)]);
    setSelectedIds(new Set());
    notifySuccess(
      `Deleted ${res.data.deletedCount || count} ${
        (res.data.deletedCount || count) === 1 ? "question" : "questions"
      }`
    );
  };

  if (catalogLoading && !catalog) {
    return <SubjectDetailSkeleton />;
  }

  if (!subject || !topic) {
    return (
      <EmptyState
        icon={QuestionsIcon}
        title="Topic not found"
        description="This topic does not exist in your workspace."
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

  const hasActiveFilters = Boolean(search.trim()) || typeFilter !== "all";

  return (
    <div className={PAGE_STACK_CLASS}>
      {/* Topic Header Card */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/subjects/${subject.id}`}
                prefetch={false}
                className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Badge
                  variant="brand"
                  className="hover:opacity-85 transition-opacity"
                >
                  {subject.name}
                </Badge>
              </Link>
              <Badge variant="default" className="tabular-nums">
                {questions.length}{" "}
                {questions.length === 1 ? "question" : "questions"}
              </Badge>
            </div>
            <h1 className="text-2xl sm:text-[28px] font-semibold leading-tight tracking-tight text-foreground break-words">
              {topic.name} — Question Bank
            </h1>
          </div>

          {questions.length > 0 ? (
            <div className="space-y-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:space-y-0 shrink-0">
              <div data-requires-online className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <Button
                  onClick={openAdd}
                  size="sm"
                  className="col-span-2 sm:col-span-1 h-10 w-full sm:h-9 sm:w-auto px-3.5 justify-center"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Add question</span>
                </Button>

                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-10 w-full sm:h-9 sm:w-auto px-3.5 justify-center"
                >
                  <Link
                    href={`/import?subject=${subject.id}&topic=${topic.id}`}
                    prefetch={false}
                  >
                    <UploadIcon className="h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
                    <span className="truncate">Smart import</span>
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setBulkOpen(true)}
                  className="h-10 w-full sm:h-9 sm:w-auto px-3.5 justify-center"
                >
                  <UploadIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Bulk import</span>
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <Button
                  asChild
                  variant="soft"
                  size="sm"
                  className="h-10 w-full sm:h-9 sm:w-auto px-3.5 justify-center"
                >
                  <Link
                    href={`/quiz?subject=${subject.id}&topic=${topic.id}`}
                    prefetch={false}
                  >
                    <PracticeQuizIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Practice quiz</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-10 w-full sm:h-9 sm:w-auto px-3.5 justify-center"
                >
                  <Link
                    href={`/flashcards?subject=${subject.id}&topic=${topic.id}`}
                    prefetch={false}
                  >
                    <FlashcardsIcon className="h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
                    <span className="truncate">Flashcards</span>
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Search, Type Filter & Bulk Selection Card */}
      <Card>
        <CardContent className="flex flex-col gap-2.5 p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between lg:gap-2">
          <div className="relative min-w-0 flex-1 lg:max-w-sm">
            <SearchIcon
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions or answers..."
              aria-label="Search questions"
              className="h-10 sm:h-9 rounded-full pl-9 pr-8 text-sm"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear question search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap shrink-0">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger
                  className="h-10 sm:h-9 min-w-0 flex-1 sm:w-48 rounded-full px-3.5 text-xs sm:text-[13px]"
                  aria-label="Filter by question type"
                >
                  <SelectValue placeholder="All question types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All question types</SelectItem>
                  {SELECTABLE_QUESTION_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {QUESTION_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasActiveFilters ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("all");
                  }}
                  className="h-9 shrink-0 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  Reset
                </Button>
              ) : null}
            </div>

            {filteredQuestions.length > 0 ? (
              <div data-requires-online className="flex items-center gap-1.5 shrink-0">
                <label className="inline-flex h-10 sm:h-9 items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer select-none">
                  <Checkbox
                    checked={allVisibleSelected}
                    onCheckedChange={toggleSelectAllVisible}
                    aria-label="Select all visible questions"
                  />
                  <span>
                    {allVisibleSelected
                      ? "Unselect"
                      : questionsList.hasMore
                        ? `Select all (${filteredQuestions.length})`
                        : "Select all"}
                  </span>
                </label>

                {validSelectedIds.length > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setBulkDeleteOpen(true)}
                    className="h-10 sm:h-9 rounded-full px-3 text-xs font-medium text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                  >
                    <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete ({validSelectedIds.length})
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Question Cards */}
      {loadingQuestions ? (
        <QuestionBankSkeleton count={4} />
      ) : loadError && questions.length === 0 ? (
        <EmptyState
          icon={OfflineIcon}
          title="Unable to load question bank"
          description={loadError}
          action={
            <Button onClick={() => void reloadQuestions(true)}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
          }
        />
      ) : filteredQuestions.length === 0 ? (
        <EmptyState
          icon={QuestionsIcon}
          title={
            questions.length > 0
              ? "No matching questions"
              : "No questions in this topic yet"
          }
          description={
            questions.length > 0
              ? "Adjust your search or question type filter."
              : "Add individual questions across 5 formats or bulk import via JSON/CSV."
          }
          action={
            questions.length > 0 ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setTypeFilter("all");
                }}
              >
                Reset filters
              </Button>
            ) : (
              <div data-requires-online className="flex flex-wrap justify-center gap-2">
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add question
                </Button>
                <Button variant="outline" onClick={() => setBulkOpen(true)}>
                  <UploadIcon className="h-4 w-4" aria-hidden="true" />
                  Bulk import
                </Button>
              </div>
            )
          }
        />
      ) : (
        <div className={PAGE_STACK_CLASS}>
          {questionsList.visibleItems.map((question, idx) => {
            const isSelected = selectedIds.has(question.id);
            const isDuplicating = duplicatingId === question.id;

            return (
              <Card
                key={question.id}
                className={cn(
                  "transition-colors duration-150",
                  isSelected && "border-brand/60 bg-brand-soft/15"
                )}
              >
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Checkbox data-requires-online
                        checked={isSelected}
                        onCheckedChange={() => toggleSelectOne(question.id)}
                        aria-label={`Select question ${idx + 1}`}
                      />
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface-subtle text-xs font-semibold tabular-nums">
                        {idx + 1}
                      </span>
                      <Badge variant="brand">
                        {QUESTION_TYPE_LABELS[question.type]}
                      </Badge>
                    </div>

                    <div data-requires-online className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 min-w-[96px]"
                        loading={isDuplicating}
                        loadingText="Copying..."
                        disabled={Boolean(duplicatingId)}
                        onClick={() => void handleDuplicate(question)}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Duplicate
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        onClick={() => {
                          setEditingQuestion(question);
                          setFormOpen(true);
                        }}
                      >
                        <EditIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <IconTooltip label="Delete question">
                        <Button
                          variant="ghost"
                          size="iconSm"
                          className="text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                          aria-label="Delete question"
                          onClick={() => setDeleteTarget(question)}
                        >
                          <DeleteIcon
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        </Button>
                      </IconTooltip>
                    </div>
                  </div>

                  <p className="text-[15px] font-medium leading-relaxed text-foreground break-words">
                    {question.question}
                  </p>

                  <div className="rounded-[12px] border border-border bg-surface-subtle/70 px-3.5 py-2.5 text-xs break-words">
                    <span className="font-medium text-muted-foreground">
                      Answer:{" "}
                    </span>
                    <span className="font-medium text-foreground">
                      {formatCorrectAnswer(question)}
                    </span>
                  </div>

                  {stripExplanationSource(question.explanation) ? (
                    <p className="text-xs text-muted-foreground leading-relaxed break-words">
                      {stripExplanationSource(question.explanation)}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
          <IncrementalListFooter
            visibleCount={questionsList.visibleItems.length}
            totalCount={questionsList.totalCount}
            remainingCount={questionsList.remainingCount}
            pageSize={questionsList.pageSize}
            itemLabel="questions"
            onShowMore={questionsList.showMore}
            onShowAll={questionsList.showAll}
          />
        </div>
      )}

      {formOpen ? (
        <QuestionFormDialog
          key={editingQuestion?.id ?? "new-question"}
          open={formOpen}
          onOpenChange={setFormOpen}
          userId={userId}
          subjects={catalog?.subjects ?? []}
          topics={catalog?.topics ?? []}
          defaultTopicId={params.topicId}
          editingQuestion={editingQuestion}
          onSaved={() => {
            void refreshCatalog();
            void reloadQuestions(true);
          }}
        />
      ) : null}

      {bulkOpen ? (
        <BulkImportDialog
          open={bulkOpen}
          onOpenChange={setBulkOpen}
          userId={userId}
          topicId={params.topicId}
          topicName={topic.name}
          onImported={() => {
            void refreshCatalog();
            void reloadQuestions(true);
          }}
        />
      ) : null}

      {/* Single Question Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        tone="destructive"
        icon={DeleteIcon}
        title="Delete this question?"
        description="This question will be permanently deleted from your topic question bank and can no longer appear in quizzes or flashcards. This action cannot be undone."
        confirmLabel="Delete question"
        loadingLabel="Deleting..."
        onConfirm={confirmDelete}
      />

      {/* Bulk Question Delete Confirmation */}
      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        tone="destructive"
        icon={DeleteIcon}
        title={`Delete ${validSelectedIds.length} selected ${
          validSelectedIds.length === 1 ? "question" : "questions"
        }?`}
        description={
          <>
            This permanently removes{" "}
            <strong className="font-medium text-foreground">
              {validSelectedIds.length}{" "}
              {validSelectedIds.length === 1 ? "question" : "questions"}
            </strong>{" "}
            from {topic.name}. This action cannot be undone.
          </>
        }
        confirmLabel={`Delete ${validSelectedIds.length} ${
          validSelectedIds.length === 1 ? "question" : "questions"
        }`}
        loadingLabel="Deleting..."
        onConfirm={confirmBulkDelete}
      />
    </div>
  );
}
