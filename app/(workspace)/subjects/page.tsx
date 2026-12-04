"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  useCatalog,
  useContextualHeaderAction,
} from "@/components/providers/workspace-provider";
import {
  createSubjectAction,
  deleteSubjectAction,
  updateSubjectAction,
} from "@/features/study/actions";
import { invalidateCatalogCache } from "@/lib/cache/indexed-db";
import { subjectInputSchema } from "@/lib/validation/schemas";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import type { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SubjectGridSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type SubjectFormInput = z.input<typeof subjectInputSchema>;

interface SubjectSummary {
  id: string;
  name: string;
  description: string | null;
}

const ACCENT_TINTS = [
  "bg-brand-soft text-brand-text",
  "bg-highlight-soft text-highlight-text",
  "bg-success-soft text-success-text",
];

function SubjectsContent() {
  const searchParams = useSearchParams();
  const autoNew = searchParams.get("new") === "1";

  const {
    userId,
    catalog,
    loading,
    refreshCatalog,
    topicsBySubject,
    reviewerCountBySubject,
    questionCountBySubject,
  } = useCatalog();

  const [filter, setFilter] = React.useState("");
  const [dialogOpen, setDialogOpen] = React.useState(autoNew);
  const [discardDialogOpen, setDiscardDialogOpen] = React.useState(false);
  const [editingSubject, setEditingSubject] = React.useState<SubjectSummary | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = React.useState<SubjectSummary | null>(
    null
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const form = useForm<SubjectFormInput>({
    resolver: zodResolver(subjectInputSchema),
    defaultValues: { name: "", description: "" },
  });

  const isFormDirty = dialogOpen && form.formState.isDirty;
  useBeforeUnloadWarning(isFormDirty);

  const openCreate = React.useCallback(() => {
    setEditingSubject(null);
    setSubmitError(null);
    form.reset({ name: "", description: "" });
    setDialogOpen(true);
  }, [form]);

  useContextualHeaderAction("New Subject", openCreate);

  const openEdit = (subject: SubjectSummary) => {
    setEditingSubject(subject);
    setSubmitError(null);
    form.reset({
      name: subject.name,
      description: subject.description ?? "",
    });
    setDialogOpen(true);
  };

  const requestCloseForm = () => {
    if (form.formState.isSubmitting) return;
    if (form.formState.isDirty) {
      setDiscardDialogOpen(true);
      return;
    }
    setDialogOpen(false);
  };

  const onSubmit = async (values: SubjectFormInput) => {
    setSubmitError(null);
    try {
      const res = editingSubject
        ? await updateSubjectAction(editingSubject.id, values)
        : await createSubjectAction(values);

      if (!res.ok) {
        setSubmitError(res.error);
        notifyError(
          editingSubject ? "Unable to update subject" : "Unable to create subject",
          res.error
        );
        return;
      }

      await invalidateCatalogCache(userId);
      await refreshCatalog();
      notifySuccess(editingSubject ? "Subject updated" : "Subject created", {
        description: editingSubject
          ? "Your changes have been saved."
          : "You can now add topics, notes, and questions.",
      });
      form.reset(values);
      setDialogOpen(false);
    } catch (err) {
      setSubmitError("Connection interrupted. Check your network and try again.");
      notifyError("Unable to save subject", err);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await deleteSubjectAction(deleteTarget.id);
    if (!res.ok) {
      notifyError("Unable to delete subject", res.error);
      return res;
    }
    await invalidateCatalogCache(userId);
    await refreshCatalog();
    notifySuccess("Subject deleted", {
      description: `"${deleteTarget.name}" and its contents were permanently removed.`,
    });
    setDeleteTarget(null);
  };

  const filteredSubjects = React.useMemo(() => {
    const subjects = catalog?.subjects ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((subject) => {
      if (
        subject.name.toLowerCase().includes(q) ||
        (subject.description ?? "").toLowerCase().includes(q)
      ) {
        return true;
      }
      const topics = topicsBySubject.get(subject.id) ?? [];
      return topics.some((t) => t.name.toLowerCase().includes(q));
    });
  }, [catalog, filter, topicsBySubject]);

  const deleteTopicCount = deleteTarget
    ? (topicsBySubject.get(deleteTarget.id)?.length ?? 0)
    : 0;
  const deleteReviewerCount = deleteTarget
    ? (reviewerCountBySubject.get(deleteTarget.id) ?? 0)
    : 0;
  const deleteQuestionCount = deleteTarget
    ? (questionCountBySubject.get(deleteTarget.id) ?? 0)
    : 0;

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Subjects"
        description="Organize your private subjects, topics, reviewer notes, and question banks."
        actions={
          <Button onClick={openCreate} className={PRIMARY_ACTION_BUTTON_CLASS}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New subject
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search subjects or topics..."
              aria-label="Search subjects or topics"
              className="h-11 sm:h-10 rounded-full pl-10 pr-9"
            />
            {filter ? (
              <button
                type="button"
                onClick={() => setFilter("")}
                aria-label="Clear subject search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <p className="text-xs font-medium text-muted-foreground tabular-nums">
            {filteredSubjects.length}{" "}
            {filteredSubjects.length === 1 ? "subject" : "subjects"}
          </p>
        </CardContent>
      </Card>

      {loading && !catalog ? (
        <SubjectGridSkeleton count={6} />
      ) : filteredSubjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={filter ? "No matching subjects" : "Create your first subject"}
          description={
            filter
              ? `Nothing matched "${filter}". Try another search keyword.`
              : "Subjects hold your topics, Markdown reviewer notes, and practice question banks."
          }
          action={
            filter ? (
              <Button variant="outline" onClick={() => setFilter("")}>
                Clear search
              </Button>
            ) : (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Subject
              </Button>
            )
          }
        />
      ) : (
        <div className={cn("grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3", CARD_GRID_GAP_CLASS)}>
          {filteredSubjects.map((subject, idx) => {
            const topics = topicsBySubject.get(subject.id) ?? [];
            const reviewerCount = reviewerCountBySubject.get(subject.id) ?? 0;
            const questionCount = questionCountBySubject.get(subject.id) ?? 0;
            const tint = ACCENT_TINTS[idx % ACCENT_TINTS.length]!;

            return (
              <Card
                key={subject.id}
                className="group relative flex flex-col justify-between cursor-pointer transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle/35 has-[a.card-stretch-link:focus-visible]:ring-2 has-[a.card-stretch-link:focus-visible]:ring-ring"
              >
                <CardHeader className="pb-3">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-2xl ${tint}`}
                    >
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    </span>

                    <div className="flex items-center gap-1">
                      <Badge variant="default" className="mr-1 tabular-nums">
                        {topics.length} {topics.length === 1 ? "topic" : "topics"}
                      </Badge>
                      <IconTooltip label="Edit subject">
                        <Button
                          variant="ghost"
                          size="iconSm"
                          className="relative z-10"
                          aria-label={`Edit ${subject.name}`}
                          onClick={() => openEdit(subject)}
                        >
                          <Pencil
                            className="h-3.5 w-3.5 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </Button>
                      </IconTooltip>
                      <IconTooltip label="Delete subject">
                        <Button
                          variant="ghost"
                          size="iconSm"
                          className="relative z-10"
                          aria-label={`Delete ${subject.name}`}
                          onClick={() => setDeleteTarget(subject)}
                        >
                          <Trash2
                            className="h-3.5 w-3.5 text-destructive-text"
                            aria-hidden="true"
                          />
                        </Button>
                      </IconTooltip>
                    </div>
                  </div>

                  <CardTitle className="text-lg font-semibold leading-snug">
                    <Link
                      href={`/subjects/${subject.id}`}
                      prefetch={false}
                      className="card-stretch-link line-clamp-2 group-hover:text-brand-text transition-colors focus-visible:outline-none after:absolute after:inset-0 after:z-0 after:rounded-[22px] after:content-['']"
                    >
                      {subject.name}
                    </Link>
                  </CardTitle>
                  {subject.description ? (
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground leading-relaxed">
                      {subject.description}
                    </p>
                  ) : null}
                </CardHeader>

                <CardContent className="space-y-4">
                  {topics.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {topics.slice(0, 3).map((topic) => (
                        <Link
                          key={topic.id}
                          href={`/subjects/${subject.id}?topic=${topic.id}`}
                          prefetch={false}
                          className="relative z-10 max-w-[180px] truncate rounded-full border border-border bg-surface-subtle px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
                        >
                          {topic.name}
                        </Link>
                      ))}
                      {topics.length > 3 ? (
                        <span className="rounded-full px-2 py-1 text-xs text-subtle-foreground">
                          +{topics.length - 3} more
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between border-t border-border pt-4">
                    <div className="flex items-center gap-3.5 text-xs text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <FileText
                          className="h-3.5 w-3.5 text-subtle-foreground"
                          aria-hidden="true"
                        />
                        {reviewerCount} {reviewerCount === 1 ? "note" : "notes"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <HelpCircle
                          className="h-3.5 w-3.5 text-subtle-foreground"
                          aria-hidden="true"
                        />
                        {questionCount}{" "}
                        {questionCount === 1 ? "question" : "questions"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {questionCount > 0 ? (
                        <Button
                          asChild
                          variant="soft"
                          size="sm"
                          className="relative z-10 h-8 px-3"
                        >
                          <Link
                            href={`/quiz?subject=${subject.id}`}
                            prefetch={false}
                          >
                            <ClipboardCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Quiz
                          </Link>
                        </Button>
                      ) : null}
                      <span
                        aria-hidden="true"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors group-hover:border-border-strong group-hover:bg-surface-subtle"
                      >
                        Open
                        <ArrowRight
                          className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Subject Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            requestCloseForm();
          } else {
            setDialogOpen(true);
          }
        }}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (form.formState.isSubmitting) {
              event.preventDefault();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {editingSubject ? "Edit subject" : "New subject"}
            </DialogTitle>
            <DialogDescription>
              Subjects group related topics, reviewer notes, and practice questions.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
            noValidate
          >
            {submitError ? (
              <div
                role="alert"
                className="rounded-[12px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text"
              >
                {submitError}
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="subj-name">
                Subject name{" "}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
                <span className="sr-only"> (required)</span>
              </Label>
              <Input
                id="subj-name"
                placeholder="e.g., Cell & Molecular Biology"
                aria-invalid={Boolean(form.formState.errors.name)}
                disabled={form.formState.isSubmitting}
                {...form.register("name")}
              />
              {form.formState.errors.name ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="subj-desc">Description (optional)</Label>
              <Textarea
                id="subj-desc"
                rows={3}
                placeholder="Scope or exam syllabus summary..."
                aria-invalid={Boolean(form.formState.errors.description)}
                disabled={form.formState.isSubmitting}
                {...form.register("description")}
              />
              {form.formState.errors.description ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                disabled={form.formState.isSubmitting}
                onClick={requestCloseForm}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={form.formState.isSubmitting}
                loadingText={editingSubject ? "Saving..." : "Creating..."}
                className="min-w-[132px]"
              >
                {editingSubject ? "Save changes" : "Create subject"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unsaved Changes Confirmation */}
      <ConfirmDialog
        open={discardDialogOpen}
        onOpenChange={setDiscardDialogOpen}
        tone="warning"
        icon={AlertTriangle}
        title="Discard unsaved changes?"
        description="Your edits to this subject have not been saved yet and will be lost if you close this dialog."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onConfirm={() => {
          form.reset();
          setSubmitError(null);
          setDialogOpen(false);
        }}
      />

      {/* Delete Subject Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        tone="destructive"
        icon={Trash2}
        title={`Delete subject "${deleteTarget?.name ?? ""}"?`}
        description={
          <>
            This permanently deletes this subject along with{" "}
            <strong className="font-medium text-foreground">
              {deleteTopicCount} {deleteTopicCount === 1 ? "topic" : "topics"},{" "}
              {deleteReviewerCount}{" "}
              {deleteReviewerCount === 1 ? "reviewer note" : "reviewer notes"},
              and {deleteQuestionCount}{" "}
              {deleteQuestionCount === 1 ? "question" : "questions"}
            </strong>
            . This action cannot be undone.
          </>
        }
        confirmLabel="Delete subject"
        loadingLabel="Deleting..."
        onConfirm={confirmDelete}
      />
    </div>
  );
}

export default function SubjectsPage() {
  return (
    <React.Suspense
      fallback={
        <div className={PAGE_STACK_CLASS}>
          <div className="space-y-2">
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <SubjectGridSkeleton count={6} />
        </div>
      }
    >
      <SubjectsContent />
    </React.Suspense>
  );
}
