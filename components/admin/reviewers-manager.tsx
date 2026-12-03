"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { ReviewerSummaryRow, SubjectRow, TopicRow } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import {
  createReviewerAction,
  deleteReviewerAction,
  toggleReviewerPublishAction,
  updateReviewerAction,
} from "@/features/admin/actions";
import {
  invalidateCachedReviewer,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { reviewerInputSchema } from "@/lib/validation/schemas";
import { MarkdownReader } from "@/components/reviewers/markdown-reader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRelativeDate } from "@/lib/utils";
import { toast } from "sonner";

interface ReviewersManagerProps {
  subjects: SubjectRow[];
  topics: TopicRow[];
  reviewers: ReviewerSummaryRow[];
}

export function ReviewersManager({
  subjects,
  topics,
  reviewers,
}: ReviewersManagerProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [filterSubject, setFilterSubject] = React.useState("all");
  const [filterStatus, setFilterStatus] = React.useState<"all" | "published" | "draft">("all");

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [loadingContent, setLoadingContent] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [formTopicId, setFormTopicId] = React.useState(topics[0]?.id ?? "");
  const [formTitle, setFormTitle] = React.useState("");
  const [formContent, setFormContent] = React.useState("");
  const [formPublished, setFormPublished] = React.useState(true);
  const [formError, setFormError] = React.useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = React.useState<ReviewerSummaryRow | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );
  const topicById = React.useMemo(
    () => new Map(topics.map((t) => [t.id, t])),
    [topics]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviewers.filter((rev) => {
      const topic = topicById.get(rev.topic_id);
      if (filterSubject !== "all" && topic?.subject_id !== filterSubject) return false;
      if (filterStatus === "published" && !rev.is_published) return false;
      if (filterStatus === "draft" && rev.is_published) return false;
      if (!q) return true;
      return (
        rev.title.toLowerCase().includes(q) ||
        (topic?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [reviewers, search, filterSubject, filterStatus, topicById]);

  const openCreate = () => {
    setEditingId(null);
    setFormTopicId(topics[0]?.id ?? "");
    setFormTitle("");
    setFormContent("## Overview\n\nWrite concise, structured Markdown notes here.\n");
    setFormPublished(true);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = async (rev: ReviewerSummaryRow) => {
    setEditingId(rev.id);
    setFormTopicId(rev.topic_id);
    setFormTitle(rev.title);
    setFormPublished(rev.is_published);
    setFormContent("");
    setFormError(null);
    setDialogOpen(true);
    setLoadingContent(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("reviewers")
        .select("content")
        .eq("id", rev.id)
        .single();
      if (error) throw new Error(error.message);
      setFormContent(data.content ?? "");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to fetch reviewer content."
      );
    } finally {
      setLoadingContent(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validated = reviewerInputSchema.safeParse({
      topic_id: formTopicId,
      title: formTitle,
      content: formContent,
      is_published: formPublished,
    });
    if (!validated.success) {
      setFormError(validated.error.issues[0]?.message ?? "Check required fields.");
      return;
    }

    setSaving(true);
    try {
      const res = editingId
        ? await updateReviewerAction(editingId, validated.data)
        : await createReviewerAction(validated.data);

      if (!res.ok) {
        setFormError(res.error);
        return;
      }

      await invalidateCatalogCache();
      if (editingId) {
        await invalidateCachedReviewer(editingId);
      }

      toast.success(editingId ? "Reviewer updated" : "Reviewer created");
      setDialogOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (rev: ReviewerSummaryRow) => {
    const next = !rev.is_published;
    const res = await toggleReviewerPublishAction(rev.id, next);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    await invalidateCatalogCache();
    await invalidateCachedReviewer(rev.id);
    toast.success(next ? "Reviewer published" : "Moved to draft");
    router.refresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteReviewerAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await invalidateCatalogCache();
      await invalidateCachedReviewer(deleteTarget.id);
      toast.success("Reviewer deleted");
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
            Reviewers
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Author Markdown reviewer notes and control public visibility.
          </p>
        </div>

        <Button
          onClick={openCreate}
          disabled={topics.length === 0}
          className="self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New reviewer
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reviewer title..."
            className="rounded-full pl-10"
          />
        </div>

        <Select value={filterSubject} onValueChange={setFilterSubject}>
          <SelectTrigger className="w-full sm:w-52 rounded-full">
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

        <Select
          value={filterStatus}
          onValueChange={(v) =>
            setFilterStatus(v as "all" | "published" | "draft")
          }
        >
          <SelectTrigger className="w-full sm:w-40 rounded-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="published">Published</SelectItem>
            <SelectItem value="draft">Drafts</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No reviewers found"
          description={
            topics.length === 0
              ? "Create a subject and topic before adding reviewer notes."
              : "Create a new Markdown reviewer or clear your current filters."
          }
          action={
            topics.length > 0 ? (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New reviewer
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((rev) => {
            const topic = topicById.get(rev.topic_id);
            const subject = topic ? subjectById.get(topic.subject_id) : undefined;
            return (
              <Card key={rev.id}>
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={rev.is_published ? "success" : "highlight"}>
                        {rev.is_published ? "Published" : "Draft"}
                      </Badge>
                      {subject ? <Badge variant="brand">{subject.name}</Badge> : null}
                      {topic ? <Badge variant="default">{topic.name}</Badge> : null}
                    </div>
                    <p className="text-base font-medium text-foreground">
                      {rev.title}
                    </p>
                    <p className="text-xs text-subtle-foreground">
                      Updated {formatRelativeDate(rev.updated_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleTogglePublish(rev)}
                    >
                      {rev.is_published ? "Unpublish" : "Publish"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void openEdit(rev)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="iconSm"
                      aria-label={`Delete ${rev.title}`}
                      onClick={() => setDeleteTarget(rev)}
                    >
                      <Trash2
                        className="h-4 w-4 text-destructive-text"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Markdown Reviewer Editor Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit reviewer notes" : "New reviewer notes"}
            </DialogTitle>
            <DialogDescription>
              Use clean Markdown syntax (headings, lists, bold/italic, tables). Raw HTML is safely disabled.
            </DialogDescription>
          </DialogHeader>

          {loadingContent ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading reviewer content...
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              {formError ? (
                <div
                  role="alert"
                  className="rounded-[12px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text"
                >
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="rev-topic">Topic</Label>
                  <Select value={formTopicId} onValueChange={setFormTopicId}>
                    <SelectTrigger id="rev-topic">
                      <SelectValue placeholder="Choose topic" />
                    </SelectTrigger>
                    <SelectContent>
                      {topics.map((t) => {
                        const subj = subjectById.get(t.subject_id);
                        return (
                          <SelectItem key={t.id} value={t.id}>
                            {subj ? `${subj.name} — ${t.name}` : t.name}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="rev-title">Reviewer title</Label>
                  <Input
                    id="rev-title"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g., Aerobic Cellular Respiration"
                  />
                </div>
              </div>

              <Tabs defaultValue="write">
                <div className="flex items-center justify-between gap-2">
                  <TabsList>
                    <TabsTrigger value="write">Markdown</TabsTrigger>
                    <TabsTrigger value="preview">
                      <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </TabsTrigger>
                  </TabsList>

                  <div className="flex items-center gap-2.5">
                    <Label htmlFor="rev-published" className="cursor-pointer">
                      Publish immediately
                    </Label>
                    <Switch
                      id="rev-published"
                      checked={formPublished}
                      onCheckedChange={setFormPublished}
                    />
                  </div>
                </div>

                <TabsContent value="write">
                  <Textarea
                    aria-label="Reviewer Markdown content"
                    rows={14}
                    value={formContent}
                    onChange={(e) => setFormContent(e.target.value)}
                    placeholder="## Heading&#10;&#10;Write structured study notes..."
                    className="font-mono text-sm leading-relaxed"
                  />
                </TabsContent>

                <TabsContent value="preview">
                  <div className="max-h-[420px] overflow-y-auto rounded-[16px] border border-border bg-surface-subtle/50 p-5">
                    <MarkdownReader content={formContent || "*Nothing to preview yet.*"} />
                  </div>
                </TabsContent>
              </Tabs>

              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  {editingId ? "Save reviewer" : "Create reviewer"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete reviewer &ldquo;{deleteTarget?.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This reviewer note will be permanently removed from Supabase.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction destructive onClick={handleDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete reviewer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
