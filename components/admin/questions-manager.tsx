"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type QuestionRecord,
  type SubjectRow,
  type TopicRow,
} from "@/types/database";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import {
  deleteQuestionAction,
  toggleQuestionPublishAction,
} from "@/features/admin/actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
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
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "sonner";

// Dynamically load heavy admin editor dialogs to keep initial bundle minimal
const QuestionFormDialog = dynamic(
  () =>
    import("@/components/admin/question-form-dialog").then(
      (m) => m.QuestionFormDialog
    ),
  { ssr: false }
);

const BulkImportDialog = dynamic(
  () =>
    import("@/components/admin/bulk-import-dialog").then(
      (m) => m.BulkImportDialog
    ),
  { ssr: false }
);

interface QuestionsManagerProps {
  subjects: SubjectRow[];
  topics: TopicRow[];
  questions: QuestionRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  initialFilters: {
    q: string;
    subject: string;
    topic: string;
    type: string;
    status: string;
  };
}

export function QuestionsManager({
  subjects,
  topics,
  questions,
  totalCount,
  page,
  pageSize,
  initialFilters,
}: QuestionsManagerProps) {
  const router = useRouter();
  const [searchInput, setSearchInput] = React.useState(initialFilters.q);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingQuestion, setEditingQuestion] =
    React.useState<QuestionRecord | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<QuestionRecord | null>(
    null
  );
  const [deleting, setDeleting] = React.useState(false);

  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );
  const topicById = React.useMemo(
    () => new Map(topics.map((t) => [t.id, t])),
    [topics]
  );

  const visibleTopics = React.useMemo(() => {
    if (initialFilters.subject === "all") return topics;
    return topics.filter((t) => t.subject_id === initialFilters.subject);
  }, [topics, initialFilters.subject]);

  const navigateWithParams = React.useCallback(
    (patch: Partial<typeof initialFilters> & { page?: number }) => {
      const merged = {
        ...initialFilters,
        ...patch,
      };
      const params = new URLSearchParams();
      if (merged.q.trim()) params.set("q", merged.q.trim());
      if (merged.subject && merged.subject !== "all") params.set("subject", merged.subject);
      if (merged.topic && merged.topic !== "all") params.set("topic", merged.topic);
      if (merged.type && merged.type !== "all") params.set("type", merged.type);
      if (merged.status && merged.status !== "all") params.set("status", merged.status);
      const nextPage = patch.page ?? 1;
      if (nextPage > 1) params.set("page", String(nextPage));
      const qs = params.toString();
      router.push(qs ? `/admin/questions?${qs}` : "/admin/questions");
    },
    [initialFilters, router]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateWithParams({ q: searchInput, page: 1 });
  };

  const handleTogglePublish = async (question: QuestionRecord) => {
    const next = !question.is_published;
    const res = await toggleQuestionPublishAction(question.id, next);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    await invalidateCatalogCache();
    await invalidateCachedTopicQuestions(question.topic_id);
    toast.success(next ? "Question published" : "Moved to draft");
    router.refresh();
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
      await invalidateCatalogCache();
      await invalidateCachedTopicQuestions(deleteTarget.topic_id);
      toast.success("Question deleted");
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Question Bank
          </h1>
          <p className="mt-1 text-sm text-muted-foreground tabular-nums">
            {totalCount} matching {totalCount === 1 ? "question" : "questions"} across all 6 formats.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            disabled={topics.length === 0}
            onClick={() => setBulkOpen(true)}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Bulk import
          </Button>
          <Button
            disabled={topics.length === 0}
            onClick={() => {
              setEditingQuestion(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add question
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-2.5 p-4 md:grid-cols-12">
          <form onSubmit={handleSearchSubmit} className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search question text (Enter)..."
              className="rounded-full pl-10"
            />
          </form>

          <div className="md:col-span-2">
            <Select
              value={initialFilters.subject}
              onValueChange={(v) =>
                navigateWithParams({ subject: v, topic: "all", page: 1 })
              }
            >
              <SelectTrigger className="rounded-full" aria-label="Filter by subject">
                <SelectValue placeholder="All subjects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All subjects</SelectItem>
                {subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2">
            <Select
              value={initialFilters.topic}
              onValueChange={(v) => navigateWithParams({ topic: v, page: 1 })}
            >
              <SelectTrigger className="rounded-full" aria-label="Filter by topic">
                <SelectValue placeholder="All topics" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All topics</SelectItem>
                {visibleTopics.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2">
            <Select
              value={initialFilters.type}
              onValueChange={(v) => navigateWithParams({ type: v, page: 1 })}
            >
              <SelectTrigger className="rounded-full" aria-label="Filter by question type">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {QUESTION_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2">
            <Select
              value={initialFilters.status}
              onValueChange={(v) => navigateWithParams({ status: v, page: 1 })}
            >
              <SelectTrigger className="rounded-full" aria-label="Filter by status">
                <SelectValue placeholder="All status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="draft">Drafts</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Question List */}
      {questions.length === 0 ? (
        <EmptyState
          icon={HelpCircle}
          title="No questions found"
          description={
            topics.length === 0
              ? "Create a subject and topic before adding questions."
              : "Add a question manually, bulk import JSON/CSV, or reset your filters."
          }
          action={
            topics.length > 0 ? (
              <Button
                onClick={() => {
                  setEditingQuestion(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add question
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {questions.map((question) => {
            const topic = topicById.get(question.topic_id);
            const subject = topic ? subjectById.get(topic.subject_id) : undefined;

            return (
              <Card key={question.id}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={question.is_published ? "success" : "highlight"}
                      >
                        {question.is_published ? "Published" : "Draft"}
                      </Badge>
                      <Badge variant="brand">
                        {QUESTION_TYPE_LABELS[question.type]}
                      </Badge>
                      {subject ? <Badge variant="default">{subject.name}</Badge> : null}
                      {topic ? <Badge variant="outline">{topic.name}</Badge> : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        onClick={() => void handleTogglePublish(question)}
                      >
                        {question.is_published ? "Unpublish" : "Publish"}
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
                    <span className="text-foreground font-medium">
                      {formatCorrectAnswer(question)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 ? (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-muted-foreground tabular-nums">
            Page {page} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => navigateWithParams({ page: page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => navigateWithParams({ page: page + 1 })}
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {formOpen ? (
        <QuestionFormDialog
          key={editingQuestion?.id ?? "new-question"}
          open={formOpen}
          onOpenChange={setFormOpen}
          subjects={subjects}
          topics={topics}
          editingQuestion={editingQuestion}
          onSaved={() => router.refresh()}
        />
      ) : null}

      {bulkOpen ? (
        <BulkImportDialog
          open={bulkOpen}
          onOpenChange={setBulkOpen}
          subjects={subjects}
          topics={topics}
          onImported={() => router.refresh()}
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
              This permanently removes the question from the centralized question bank.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction destructive onClick={confirmDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete question"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
