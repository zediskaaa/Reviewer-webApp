"use client";

import * as React from "react";
import {
  Check,
  Eye,
  History,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { DiscardIcon } from "@/components/icons/folion-icons";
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
import {
  EMPTY_RICH_TEXT_DOC,
  extractPlainTextFromDoc,
  markdownToRichTextDoc,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { useMobileViewport } from "@/hooks/use-mobile-viewport";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { playSound } from "@/lib/audio/sound-engine";
import { notifySuccess } from "@/lib/ui/toast";
import {
  ActiveEditorProvider,
  useOptionalActiveEditor,
} from "@/components/editor/active-editor-context";
import { AdaptiveEditorToolbar } from "@/components/editor/adaptive-editor-toolbar";
import { CollapsibleEditorOptions } from "@/components/editor/collapsible-editor-options";
import { LazyRichTextEditor } from "@/components/editor/lazy-rich-text-editor";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { TagInput } from "@/components/ui/tag-input";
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
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { RichTextDoc } from "@/types/database";

interface TopicOption {
  id: string;
  subject_id: string;
  name: string;
}

interface SubjectOption {
  id: string;
  name: string;
}

interface ReviewerDraftPayload {
  topicId: string;
  title: string;
  doc: RichTextDoc;
  tags: string[];
  savedAt: number;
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
    content_json?: RichTextDoc | null;
    tags?: string[];
  } | null;
  onSaved: (reviewerId?: string) => void;
}

const DRAFT_PREFIX = "folio:draft:reviewer:v2:";

function readStoredDraft(key: string): ReviewerDraftPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReviewerDraftPayload>;
    const doc = sanitizeRichTextDoc(parsed.doc);
    if (!doc) return null;
    return {
      topicId: typeof parsed.topicId === "string" ? parsed.topicId : "",
      title: typeof parsed.title === "string" ? parsed.title : "",
      doc,
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === "string")
        : [],
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function clearStoredDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore restricted storage
  }
}

function ReviewerEditorDialogInner({
  open,
  onOpenChange,
  userId,
  subjects,
  topics,
  defaultTopicId,
  editingReviewer = null,
  onSaved,
}: ReviewerEditorDialogProps) {
  const activeEditorCtx = useOptionalActiveEditor();
  const { isMobile } = useMobileViewport();
  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const draftKey = `${DRAFT_PREFIX}${userId}:${editingReviewer?.id ?? "new"}`;
  const initialTopicId =
    editingReviewer?.topic_id ?? defaultTopicId ?? topics[0]?.id ?? "";

  const initialDoc = React.useMemo<RichTextDoc>(() => {
    if (editingReviewer?.content_json) {
      return sanitizeRichTextDoc(editingReviewer.content_json) ?? EMPTY_RICH_TEXT_DOC;
    }
    if (editingReviewer?.content) {
      return markdownToRichTextDoc(editingReviewer.content);
    }
    return EMPTY_RICH_TEXT_DOC;
  }, [editingReviewer]);

  const [topicId, setTopicId] = React.useState(initialTopicId);
  const [title, setTitle] = React.useState(editingReviewer?.title ?? "");
  const [doc, setDoc] = React.useState<RichTextDoc>(initialDoc);
  const [tags, setTags] = React.useState<string[]>(editingReviewer?.tags ?? []);

  const [baselineHash, setBaselineHash] = React.useState(() =>
    JSON.stringify({
      topicId: initialTopicId,
      title: editingReviewer?.title ?? "",
      doc: initialDoc,
      tags: editingReviewer?.tags ?? [],
    })
  );

  const [recoverableDraft, setRecoverableDraft] =
    React.useState<ReviewerDraftPayload | null>(() => readStoredDraft(draftKey));
  const [savedDraftHash, setSavedDraftHash] = React.useState<string | null>(null);
  const [focusMode, setFocusMode] = React.useState(false);

  const needsRemoteFetch = Boolean(
    editingReviewer &&
      editingReviewer.content_json === undefined &&
      editingReviewer.content === undefined
  );

  const [loadingRemote, setLoadingRemote] = React.useState(needsRemoteFetch);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const errorAlertRef = React.useRef<HTMLDivElement>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);

  React.useEffect(() => {
    if (error) {
      errorAlertRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [error]);

  const currentHash = React.useMemo(
    () => JSON.stringify({ topicId, title, doc, tags }),
    [topicId, title, doc, tags]
  );
  const isDirty = !loadingRemote && currentHash !== baselineHash;

  useBeforeUnloadWarning(open && isDirty);

  // Lazy-load reviewer content & rich JSON when editing from a metadata card
  React.useEffect(() => {
    if (!editingReviewer || !needsRemoteFetch) return;
    let cancelled = false;
    const supabase = createClient();

    async function fetchContent() {
      const { data, error: fetchError } = await supabase
        .from("reviewers")
        .select("content, content_json, tags")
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
        const row = data as {
          content?: string | null;
          content_json?: unknown;
          tags?: unknown;
        };
        const loadedDoc = row.content_json
          ? sanitizeRichTextDoc(row.content_json) ?? EMPTY_RICH_TEXT_DOC
          : row.content
            ? markdownToRichTextDoc(row.content)
            : EMPTY_RICH_TEXT_DOC;
        const loadedTags = Array.isArray(row.tags)
          ? row.tags.filter((t): t is string => typeof t === "string")
          : [];
        setDoc(loadedDoc);
        setTags(loadedTags);
        setBaselineHash(
          JSON.stringify({
            topicId: editingReviewer!.topic_id,
            title: editingReviewer!.title,
            doc: loadedDoc,
            tags: loadedTags,
          })
        );
      }
      setLoadingRemote(false);
    }

    void fetchContent();
    return () => {
      cancelled = true;
    };
  }, [editingReviewer, needsRemoteFetch, userId]);

  // Debounced localStorage draft autosave (zero backend writes per keystroke!)
  React.useEffect(() => {
    if (!open || !isDirty || loadingRemote) return;
    const hashToSave = currentHash;
    const timer = window.setTimeout(() => {
      try {
        const payload: ReviewerDraftPayload = {
          topicId,
          title,
          doc,
          tags,
          savedAt: Date.now(),
        };
        window.localStorage.setItem(draftKey, JSON.stringify(payload));
        setSavedDraftHash(hashToSave);
      } catch {
        // Ignore restricted storage
      }
    }, 800);

    return () => window.clearTimeout(timer);
  }, [open, isDirty, loadingRemote, draftKey, topicId, title, doc, tags, currentHash]);

  const draftSavedLocally = isDirty && savedDraftHash === currentHash;

  const applyDraft = () => {
    if (!recoverableDraft) return;
    if (recoverableDraft.topicId && topics.some((t) => t.id === recoverableDraft.topicId)) {
      setTopicId(recoverableDraft.topicId);
    }
    setTitle(recoverableDraft.title);
    setDoc(recoverableDraft.doc);
    setTags(recoverableDraft.tags);
    setRecoverableDraft(null);
    notifySuccess("Local draft restored");
  };

  const dismissDraft = () => {
    clearStoredDraft(draftKey);
    setRecoverableDraft(null);
  };

  const requestClose = () => {
    if (saving) return;
    if (isDirty) {
      setDiscardOpen(true);
      return;
    }
    activeEditorCtx?.deactivateEditor(undefined, true);
    onOpenChange(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const plainText = extractPlainTextFromDoc(doc);
    const validated = reviewerInputSchema.safeParse({
      topic_id: topicId,
      title,
      content: plainText,
      content_json: doc,
      tags,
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
        playSound("error");
        return;
      }

      clearStoredDraft(draftKey);
      await invalidateCatalogCache(userId);
      if (editingReviewer) {
        await invalidateCachedReviewer(userId, editingReviewer.id);
      }

      playSound("success");
      notifySuccess(editingReviewer ? "Reviewer saved" : "Reviewer created", {
        description: "Your rich-text notes have been saved successfully.",
      });
      activeEditorCtx?.deactivateEditor(undefined, true);
      onOpenChange(false);
      onSaved(editingReviewer ? editingReviewer.id : res.data?.id);
    } catch (err) {
      const msg = getFriendlyErrorMessage(
        err,
        "Please check your connection and try again."
      );
      setError(msg);
      playSound("error");
    } finally {
      setSaving(false);
    }
  };

  const mobileBarVisible = Boolean(isMobile && activeEditorCtx?.activeEditor);
  const mobileOverflowOpen = Boolean(
    mobileBarVisible && activeEditorCtx?.overflowSheetOpen
  );
  const tagIndicator =
    tags.length > 0
      ? `${tags.length} ${tags.length === 1 ? "tag" : "tags"}`
      : null;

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
          className={cn(
            "transition-all duration-200 max-h-[92dvh] overflow-y-auto overflow-x-hidden",
            focusMode ? "max-w-[96vw] sm:max-w-[1180px]" : "max-w-4xl",
            mobileOverflowOpen
              ? "pb-[52dvh]"
              : mobileBarVisible && "pb-32"
          )}
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
        >
          <DialogHeader>
            <div className="flex items-center justify-between gap-3 pr-8">
              <DialogTitle>
                {editingReviewer ? "Edit reviewer notes" : "New reviewer"}
              </DialogTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFocusMode((prev) => !prev)}
                className="shrink-0 h-8 text-xs"
                aria-pressed={focusMode}
              >
                {focusMode ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Compact
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Focus
                  </>
                )}
              </Button>
            </div>
            <DialogDescription className="sr-only">
              {editingReviewer ? "Edit your reviewer note." : "Create a new reviewer note."}
            </DialogDescription>
          </DialogHeader>

          {loadingRemote ? (
            <div
              className="space-y-4 py-2"
              role="status"
              aria-label="Loading reviewer content"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Skeleton className="h-10 rounded-[12px]" />
                <Skeleton className="h-10 rounded-[12px]" />
              </div>
              <Skeleton className="h-9 w-44 rounded-full" />
              <Skeleton className="h-72 w-full rounded-[16px]" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
              {recoverableDraft ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-brand-soft/40 px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-2 text-foreground">
                    <History
                      className="h-4 w-4 text-brand-text shrink-0"
                      aria-hidden="true"
                    />
                    Unsaved local draft found from{" "}
                    {new Date(recoverableDraft.savedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    .
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={applyDraft}
                    >
                      Restore draft
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={dismissDraft}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              ) : null}

              {error ? (
                <div
                  ref={errorAlertRef}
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

              <CollapsibleEditorOptions
                title="Tags & metadata"
                contentIndicator={tagIndicator}
                defaultOpen={!isMobile}
              >
                <div className="space-y-1.5">
                  <Label
                    htmlFor="rev-tags"
                    className="text-xs text-muted-foreground"
                  >
                    Tags (optional, up to 10)
                  </Label>
                  <TagInput
                    id="rev-tags"
                    value={tags}
                    onChange={setTags}
                    disabled={saving}
                    placeholder="e.g., midterm, high-yield, formulas"
                  />
                </div>
              </CollapsibleEditorOptions>

              <Tabs
                defaultValue="write"
                onValueChange={(v) => {
                  if (v === "preview") {
                    activeEditorCtx?.deactivateEditor(undefined, true);
                  }
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <TabsList>
                    <TabsTrigger value="write">Editor</TabsTrigger>
                    <TabsTrigger value="preview">
                      <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </TabsTrigger>
                  </TabsList>

                  <div className="flex items-center gap-2 text-xs text-subtle-foreground">
                    {draftSavedLocally ? (
                      <span className="inline-flex items-center gap-1 text-success-text">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Draft saved locally
                      </span>
                    ) : isDirty ? (
                      <span>Saving local draft...</span>
                    ) : null}
                  </div>
                </div>

                <TabsContent value="write" className="mt-2">
                  <LazyRichTextEditor
                    value={doc}
                    onChange={setDoc}
                    context="reviewer"
                    variant="full"
                    editorLabel="Reviewer notes"
                    toolbarMode="always"
                    placeholder={
                      isMobile
                        ? "Start writing your study notes..."
                        : "Start writing structured study notes, paste screenshots, or press Ctrl+F to find and replace..."
                    }
                    minHeightClassName={
                      focusMode ? "min-h-[440px]" : "min-h-[220px] sm:min-h-[300px]"
                    }
                    ariaLabel="Reviewer rich-text editor"
                  />
                </TabsContent>

                <TabsContent value="preview" className="mt-2">
                  <div className="max-h-[460px] overflow-y-auto rounded-2xl border border-border bg-surface-subtle/50 p-4 sm:p-5">
                    <RichTextViewer doc={doc} interactiveImages={true} />
                  </div>
                </TabsContent>
              </Tabs>

              <DialogFooter>
                <Button
                  type="button"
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

      <AdaptiveEditorToolbar />

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="destructive"
        icon={DiscardIcon}
        title="Discard unsaved changes?"
        description="Your edits to this reviewer note have not been saved to your account yet. Discarding will close the editor and remove the local draft."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onConfirm={() => {
          clearStoredDraft(draftKey);
          activeEditorCtx?.deactivateEditor(undefined, true);
          onOpenChange(false);
        }}
      />
    </>
  );
}

export function ReviewerEditorDialog(props: ReviewerEditorDialogProps) {
  return (
    <ActiveEditorProvider>
      <ReviewerEditorDialogInner {...props} />
    </ActiveEditorProvider>
  );
}
