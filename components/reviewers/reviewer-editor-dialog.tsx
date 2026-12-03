"use client";

import * as React from "react";
import { AlertTriangle, Eye } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  createReviewerAction,
  updateReviewerAction,
} from "@/features/study/actions";
import {
  invalidateCachedReviewer,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { reviewerInputSchema } from "@/lib/validation/schemas";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { MarkdownReader } from "@/components/reviewers/markdown-reader";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface TopicOption {
  id: string;
  subject_id: string;
  name: string;
}

interface SubjectOption {
  id: string;
  name: string;
}

interface ReviewerEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  subjects: SubjectOption[];
  topics: TopicOption[];
  defaultTopicId?: string;
  editingReviewer?: {
    id: string;
    topic_id: string;
    title: string;
    content?: string;
  } | null;
  onSaved: (reviewerId?: string) => void;
}

const DRAFT_PREFIX = "folio:draft:reviewer:";
const DEFAULT_MARKDOWN =
  "## Key Concepts\n\nWrite concise, structured Markdown notes here.\n";

export function ReviewerEditorDialog({
  open,
  onOpenChange,
  userId,
  subjects,
  topics,
  defaultTopicId,
  editingReviewer = null,
  onSaved,
}: ReviewerEditorDialogProps) {
  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const draftKey = `${DRAFT_PREFIX}${userId}:new`;
  const initialTopicId =
    editingReviewer?.topic_id ?? defaultTopicId ?? topics[0]?.id ?? "";

  const [topicId, setTopicId] = React.useState(initialTopicId);
  const [title, setTitle] = React.useState(() => {
    if (editingReviewer) return editingReviewer.title;
    if (typeof window !== "undefined") {
      try {
        const saved = window.sessionStorage.getItem(draftKey);
        if (saved) {
          const parsed = JSON.parse(saved) as { title?: string };
          if (parsed.title) return parsed.title;
        }
      } catch {
        // Ignore storage access errors
      }
    }
    return "";
  });
  const [content, setContent] = React.useState(() => {
    if (editingReviewer) return editingReviewer.content ?? "";
    if (typeof window !== "undefined") {
      try {
        const saved = window.sessionStorage.getItem(draftKey);
        if (saved) {
          const parsed = JSON.parse(saved) as { content?: string };
          if (parsed.content) return parsed.content;
        }
      } catch {
        // Ignore storage access errors
      }
    }
    return DEFAULT_MARKDOWN;
  });

  const [baseline, setBaseline] = React.useState(() => ({
    topicId: initialTopicId,
    title: editingReviewer ? editingReviewer.title : "",
    content: editingReviewer
      ? (editingReviewer.content ?? "")
      : DEFAULT_MARKDOWN,
  }));

  const [loadingRemote, setLoadingRemote] = React.useState(
    Boolean(editingReviewer && editingReviewer.content === undefined)
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const isDirty =
    !loadingRemote &&
    (topicId !== baseline.topicId ||
      title !== baseline.title ||
      content !== baseline.content);

  useBeforeUnloadWarning(open && isDirty);

  // Lazy-load reviewer content when editing from a list card
  React.useEffect(() => {
    if (!editingReviewer || editingReviewer.content !== undefined) return;
    let cancelled = false;
    const supabase = createClient();

    async function fetchContent() {
      const { data, error: fetchError } = await supabase
        .from("reviewers")
        .select("content")
        .eq("id", editingReviewer!.id)
        .eq("user_id", userId)
        .single();

      if (cancelled) return;
      if (fetchError) {
        setError(
          getFriendlyErrorMessage(
            fetchError.message,
            "Unable to load reviewer content. Please try again."
          )
        );
      } else if (data) {
        const loaded = (data as { content?: string | null }).content ?? "";
        setContent(loaded);
        setBaseline({
          topicId: editingReviewer!.topic_id,
          title: editingReviewer!.title,
          content: loaded,
        });
      }
      setLoadingRemote(false);
    }

    void fetchContent();
    return () => {
      cancelled = true;
    };
  }, [editingReviewer, userId]);

  // Preserve draft for newly created notes in sessionStorage
  React.useEffect(() => {
    if (editingReviewer) return;
    try {
      window.sessionStorage.setItem(
        draftKey,
        JSON.stringify({ title, content })
      );
    } catch {
      // Ignore storage restrictions
    }
  }, [editingReviewer, draftKey, title, content]);

  const requestClose = () => {
    if (saving) return;
    if (isDirty) {
      setDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const validated = reviewerInputSchema.safeParse({
      topic_id: topicId,
      title,
      content,
    });
    if (!validated.success) {
      setError(
        validated.error.issues[0]?.message ??
          "Please complete all required fields."
      );
      return;
    }

    setSaving(true);
    try {
      const res = editingReviewer
        ? await updateReviewerAction(editingReviewer.id, validated.data)
        : await createReviewerAction(validated.data);

      if (!res.ok) {
        setError(res.error);
        notifyError("Unable to save reviewer", res.error);
        return;
      }

      await invalidateCatalogCache(userId);
      if (editingReviewer) {
        await invalidateCachedReviewer(userId, editingReviewer.id);
      } else {
        try {
          window.sessionStorage.removeItem(draftKey);
        } catch {
          // Ignore
        }
      }

      notifySuccess(editingReviewer ? "Reviewer saved" : "Reviewer created", {
        description: "Your changes have been saved successfully.",
      });
      onOpenChange(false);
      onSaved(editingReviewer ? editingReviewer.id : res.data?.id);
    } catch (err) {
      const msg = getFriendlyErrorMessage(
        err,
        "Please check your connection and try again."
      );
      setError(msg);
      notifyError("Unable to save", msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            requestClose();
          } else {
            onOpenChange(true);
          }
        }}
      >
        <DialogContent
          className="max-w-4xl"
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {editingReviewer ? "Edit reviewer notes" : "New reviewer"}
            </DialogTitle>
            <DialogDescription>
              Supports Markdown headings, bold/italic, lists, tables,
              blockquotes, and dividers. Raw HTML is disabled for security.
            </DialogDescription>
          </DialogHeader>

          {loadingRemote ? (
            <div className="space-y-4 py-2" role="status" aria-label="Loading reviewer content">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Skeleton className="h-10 rounded-[12px]" />
                <Skeleton className="h-10 rounded-[12px]" />
              </div>
              <Skeleton className="h-9 w-44 rounded-full" />
              <Skeleton className="h-72 w-full rounded-[16px]" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error ? (
                <div
                  role="alert"
                  className="rounded-[12px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text"
                >
                  {error}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="rev-topic">
                    Topic{" "}
                    <span className="text-destructive-text" aria-hidden="true">
                      *
                    </span>
                    <span className="sr-only"> (required)</span>
                  </Label>
                  <Select
                    value={topicId}
                    onValueChange={setTopicId}
                    disabled={saving}
                  >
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
                  <Label htmlFor="rev-title">
                    Reviewer title{" "}
                    <span className="text-destructive-text" aria-hidden="true">
                      *
                    </span>
                    <span className="sr-only"> (required)</span>
                  </Label>
                  <Input
                    id="rev-title"
                    value={title}
                    disabled={saving}
                    onChange={(e) => setTitle(e.target.value)}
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
                  {isDirty ? (
                    <span className="text-xs text-subtle-foreground">
                      Unsaved changes
                    </span>
                  ) : null}
                </div>

                <TabsContent value="write">
                  <Textarea
                    aria-label="Reviewer Markdown content"
                    rows={14}
                    value={content}
                    disabled={saving}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="## Overview&#10;&#10;Write structured study notes..."
                    className="font-mono text-sm leading-relaxed"
                  />
                </TabsContent>

                <TabsContent value="preview">
                  <div className="max-h-[420px] overflow-y-auto rounded-[16px] border border-border bg-surface-subtle/50 p-5">
                    <MarkdownReader
                      content={content || "*Nothing to preview yet.*"}
                    />
                  </div>
                </TabsContent>
              </Tabs>

              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={requestClose}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  loading={saving}
                  loadingText={editingReviewer ? "Saving..." : "Creating..."}
                  className="min-w-[140px]"
                >
                  {editingReviewer ? "Save changes" : "Create reviewer"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="warning"
        icon={AlertTriangle}
        title="Discard unsaved changes?"
        description="Your edits to this reviewer note have not been saved yet. Discarding will close the editor."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onConfirm={() => {
          if (!editingReviewer) {
            try {
              window.sessionStorage.removeItem(draftKey);
            } catch {
              // Ignore
            }
          }
          onOpenChange(false);
        }}
      />
    </>
  );
}
