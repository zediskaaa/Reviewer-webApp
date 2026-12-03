"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ClipboardCheck,
  Copy,
  HelpCircle,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import {
  useCatalog,
  useContextualHeaderAction,
} from "@/components/providers/workspace-provider";
import { loadQuestionsForTopics } from "@/lib/cache/repository";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import {
  deleteQuestionAction,
  duplicateQuestionAction,
} from "@/features/study/actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type QuestionRecord,
} from "@/types/database";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import { toast } from "sonner";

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

export default function TopicQuestionBankPage() {
  const params = useParams<{ subjectId: string; topicId: string }>();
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

  const [questions, setQuestions] = React.useState<QuestionRecord[]>([]);
  const [loadingQuestions, setLoadingQuestions] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string>("all");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingQuestion, setEditingQuestion] =
    React.useState<QuestionRecord | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<QuestionRecord | null>(
    null
  );
  const [deleting, setDeleting] = React.useState(false);
  const [duplicatingId, setDuplicatingId] = React.useState<string | null>(null);

  const openAdd = React.useCallback(() => {
    setEditingQuestion(null);
    setFormOpen(true);
  }, []);

  useContextualHeaderAction(topic ? "Add Question" : null, openAdd);

  const reloadQuestions = React.useCallback(
    async (forceRefresh = true) => {
      setLoadingQuestions(true);
      try {
        const { questions: list } = await loadQuestionsForTopics(
          userId,
          [params.topicId],
          catalog,
          forceRefresh
        );
        setQuestions(list);
      } catch {
        toast.error("Unable to load questions for this topic.");
      } finally {
        setLoadingQuestions(false);
      }
    },
    [userId, params.topicId, catalog]
  );

  React.useEffect(() => {
    let cancelled = false;
    void loadQuestionsForTopics(userId, [params.topicId], catalog, false)
      .then(({ questions: list }) => {
        if (!cancelled) setQuestions(list);
      })
      .catch(() => {
        if (!cancelled) toast.error("Unable to load questions.");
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

  const handleDuplicate = async (question: QuestionRecord) => {
    setDuplicatingId(question.id);
    try {
      const res = await duplicateQuestionAction(question.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await invalidateCatalogCache(userId);
      await invalidateCachedTopicQuestions(userId, params.topicId);
      await Promise.all([refreshCatalog(), reloadQuestions(true)]);
      toast.success("Question duplicated");
    } finally {
      setDuplicatingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteQuestionAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await invalidateCatalogCache(userId);
      await invalidateCachedTopicQuestions(userId, params.topicId);
      await Promise.all([refreshCatalog(), reloadQuestions(true)]);
      toast.success("Question deleted");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  if (catalogLoading && !catalog) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-32 rounded-[22px]" />
        <Skeleton className="h-64 rounded-[22px]" />
      </div>
    );
  }

  if (!subject || !topic) {
    return (
      <EmptyState
        icon={HelpCircle}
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

  return (
    <div className="space-y-6">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
      >
        <Link
          href={`/subjects/${subject.id}`}
          prefetch={false}
          className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {subject.name}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-foreground">{topic.name}</span>
      </nav>

      {/* Topic Header Card */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand">{subject.name}</Badge>
              <Badge variant="default" className="tabular-nums">
                {questions.length}{" "}
                {questions.length === 1 ? "question" : "questions"}
              </Badge>
            </div>
            <h1 className="text-[24px] sm:text-[30px] font-semibold tracking-tight text-foreground">
              {topic.name} — Question Bank
            </h1>
            <p className="text-sm text-muted-foreground">
              Add, edit, duplicate, or bulk import questions for both Practice Quiz and Flashcards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => setBulkOpen(true)}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Bulk import
            </Button>

            {questions.length > 0 ? (
              <>
                <Button asChild size="sm">
                  <Link
                    href={`/quiz?subject=${subject.id}&topic=${topic.id}`}
                    prefetch={false}
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    Practice quiz
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/flashcards?subject=${subject.id}&topic=${topic.id}`}
                    prefetch={false}
                  >
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    Flashcards
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Search & Type Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search questions or answers..."
            aria-label="Search questions"
            className="rounded-full pl-10"
          />
        </div>

        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger
            className="w-full sm:w-52 rounded-full"
            aria-label="Filter by question type"
          >
            <SelectValue placeholder="All question types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All question types</SelectItem>
            {QUESTION_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {QUESTION_TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Question Cards */}
      {loadingQuestions ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading question bank...
          </CardContent>
        </Card>
      ) : filteredQuestions.length === 0 ? (
        <EmptyState
          icon={HelpCircle}
          title={
            questions.length > 0
              ? "No matching questions"
              : "No questions in this topic yet"
          }
          description={
            questions.length > 0
              ? "Adjust your search or question type filter."
              : "Add individual questions across 6 formats or bulk import via JSON/CSV."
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
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Question
                </Button>
                <Button variant="outline" onClick={() => setBulkOpen(true)}>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Bulk Import
                </Button>
              </div>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredQuestions.map((question, idx) => (
            <Card key={question.id}>
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface-subtle text-xs font-semibold tabular-nums">
                      {idx + 1}
                    </span>
                    <Badge variant="brand">
                      {QUESTION_TYPE_LABELS[question.type]}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      disabled={duplicatingId === question.id}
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
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="iconSm"
                      aria-label="Delete question"
                      onClick={() => setDeleteTarget(question)}
                    >
                      <Trash2
                        className="h-4 w-4 text-destructive-text"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </div>

                <p className="text-[15px] font-medium leading-relaxed text-foreground">
                  {question.question}
                </p>

                <div className="rounded-[12px] border border-border bg-surface-subtle/70 px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-muted-foreground">
                    Answer:{" "}
                  </span>
                  <span className="font-medium text-foreground">
                    {formatCorrectAnswer(question)}
                  </span>
                </div>

                {question.explanation ? (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {question.explanation}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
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

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this question?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the question from your topic question bank.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={confirmDelete}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete question"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
