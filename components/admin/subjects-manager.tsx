"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BookOpen,
  FolderPlus,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { SubjectRow, TopicRow } from "@/types/database";
import {
  createSubjectAction,
  createTopicAction,
  deleteSubjectAction,
  deleteTopicAction,
  updateSubjectAction,
  updateTopicAction,
} from "@/features/admin/actions";
import { invalidateCatalogCache } from "@/lib/cache/indexed-db";
import { subjectInputSchema, topicInputSchema } from "@/lib/validation/schemas";
import type { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "sonner";

type SubjectFormInput = z.input<typeof subjectInputSchema>;
type TopicFormInput = z.input<typeof topicInputSchema>;

interface SubjectsManagerProps {
  initialSubjects: SubjectRow[];
  initialTopics: TopicRow[];
}

export function SubjectsManager({
  initialSubjects,
  initialTopics,
}: SubjectsManagerProps) {
  const router = useRouter();
  const [subjectDialogOpen, setSubjectDialogOpen] = React.useState(false);
  const [editingSubject, setEditingSubject] = React.useState<SubjectRow | null>(null);

  const [topicDialogOpen, setTopicDialogOpen] = React.useState(false);
  const [editingTopic, setEditingTopic] = React.useState<TopicRow | null>(null);
  const [topicParentSubjectId, setTopicParentSubjectId] = React.useState<string>("");

  const [deleteTarget, setDeleteTarget] = React.useState<
    | { kind: "subject"; id: string; name: string }
    | { kind: "topic"; id: string; name: string }
    | null
  >(null);
  const [deleting, setDeleting] = React.useState(false);

  const subjectForm = useForm<SubjectFormInput>({
    resolver: zodResolver(subjectInputSchema),
    defaultValues: { name: "", description: "" },
  });

  const topicForm = useForm<TopicFormInput>({
    resolver: zodResolver(topicInputSchema),
    defaultValues: { subject_id: "", name: "", description: "" },
  });

  const topicsBySubject = React.useMemo(() => {
    const map = new Map<string, TopicRow[]>();
    for (const t of initialTopics) {
      const list = map.get(t.subject_id) ?? [];
      list.push(t);
      map.set(t.subject_id, list);
    }
    return map;
  }, [initialTopics]);

  const openCreateSubject = () => {
    setEditingSubject(null);
    subjectForm.reset({ name: "", description: "" });
    setSubjectDialogOpen(true);
  };

  const openEditSubject = (subject: SubjectRow) => {
    setEditingSubject(subject);
    subjectForm.reset({
      name: subject.name,
      description: subject.description ?? "",
    });
    setSubjectDialogOpen(true);
  };

  const openCreateTopic = (subjectId: string) => {
    setEditingTopic(null);
    setTopicParentSubjectId(subjectId);
    topicForm.reset({ subject_id: subjectId, name: "", description: "" });
    setTopicDialogOpen(true);
  };

  const openEditTopic = (topic: TopicRow) => {
    setEditingTopic(topic);
    setTopicParentSubjectId(topic.subject_id);
    topicForm.reset({
      subject_id: topic.subject_id,
      name: topic.name,
      description: topic.description ?? "",
    });
    setTopicDialogOpen(true);
  };

  const onSaveSubject = async (values: SubjectFormInput) => {
    const res = editingSubject
      ? await updateSubjectAction(editingSubject.id, values)
      : await createSubjectAction(values);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    await invalidateCatalogCache();
    toast.success(editingSubject ? "Subject updated" : "Subject created");
    setSubjectDialogOpen(false);
    router.refresh();
  };

  const onSaveTopic = async (values: TopicFormInput) => {
    const payload = { ...values, subject_id: values.subject_id || topicParentSubjectId };
    const res = editingTopic
      ? await updateTopicAction(editingTopic.id, payload)
      : await createTopicAction(payload);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    await invalidateCatalogCache();
    toast.success(editingTopic ? "Topic updated" : "Topic created");
    setTopicDialogOpen(false);
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res =
        deleteTarget.kind === "subject"
          ? await deleteSubjectAction(deleteTarget.id)
          : await deleteTopicAction(deleteTarget.id);

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      await invalidateCatalogCache();
      toast.success(
        deleteTarget.kind === "subject" ? "Subject deleted" : "Topic deleted"
      );
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Subjects &amp; Topics
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create, edit, and organize subjects and their curriculum topics.
          </p>
        </div>

        <Button onClick={openCreateSubject} className="self-start sm:self-auto">
          <Plus className="h-4 w-4" aria-hidden="true" />
          New subject
        </Button>
      </div>

      {initialSubjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No subjects created yet"
          description="Create your first subject to organize topics, reviewer notes, and questions."
          action={
            <Button onClick={openCreateSubject}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create subject
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {initialSubjects.map((subject) => {
            const topics = topicsBySubject.get(subject.id) ?? [];
            return (
              <Card key={subject.id}>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-lg font-semibold">
                        {subject.name}
                      </CardTitle>
                      <Badge variant="default" className="tabular-nums">
                        {topics.length} {topics.length === 1 ? "topic" : "topics"}
                      </Badge>
                    </div>
                    {subject.description ? (
                      <p className="text-sm text-muted-foreground">
                        {subject.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() => openCreateTopic(subject.id)}
                    >
                      <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add topic
                    </Button>
                    <Button
                      variant="outline"
                      size="iconSm"
                      aria-label={`Edit ${subject.name}`}
                      onClick={() => openEditSubject(subject)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="iconSm"
                      aria-label={`Delete ${subject.name}`}
                      onClick={() =>
                        setDeleteTarget({
                          kind: "subject",
                          id: subject.id,
                          name: subject.name,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive-text" aria-hidden="true" />
                    </Button>
                  </div>
                </CardHeader>

                <CardContent>
                  {topics.length === 0 ? (
                    <p className="rounded-[14px] border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                      No topics yet. Add a topic to attach reviewer notes and questions.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {topics.map((topic) => (
                        <li
                          key={topic.id}
                          className="flex flex-col gap-2 rounded-[16px] border border-border bg-surface-subtle/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">
                              {topic.name}
                            </p>
                            {topic.description ? (
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {topic.description}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-3"
                              onClick={() => openEditTopic(topic)}
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`Delete ${topic.name}`}
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "topic",
                                  id: topic.id,
                                  name: topic.name,
                                })
                              }
                            >
                              <Trash2
                                className="h-3.5 w-3.5 text-destructive-text"
                                aria-hidden="true"
                              />
                            </Button>
                          </div>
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

      {/* Subject Form Dialog */}
      <Dialog open={subjectDialogOpen} onOpenChange={setSubjectDialogOpen}>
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
            onSubmit={subjectForm.handleSubmit(onSaveSubject)}
            className="space-y-4"
            noValidate
          >
            <div className="space-y-2">
              <Label htmlFor="subject-name">Subject name</Label>
              <Input
                id="subject-name"
                placeholder="e.g., Cell & Molecular Biology"
                {...subjectForm.register("name")}
              />
              {subjectForm.formState.errors.name ? (
                <p className="text-xs text-destructive-text">
                  {subjectForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="subject-desc">Description (optional)</Label>
              <Textarea
                id="subject-desc"
                rows={3}
                placeholder="Brief overview of what this subject covers..."
                {...subjectForm.register("description")}
              />
              {subjectForm.formState.errors.description ? (
                <p className="text-xs text-destructive-text">
                  {subjectForm.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setSubjectDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={subjectForm.formState.isSubmitting}>
                {subjectForm.formState.isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                {editingSubject ? "Save changes" : "Create subject"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Topic Form Dialog */}
      <Dialog open={topicDialogOpen} onOpenChange={setTopicDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTopic ? "Edit topic" : "New topic"}</DialogTitle>
            <DialogDescription>
              Topics organize reviewer notes and quiz questions inside a subject.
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
                placeholder="Key subtopics or scope..."
                {...topicForm.register("description")}
              />
              {topicForm.formState.errors.description ? (
                <p className="text-xs text-destructive-text">
                  {topicForm.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setTopicDialogOpen(false)}>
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

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteTarget?.kind} &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.kind === "subject"
                ? "Deleting this subject permanently removes all nested topics, reviewer notes, and questions under it."
                : "Deleting this topic permanently removes all reviewer notes and questions linked to it."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction destructive onClick={confirmDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
