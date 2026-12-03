"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  HelpCircle,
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
  createSubjectAction,
  deleteSubjectAction,
  updateSubjectAction,
} from "@/features/study/actions";
import { invalidateCatalogCache } from "@/lib/cache/indexed-db";
import { subjectInputSchema } from "@/lib/validation/schemas";
import type { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { toast } from "sonner";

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
  const [editingSubject, setEditingSubject] = React.useState<SubjectSummary | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = React.useState<SubjectSummary | null>(
    null
  );
  const [deleting, setDeleting] = React.useState(false);

  const form = useForm<SubjectFormInput>({
    resolver: zodResolver(subjectInputSchema),
    defaultValues: { name: "", description: "" },
  });

  const openCreate = React.useCallback(() => {
    setEditingSubject(null);
    form.reset({ name: "", description: "" });
    setDialogOpen(true);
  }, [form]);

  useContextualHeaderAction("New Subject", openCreate);

  const openEdit = (subject: SubjectSummary) => {
    setEditingSubject(subject);
    form.reset({
      name: subject.name,
      description: subject.description ?? "",
    });
    setDialogOpen(true);
  };

  const onSubmit = async (values: SubjectFormInput) => {
    const res = editingSubject
      ? await updateSubjectAction(editingSubject.id, values)
      : await createSubjectAction(values);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    await invalidateCatalogCache(userId);
    await refreshCatalog();
    toast.success(editingSubject ? "Subject updated" : "Subject created");
    setDialogOpen(false);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteSubjectAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await invalidateCatalogCache(userId);
      await refreshCatalog();
      toast.success("Subject deleted");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Subjects
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organize your private subjects, topics, reviewer notes, and question banks.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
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
            className="rounded-full pl-10"
          />
        </div>
      </div>

      {loading && !catalog ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-56 rounded-[22px]" />
          <Skeleton className="h-56 rounded-[22px]" />
          <Skeleton className="h-56 rounded-[22px]" />
        </div>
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
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredSubjects.map((subject, idx) => {
            const topics = topicsBySubject.get(subject.id) ?? [];
            const reviewerCount = reviewerCountBySubject.get(subject.id) ?? 0;
            const questionCount = questionCountBySubject.get(subject.id) ?? 0;
            const tint = ACCENT_TINTS[idx % ACCENT_TINTS.length]!;

            return (
              <Card
                key={subject.id}
                className="flex flex-col justify-between transition-colors duration-150 hover:border-border-strong"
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
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Edit ${subject.name}`}
                        onClick={() => openEdit(subject)}
                      >
                        <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Delete ${subject.name}`}
                        onClick={() => setDeleteTarget(subject)}
                      >
                        <Trash2
                          className="h-3.5 w-3.5 text-destructive-text"
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                  </div>

                  <CardTitle className="text-lg font-semibold leading-snug">
                    <Link
                      href={`/subjects/${subject.id}`}
                      prefetch={false}
                      className="hover:text-brand-text transition-colors"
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
                          className="rounded-full border border-border bg-surface-subtle px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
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
                        <FileText className="h-3.5 w-3.5 text-subtle-foreground" aria-hidden="true" />
                        {reviewerCount} {reviewerCount === 1 ? "note" : "notes"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <HelpCircle className="h-3.5 w-3.5 text-subtle-foreground" aria-hidden="true" />
                        {questionCount} {questionCount === 1 ? "question" : "questions"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {questionCount > 0 ? (
                        <Button asChild variant="soft" size="sm" className="h-8 px-3">
                          <Link href={`/quiz?subject=${subject.id}`} prefetch={false}>
                            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Quiz
                          </Link>
                        </Button>
                      ) : null}
                      <Button asChild variant="outline" size="sm" className="h-8 px-3">
                        <Link href={`/subjects/${subject.id}`} prefetch={false}>
                          Open
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Subject Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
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
            <div className="space-y-2">
              <Label htmlFor="subj-name">Subject name</Label>
              <Input
                id="subj-name"
                placeholder="e.g., Cell & Molecular Biology"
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
                {...form.register("description")}
              />
              {form.formState.errors.description ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                {editingSubject ? "Save changes" : "Create subject"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Subject Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete subject &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action permanently deletes this subject along with{" "}
              <strong className="font-medium text-foreground">
                {deleteTopicCount} {deleteTopicCount === 1 ? "topic" : "topics"},{" "}
                {deleteReviewerCount}{" "}
                {deleteReviewerCount === 1 ? "reviewer note" : "reviewer notes"}, and{" "}
                {deleteQuestionCount}{" "}
                {deleteQuestionCount === 1 ? "question" : "questions"}
              </strong>
              . This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction destructive onClick={confirmDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete subject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function SubjectsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-10 w-44" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-56 rounded-[22px]" />
            <Skeleton className="h-56 rounded-[22px]" />
            <Skeleton className="h-56 rounded-[22px]" />
          </div>
        </div>
      }
    >
      <SubjectsContent />
    </React.Suspense>
  );
}
