"use client";

import * as React from "react";
import { Eye, Loader2 } from "lucide-react";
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
import { MarkdownReader } from "@/components/reviewers/markdown-reader";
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
import { toast } from "sonner";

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

  const [topicId, setTopicId] = React.useState(
    () => editingReviewer?.topic_id ?? defaultTopicId ?? topics[0]?.id ?? ""
  );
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
        // Ignore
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
        // Ignore
      }
    }
    return "## Key Concepts\n\nWrite concise, structured Markdown notes here.\n";
  });

  const [loadingRemote, setLoadingRemote] = React.useState(
    Boolean(editingReviewer && editingReviewer.content === undefined)
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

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
        setError(fetchError.message);
      } else if (data) {
        setContent((data as { content?: string | null }).content ?? "");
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validated = reviewerInputSchema.safeParse({
      topic_id: topicId,
      title,
      content,
    });
    if (!validated.success) {
      setError(
        validated.error.issues[0]?.message ?? "Please complete all required fields."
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

      toast.success(editingReviewer ? "Reviewer updated" : "Reviewer created");
      onOpenChange(false);
      onSaved(editingReviewer ? editingReviewer.id : res.data?.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            {editingReviewer ? "Edit reviewer notes" : "New reviewer"}
          </DialogTitle>
          <DialogDescription>
            Supports Markdown headings, bold/italic, lists, tables, blockquotes, and dividers. Raw HTML is disabled for security.
          </DialogDescription>
        </DialogHeader>

        {loadingRemote ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading reviewer content...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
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
                <Label htmlFor="rev-topic">Topic</Label>
                <Select value={topicId} onValueChange={setTopicId}>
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
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Aerobic Cellular Respiration"
                />
              </div>
            </div>

            <Tabs defaultValue="write">
              <TabsList>
                <TabsTrigger value="write">Markdown</TabsTrigger>
                <TabsTrigger value="preview">
                  <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Preview
                </TabsTrigger>
              </TabsList>

              <TabsContent value="write">
                <Textarea
                  aria-label="Reviewer Markdown content"
                  rows={14}
                  value={content}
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
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                {editingReviewer ? "Save changes" : "Create reviewer"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
