"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Eye,
  History,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import { DiscardIcon } from "@/components/icons/folion-icons";
import { createClient } from "@/lib/supabase/client";
import {
  createReviewerAction,
  updateReviewerAction,
} from "@/lib/offline/study-actions";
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
import {
  detachBackNavigationSentinels,
  useBackNavigationLayer,
} from "@/hooks/use-back-navigation-layer";
import { setPendingMemorizeLaunch } from "@/lib/storage/local-store";
import {
  computeAdaptiveEditorDialogStyle,
  useMobileViewport,
} from "@/hooks/use-mobile-viewport";
import {
  buildFieldDiscardPrompt,
  buildLocalDraftKey,
  clearLocalDraft,
  cloneRichTextDoc,
  createFieldEditSession,
  hasFieldSessionChanges,
  readLocalDraft,
  resolveLocalDraftStatus,
  writeLocalDraft,
  type FieldEditSession,
} from "@/lib/editor/draft-manager";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { playSound } from "@/lib/audio/sound-engine";
import { notifySuccess } from "@/lib/ui/toast";
import {
  ActiveEditorProvider,
  useOptionalActiveEditor,
} from "@/components/editor/active-editor-context";
import { AdaptiveEditorToolbar } from "@/components/editor/adaptive-editor-toolbar";
import { CollapsibleEditorOptions } from "@/components/editor/collapsible-editor-options";
import {
  DraftStatusIndicator,
  EditorActionBar,
} from "@/components/editor/editor-action-bar";
import { LazyRichTextEditor } from "@/components/editor/lazy-rich-text-editor";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { TagInput } from "@/components/ui/tag-input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { OfflineEditNotice } from "@/components/ui/offline-edit-notice";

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

function parseReviewerDraft(raw: unknown): ReviewerDraftPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<ReviewerDraftPayload>;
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
  const router = useRouter();
  const activeEditorCtx = useOptionalActiveEditor();
  const viewport = useMobileViewport();
  const { isMobile, isCompactViewport } = viewport;
  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const draftKey = buildLocalDraftKey("reviewer", userId, editingReviewer?.id);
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
    React.useState<ReviewerDraftPayload | null>(() =>
      readLocalDraft(draftKey, parseReviewerDraft)
    );
  const [savedDraftHash, setSavedDraftHash] = React.useState<string | null>(null);
  const [failedDraftHash, setFailedDraftHash] = React.useState<string | null>(null);
  const [focusMode, setFocusMode] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<"write" | "preview">("write");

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
  const [fieldDiscardSession, setFieldDiscardSession] =
    React.useState<FieldEditSession<"notes"> | null>(null);
  const fieldSessionRef = React.useRef<FieldEditSession<"notes"> | null>(null);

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
      const payload: ReviewerDraftPayload = {
        topicId,
        title,
        doc,
        tags,
        savedAt: Date.now(),
      };
      if (writeLocalDraft(draftKey, payload)) {
        setSavedDraftHash(hashToSave);
        setFailedDraftHash(null);
      } else {
        setFailedDraftHash(hashToSave);
      }
    }, 800);

    return () => window.clearTimeout(timer);
  }, [open, isDirty, loadingRemote, draftKey, topicId, title, doc, tags, currentHash]);

  const draftStatus = resolveLocalDraftStatus({
    isDirty,
    currentHash,
    savedHash: savedDraftHash,
    failedHash: failedDraftHash,
  });

  const applyDraft = () => {
    if (!recoverableDraft) return;
    if (recoverableDraft.topicId && topics.some((t) => t.id === recoverableDraft.topicId)) {
      setTopicId(recoverableDraft.topicId);
    }
    setTitle(recoverableDraft.title);
    setDoc(cloneRichTextDoc(recoverableDraft.doc));
    setTags(recoverableDraft.tags);
    setRecoverableDraft(null);
    notifySuccess("Local draft restored");
  };

  const dismissDraft = () => {
    clearLocalDraft(draftKey);
    setRecoverableDraft(null);
  };

  const beginNotesSession = React.useCallback(() => {
    if (fieldSessionRef.current?.field === "notes") return;
    fieldSessionRef.current = createFieldEditSession({
      field: "notes",
      label: "Reviewer notes",
      currentDoc: doc,
      preserveHint: "Your topic, reviewer title, and tags will be kept.",
    });
  }, [doc]);

  const activeTiptapRef = React.useRef(activeEditorCtx?.activeEditor?.editor ?? null);
  React.useEffect(() => {
    activeTiptapRef.current = activeEditorCtx?.activeEditor?.editor ?? null;
  }, [activeEditorCtx?.activeEditor?.editor]);

  const setChromeModalOpen = activeEditorCtx?.setChromeModalOpen;
  const setOverflowSheetOpen = activeEditorCtx?.setOverflowSheetOpen;
  const deactivateEditor = activeEditorCtx?.deactivateEditor;

  const commitNotesSession = React.useCallback(() => {
    const activeTiptap = activeTiptapRef.current;
    fieldSessionRef.current = null;
    setFieldDiscardSession(null);
    setChromeModalOpen?.(false);
    setOverflowSheetOpen?.(false);
    activeTiptap?.commands.blur();
    deactivateEditor?.(undefined, true);
  }, [setChromeModalOpen, setOverflowSheetOpen, deactivateEditor]);

  const requestCancelNotesSession = React.useCallback((): "close" | "stay" => {
    const session = fieldSessionRef.current;
    if (!session) {
      commitNotesSession();
      return "close";
    }
    if (hasFieldSessionChanges(session, doc)) {
      setChromeModalOpen?.(true);
      setFieldDiscardSession(session);
      return "stay";
    }
    commitNotesSession();
    return "close";
  }, [setChromeModalOpen, commitNotesSession, doc]);

  const requestClose = React.useCallback((): "close" | "stay" => {
    if (saving) return "stay";
    if (isDirty) {
      setDiscardOpen(true);
      return "stay";
    }
    fieldSessionRef.current = null;
    deactivateEditor?.(undefined, true);
    onOpenChange(false);
    return "close";
  }, [saving, isDirty, deactivateEditor, onOpenChange]);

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

      clearLocalDraft(draftKey);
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

  const handleMemorizeSelection = React.useCallback(
    (selectedText: string) => {
      const cleaned = selectedText.trim();
      if (!cleaned) return;
      if (isDirty) {
        writeLocalDraft(draftKey, {
          topicId,
          title,
          doc,
          tags,
          savedAt: Date.now(),
        });
      }
      const matchedTopic = topics.find((t) => t.id === topicId);
      setPendingMemorizeLaunch({
        sourceKind: "selection",
        selectedText: cleaned,
        reviewerId: editingReviewer?.id,
        topicId: topicId || undefined,
        subjectId: matchedTopic?.subject_id,
        title: title.trim() || editingReviewer?.title || undefined,
        autoOpenConfig: true,
        createdAt: Date.now(),
      });
      fieldSessionRef.current = null;
      deactivateEditor?.(undefined, true);
      detachBackNavigationSentinels();
      onOpenChange(false);
      router.push("/memorize");
    },
    [
      isDirty,
      draftKey,
      topicId,
      title,
      doc,
      tags,
      topics,
      editingReviewer?.id,
      editingReviewer?.title,
      deactivateEditor,
      onOpenChange,
      router,
    ]
  );

  const isCompactWriting = Boolean(
    isCompactViewport &&
      activeEditorCtx?.activeEditor &&
      activeTab === "write" &&
      !loadingRemote
  );

  // Layer 1: Device/browser Back while parent Reviewer modal is open
  useBackNavigationLayer(open, () => {
    if (discardOpen) {
      setDiscardOpen(false);
      return "stay";
    }
    return requestClose();
  });

  // Layer 2a: Device/browser Back exits desktop Focus mode first without abandoning modal
  useBackNavigationLayer(Boolean(open && focusMode && !isCompactWriting), () => {
    setFocusMode(false);
    return "close";
  });

  // Layer 2b: Device/browser Back inside compact Reviewer notes editor cancels ONLY the notes session
  useBackNavigationLayer(Boolean(open && isCompactWriting), () => {
    if (fieldDiscardSession) {
      setFieldDiscardSession(null);
      activeEditorCtx?.setChromeModalOpen(false);
      window.setTimeout(() => {
        if (fieldSessionRef.current) {
          activeEditorCtx?.activeEditor?.editor?.commands.focus();
        }
      }, 40);
      return "stay";
    }
    return requestCancelNotesSession();
  });

  const fieldDiscardPrompt = fieldDiscardSession
    ? buildFieldDiscardPrompt(fieldDiscardSession)
    : null;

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
            if (isCompactWriting) {
              requestCancelNotesSession();
            } else {
              requestClose();
            }
          } else {
            onOpenChange(true);
          }
        }}
      >
        <DialogContent
          hideCloseButton={isCompactWriting}
          style={computeAdaptiveEditorDialogStyle(viewport, isCompactWriting)}
          className={cn(
            isCompactWriting
              ? "left-0 sm:left-1/2 top-0 flex flex-col w-full sm:w-[calc(100%-2rem)] max-w-none sm:max-w-3xl translate-x-0 sm:-translate-x-1/2 translate-y-0 gap-0 rounded-none sm:rounded-[20px] border-0 sm:border p-0 overflow-hidden"
              : cn(
                  "transition-[max-width] duration-200 max-h-[92dvh] overflow-y-auto overflow-x-hidden",
                  focusMode ? "max-w-[96vw] sm:max-w-[1180px]" : "max-w-4xl"
                )
          )}
          onEscapeKeyDown={(event) => {
            if (saving) {
              event.preventDefault();
              return;
            }
            if (activeEditorCtx?.overflowSheetOpen) {
              event.preventDefault();
              activeEditorCtx.setOverflowSheetOpen(false);
              return;
            }
            if (isCompactWriting) {
              event.preventDefault();
              requestCancelNotesSession();
              return;
            }
            if (focusMode) {
              event.preventDefault();
              setFocusMode(false);
            }
          }}
        >
          <DialogHeader
            data-editor-chrome={isCompactWriting ? "true" : undefined}
            className={cn(
              isCompactWriting &&
                "shrink-0 border-b border-border/60 px-4 py-3 pr-3"
            )}
          >
            <div
              className={cn(
                "flex items-center justify-between gap-2",
                !isCompactWriting && "pr-8"
              )}
            >
              <DialogTitle
                className={cn(isCompactWriting && "truncate text-base")}
              >
                {editingReviewer ? "Edit reviewer notes" : "New reviewer"}
              </DialogTitle>
              {isCompactWriting ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    onPointerDown={() => activeEditorCtx?.markChromeInteraction(450)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      activeEditorCtx?.markChromeInteraction(450);
                    }}
                    onClick={commitNotesSession}
                    className="shrink-0 h-8 rounded-full px-3 text-xs font-semibold"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Done
                  </Button>
                  <button
                    type="button"
                    onPointerDown={() => activeEditorCtx?.markChromeInteraction(450)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      activeEditorCtx?.markChromeInteraction(450);
                    }}
                    onClick={() => requestCancelNotesSession()}
                    aria-label="Cancel editing reviewer notes"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFocusMode((prev) => !prev)}
                  className="hidden lg:inline-flex shrink-0 h-8 text-xs"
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
              )}
            </div>
            <DialogDescription className="sr-only">
              {editingReviewer ? "Edit your reviewer note." : "Create a new reviewer note."}
            </DialogDescription>
          </DialogHeader>

          <OfflineEditNotice />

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
            <form
              onSubmit={handleSubmit}
              className={cn(
                isCompactWriting
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                  : "space-y-3.5"
              )}
              noValidate
            >
              {recoverableDraft ? (
                <div
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-brand-soft/40 px-3.5 py-2.5 text-xs",
                    isCompactWriting && "hidden"
                  )}
                >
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
                  className={cn(
                    "scroll-mt-20 rounded-[12px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text",
                    isCompactWriting && "mx-3 mt-2 shrink-0 py-2 text-xs"
                  )}
                >
                  {error}
                </div>
              ) : null}

              <div
                className={cn(
                  "grid grid-cols-1 gap-4 sm:grid-cols-2",
                  isCompactWriting && "hidden"
                )}
              >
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

              <div className={cn(isCompactWriting && "hidden")}>
                <CollapsibleEditorOptions
                  title="Tags & metadata"
                  contentIndicator={tagIndicator}
                  defaultOpen={!isCompactViewport}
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
              </div>

              <Tabs
                value={activeTab}
                onValueChange={(v) => {
                  const next = v as "write" | "preview";
                  setActiveTab(next);
                  if (next === "preview") {
                    activeEditorCtx?.deactivateEditor(undefined, true);
                  }
                }}
                className={cn(isCompactWriting && "flex min-h-0 flex-1 flex-col")}
              >
                <EditorActionBar
                  hidden={isCompactWriting}
                  left={
                    <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto p-1">
                      <TabsTrigger
                        value="write"
                        className="h-8 px-3.5 py-0 text-xs sm:text-sm"
                      >
                        Editor
                      </TabsTrigger>
                      <TabsTrigger
                        value="preview"
                        className="h-8 px-3.5 py-0 text-xs sm:text-sm"
                      >
                        <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Preview
                      </TabsTrigger>
                    </TabsList>
                  }
                  center={<DraftStatusIndicator status={draftStatus} />}
                  onCancel={requestClose}
                  submitLabel={
                    editingReviewer ? "Save changes" : "Create reviewer"
                  }
                  submitLoadingText={
                    editingReviewer ? "Saving..." : "Creating..."
                  }
                  submitting={saving}
                />

                <TabsContent
                  value="write"
                  className={cn(
                    isCompactWriting
                      ? "mt-0 flex min-h-0 flex-1 flex-col px-3 pt-2.5 pb-2"
                      : "mt-2"
                  )}
                >
                  <LazyRichTextEditor
                    value={doc}
                    onChange={setDoc}
                    context="reviewer"
                    variant="full"
                    editorLabel="Reviewer notes"
                    toolbarMode="always"
                    fillHeight={isCompactWriting}
                    stayActiveOnBlur={isCompactViewport}
                    onFocusEditor={beginNotesSession}
                    onMemorizeSelection={handleMemorizeSelection}
                    activeStatusLabel={
                      isCompactWriting ? "Editing reviewer notes" : undefined
                    }
                    placeholder={
                      isMobile
                        ? "Start writing your study notes..."
                        : "Start writing structured study notes, paste screenshots, or press Ctrl+F to find and replace..."
                    }
                    minHeightClassName={
                      isCompactWriting
                        ? "min-h-full"
                        : focusMode
                          ? "min-h-[440px]"
                          : "min-h-[220px] sm:min-h-[300px]"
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
            </form>
          )}

          {activeTab === "write" && !loadingRemote ? (
            <AdaptiveEditorToolbar mode="docked" />
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Nested Field Discard Confirmation (strictly scoped to Reviewer notes — keeps topic, title & tags!) */}
      <ConfirmDialog
        open={Boolean(fieldDiscardSession)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setFieldDiscardSession(null);
            activeEditorCtx?.setChromeModalOpen(false);
            if (fieldSessionRef.current) {
              window.setTimeout(() => {
                if (fieldSessionRef.current) {
                  activeEditorCtx?.activeEditor?.editor?.commands.focus();
                }
              }, 40);
            }
          }
        }}
        tone="destructive"
        icon={DiscardIcon}
        title={fieldDiscardPrompt?.title ?? "Discard changes to Reviewer notes?"}
        description={
          fieldDiscardPrompt?.description ??
          "Your topic, reviewer title, and tags will be kept."
        }
        cancelLabel={fieldDiscardPrompt?.cancelLabel ?? "Keep editing"}
        confirmLabel={fieldDiscardPrompt?.confirmLabel ?? "Discard changes"}
        onConfirm={() => {
          if (fieldDiscardSession) {
            setDoc(cloneRichTextDoc(fieldDiscardSession.snapshot));
          }
          commitNotesSession();
        }}
      />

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
          clearLocalDraft(draftKey);
          fieldSessionRef.current = null;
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
