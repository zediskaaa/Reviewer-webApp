"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  RotateCcw,
} from "lucide-react";
import {
  createFlashcardAction,
  updateFlashcardAction,
} from "@/features/study/actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { flashcardInputSchema } from "@/lib/validation/schemas";
import { IMAGE_CONTEXT_LIMITS } from "@/lib/images/config";
import {
  EMPTY_RICH_TEXT_DOC,
  countImagesInDoc,
  extractClozeGroupsFromDoc,
  extractPlainTextFromDoc,
  isRichTextDocEmpty,
  plainTextToRichTextDoc,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { useMobileViewport } from "@/hooks/use-mobile-viewport";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import {
  ActiveEditorProvider,
  useOptionalActiveEditor,
} from "@/components/editor/active-editor-context";
import { AdaptiveEditorToolbar } from "@/components/editor/adaptive-editor-toolbar";
import { CollapsibleEditorOptions } from "@/components/editor/collapsible-editor-options";
import { LazyRichTextEditor } from "@/components/editor/lazy-rich-text-editor";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import { ImageOcclusionEditor } from "@/components/flashcards/image-occlusion-editor";
import { ImageOcclusionViewer } from "@/components/flashcards/image-occlusion-viewer";
import { TagInput } from "@/components/ui/tag-input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  FlashcardOnlyType,
  FlashcardRecord,
  ImageOcclusionMask,
  RichTextDoc,
} from "@/types/database";

interface TopicOption {
  id: string;
  subject_id: string;
  name: string;
}

interface SubjectOption {
  id: string;
  name: string;
}

export interface FlashcardInitialDraft {
  type?: FlashcardOnlyType;
  topicId?: string;
  frontText?: string;
  backText?: string;
  tags?: string[];
  suggestedImageIds?: string[];
}

interface FlashcardEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  subjects: SubjectOption[];
  topics: TopicOption[];
  defaultTopicId?: string;
  editingCard?: FlashcardRecord | null;
  initialDraft?: FlashcardInitialDraft | null;
  onSaved: (cardId?: string) => void;
}

function FlashcardEditorDialogInner({
  open,
  onOpenChange,
  userId,
  subjects,
  topics,
  defaultTopicId,
  editingCard = null,
  initialDraft = null,
  onSaved,
}: FlashcardEditorDialogProps) {
  const activeEditorCtx = useOptionalActiveEditor();
  const { isMobile } = useMobileViewport();

  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const initTopicId =
    editingCard?.topic_id ??
    initialDraft?.topicId ??
    defaultTopicId ??
    topics[0]?.id ??
    "";
  const initType: FlashcardOnlyType =
    editingCard?.type ?? initialDraft?.type ?? "flashcard_basic";

  const initFrontDoc: RichTextDoc = React.useMemo(() => {
    if (editingCard?.question_json) {
      return sanitizeRichTextDoc(editingCard.question_json) ?? EMPTY_RICH_TEXT_DOC;
    }
    if (editingCard?.question) {
      return plainTextToRichTextDoc(editingCard.question);
    }
    if (initialDraft?.frontText) {
      return plainTextToRichTextDoc(initialDraft.frontText);
    }
    return EMPTY_RICH_TEXT_DOC;
  }, [editingCard, initialDraft]);

  const initBackDoc: RichTextDoc = React.useMemo(() => {
    if (editingCard?.type === "flashcard_basic") {
      if (editingCard.answer.backJson) {
        return (
          sanitizeRichTextDoc(editingCard.answer.backJson) ?? EMPTY_RICH_TEXT_DOC
        );
      }
      return plainTextToRichTextDoc(editingCard.answer.backText);
    }
    if (initialDraft?.backText) {
      return plainTextToRichTextDoc(initialDraft.backText);
    }
    return EMPTY_RICH_TEXT_DOC;
  }, [editingCard, initialDraft]);

  const initNotesDoc: RichTextDoc = React.useMemo(() => {
    if (editingCard?.explanation_json) {
      return (
        sanitizeRichTextDoc(editingCard.explanation_json) ?? EMPTY_RICH_TEXT_DOC
      );
    }
    if (editingCard?.explanation) {
      return plainTextToRichTextDoc(editingCard.explanation);
    }
    return EMPTY_RICH_TEXT_DOC;
  }, [editingCard]);

  const [topicId, setTopicId] = React.useState(initTopicId);
  const [cardType, setCardType] = React.useState<FlashcardOnlyType>(initType);
  const [frontDoc, setFrontDoc] = React.useState<RichTextDoc>(initFrontDoc);
  const [backDoc, setBackDoc] = React.useState<RichTextDoc>(initBackDoc);
  const [reversible, setReversible] = React.useState<boolean>(
    editingCard?.type === "flashcard_basic"
      ? Boolean(editingCard.choices.reversible)
      : false
  );
  const [notesDoc, setNotesDoc] = React.useState<RichTextDoc>(initNotesDoc);

  // Image occlusion state
  const [occlusionPrompt, setOcclusionPrompt] = React.useState(
    editingCard?.type === "flashcard_occlusion"
      ? editingCard.question
      : initialDraft?.frontText || ""
  );
  const [occlusionImageId, setOcclusionImageId] = React.useState(
    editingCard?.type === "flashcard_occlusion" ? editingCard.answer.imageId : ""
  );
  const [occlusionMasks, setOcclusionMasks] = React.useState<
    ImageOcclusionMask[]
  >(editingCard?.type === "flashcard_occlusion" ? editingCard.answer.masks : []);
  const [occlusionMode, setOcclusionMode] = React.useState<
    "hide_all_guess_one" | "hide_all_reveal_all"
  >(
    editingCard?.type === "flashcard_occlusion"
      ? editingCard.answer.mode
      : "hide_all_guess_one"
  );

  const [tags, setTags] = React.useState<string[]>(
    editingCard?.tags ?? initialDraft?.tags ?? []
  );

  const [activeTab, setActiveTab] = React.useState<"edit" | "preview">("edit");
  const [previewFlipped, setPreviewFlipped] = React.useState(false);
  const [previewClozeGroup, setPreviewClozeGroup] = React.useState<number>(1);
  const [previewOcclusionRevealed, setPreviewOcclusionRevealed] = React.useState<
    Set<string>
  >(() => new Set());

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const [baselineSnapshot] = React.useState(() =>
    JSON.stringify({
      topicId: initTopicId,
      cardType: initType,
      frontDoc: initFrontDoc,
      backDoc: initBackDoc,
      reversible:
        editingCard?.type === "flashcard_basic"
          ? Boolean(editingCard.choices.reversible)
          : false,
      notesDoc: initNotesDoc,
      occlusionPrompt:
        editingCard?.type === "flashcard_occlusion"
          ? editingCard.question
          : initialDraft?.frontText || "",
      occlusionImageId:
        editingCard?.type === "flashcard_occlusion"
          ? editingCard.answer.imageId
          : "",
      occlusionMasks:
        editingCard?.type === "flashcard_occlusion"
          ? editingCard.answer.masks
          : [],
      tags: editingCard?.tags ?? initialDraft?.tags ?? [],
    })
  );

  const currentSnapshot = React.useMemo(
    () =>
      JSON.stringify({
        topicId,
        cardType,
        frontDoc,
        backDoc,
        reversible,
        notesDoc,
        occlusionPrompt,
        occlusionImageId,
        occlusionMasks,
        tags,
      }),
    [
      topicId,
      cardType,
      frontDoc,
      backDoc,
      reversible,
      notesDoc,
      occlusionPrompt,
      occlusionImageId,
      occlusionMasks,
      tags,
    ]
  );

  const isDirty = currentSnapshot !== baselineSnapshot;
  useBeforeUnloadWarning(open && isDirty);

  const clozeGroups = React.useMemo(
    () => extractClozeGroupsFromDoc(frontDoc),
    [frontDoc]
  );

  const hasNotesContent = !isRichTextDocEmpty(notesDoc);
  const optionalIndicator = React.useMemo(() => {
    const parts: string[] = [];
    if (hasNotesContent) parts.push("Notes");
    if (tags.length > 0) {
      parts.push(`${tags.length} ${tags.length === 1 ? "tag" : "tags"}`);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [hasNotesContent, tags.length]);

  const requestClose = () => {
    if (saving) return;
    if (isDirty) {
      setDiscardOpen(true);
      return;
    }
    activeEditorCtx?.deactivateEditor(undefined, true);
    onOpenChange(false);
  };

  const insertSuggestedImage = (target: "front" | "back", imageId: string) => {
    const appendToDoc = (prev: RichTextDoc): RichTextDoc => ({
      type: "doc",
      content: [
        ...prev.content,
        {
          type: "studyImage",
          attrs: {
            imageId,
            widthPercent: 100,
            align: "center",
            caption: "",
            alt: "",
          },
        },
      ],
    });
    if (target === "front") {
      if (countImagesInDoc(frontDoc) >= IMAGE_CONTEXT_LIMITS.flashcard_front)
        return;
      setFrontDoc(appendToDoc);
    } else {
      if (countImagesInDoc(backDoc) >= IMAGE_CONTEXT_LIMITS.flashcard_back)
        return;
      setBackDoc(appendToDoc);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const notesPlain = extractPlainTextFromDoc(notesDoc);
    const hasNotes = notesPlain.length > 0 || countImagesInDoc(notesDoc) > 0;

    let payload: unknown;

    if (cardType === "flashcard_basic") {
      const frontPlain =
        extractPlainTextFromDoc(frontDoc) ||
        (countImagesInDoc(frontDoc) > 0 ? "[Image front]" : "");
      const backPlain =
        extractPlainTextFromDoc(backDoc) ||
        (countImagesInDoc(backDoc) > 0 ? "[Image back]" : "");

      payload = {
        topic_id: topicId,
        type: "flashcard_basic",
        question: frontPlain,
        question_json: frontDoc,
        choices: { reversible },
        answer: {
          backText: backPlain,
          backJson: backDoc,
        },
        explanation: hasNotes ? notesPlain || "[Notes]" : null,
        explanation_json: hasNotes ? notesDoc : null,
        tags,
      };
    } else if (cardType === "flashcard_cloze") {
      const frontPlain = extractPlainTextFromDoc(frontDoc);
      payload = {
        topic_id: topicId,
        type: "flashcard_cloze",
        question: frontPlain,
        question_json: frontDoc,
        choices: null,
        answer: { groups: clozeGroups },
        explanation: hasNotes ? notesPlain || "[Notes]" : null,
        explanation_json: hasNotes ? notesDoc : null,
        tags,
      };
    } else {
      payload = {
        topic_id: topicId,
        type: "flashcard_occlusion",
        question:
          occlusionPrompt.trim() || "Identify the occluded diagram regions",
        question_json: null,
        choices: null,
        answer: {
          imageId: occlusionImageId,
          masks: occlusionMasks,
          mode: occlusionMode,
        },
        explanation: hasNotes ? notesPlain || "[Notes]" : null,
        explanation_json: hasNotes ? notesDoc : null,
        tags,
      };
    }

    const validated = flashcardInputSchema.safeParse(payload);
    if (!validated.success) {
      setError(
        validated.error.issues[0]?.message ??
          "Please complete the required flashcard fields."
      );
      return;
    }

    setSaving(true);
    try {
      const res = editingCard
        ? await updateFlashcardAction(editingCard.id, validated.data)
        : await createFlashcardAction(validated.data);

      if (!res.ok) {
        setError(res.error);
        playSound("error");
        notifyError("Unable to save flashcard", res.error);
        return;
      }

      await invalidateCatalogCache(userId);
      await invalidateCachedTopicQuestions(userId, validated.data.topic_id);
      if (editingCard && editingCard.topic_id !== validated.data.topic_id) {
        await invalidateCachedTopicQuestions(userId, editingCard.topic_id);
      }

      playSound("success");
      notifySuccess(editingCard ? "Flashcard updated" : "Flashcard created", {
        description: "Ready to study in Flashcard Studio.",
      });
      activeEditorCtx?.deactivateEditor(undefined, true);
      onOpenChange(false);
      onSaved(editingCard ? editingCard.id : res.data?.id);
    } catch (err) {
      const msg = getFriendlyErrorMessage(
        err,
        "Could not save flashcard. Please check your connection."
      );
      setError(msg);
      playSound("error");
      notifyError("Unable to save", msg);
    } finally {
      setSaving(false);
    }
  };

  const mobileBarVisible = Boolean(isMobile && activeEditorCtx?.activeEditor);
  const mobileOverflowOpen = Boolean(
    mobileBarVisible && activeEditorCtx?.overflowSheetOpen
  );

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
          else onOpenChange(true);
        }}
      >
        <DialogContent
          className={cn(
            "max-w-5xl max-h-[92dvh] overflow-y-auto overflow-x-hidden",
            mobileOverflowOpen
              ? "pb-[52dvh]"
              : mobileBarVisible && "pb-32"
          )}
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-brand-text" aria-hidden="true" />
              {editingCard ? "Edit flashcard" : "Create flashcard"}
            </DialogTitle>
            <DialogDescription className="hidden sm:block">
              Create rich-text Basic, Reversed, Cloze Deletion, or Image Occlusion
              cards. Tap any field to reveal formatting tools.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text"
              >
                {error}
              </div>
            ) : null}

            {/* Primary Edit / Live Preview Switcher */}
            <Tabs
              value={activeTab}
              onValueChange={(v) => {
                const nextTab = v as "edit" | "preview";
                if (nextTab === "preview") {
                  activeEditorCtx?.deactivateEditor(undefined, true);
                }
                setPreviewFlipped(false);
                setPreviewOcclusionRevealed(new Set());
                if (clozeGroups[0]) setPreviewClozeGroup(clozeGroups[0].group);
                setActiveTab(nextTab);
              }}
            >
              <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto">
                <TabsTrigger value="edit">Edit card</TabsTrigger>
                <TabsTrigger value="preview" className="gap-1.5">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview
                </TabsTrigger>
              </TabsList>

              <TabsContent value="edit" className="mt-4 space-y-4">
                {/* Topic + Card Format Row */}
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fc-topic">
                      Topic <span className="text-destructive-text">*</span>
                    </Label>
                    <Select
                      value={topicId}
                      onValueChange={setTopicId}
                      disabled={saving}
                    >
                      <SelectTrigger id="fc-topic">
                        <SelectValue placeholder="Select topic" />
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

                  <div className="space-y-1.5">
                    <Label>Card format</Label>
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-subtle p-1">
                      <button
                        type="button"
                        disabled={saving || Boolean(editingCard)}
                        onClick={() => {
                          activeEditorCtx?.deactivateEditor(undefined, true);
                          setCardType("flashcard_basic");
                        }}
                        className={cn(
                          "flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          cardType === "flashcard_basic"
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <ArrowLeftRight
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Basic</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving || Boolean(editingCard)}
                        onClick={() => {
                          activeEditorCtx?.deactivateEditor(undefined, true);
                          setCardType("flashcard_cloze");
                        }}
                        className={cn(
                          "flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          cardType === "flashcard_cloze"
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <EyeOff
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Cloze</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving || Boolean(editingCard)}
                        onClick={() => {
                          activeEditorCtx?.deactivateEditor(undefined, true);
                          setCardType("flashcard_occlusion");
                        }}
                        className={cn(
                          "flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          cardType === "flashcard_occlusion"
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <ImageIcon
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Occlusion</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* BASIC / REVERSED (Side-by-side on desktop, vertically stacked on mobile) */}
                {cardType === "flashcard_basic" ? (
                  <>
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label>Front (Prompt)</Label>
                          {initialDraft?.suggestedImageIds?.length ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 text-[11px] text-brand-text"
                              onClick={() =>
                                insertSuggestedImage(
                                  "front",
                                  initialDraft.suggestedImageIds![0]!
                                )
                              }
                            >
                              + Reuse reviewer image
                            </Button>
                          ) : null}
                        </div>
                        <LazyRichTextEditor
                          value={frontDoc}
                          onChange={setFrontDoc}
                          context="flashcard_front"
                          variant="compact"
                          editorLabel="Front"
                          toolbarMode="contextual"
                          enableTables={false}
                          enableFindReplace={false}
                          placeholder="Term, question, or diagram..."
                          minHeightClassName="min-h-[116px] sm:min-h-[150px]"
                          ariaLabel="Flashcard front editor"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label>Back (Answer)</Label>
                          {initialDraft?.suggestedImageIds?.length ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 text-[11px] text-brand-text"
                              onClick={() =>
                                insertSuggestedImage(
                                  "back",
                                  initialDraft.suggestedImageIds![0]!
                                )
                              }
                            >
                              + Reuse reviewer image
                            </Button>
                          ) : null}
                        </div>
                        <LazyRichTextEditor
                          value={backDoc}
                          onChange={setBackDoc}
                          context="flashcard_back"
                          variant="compact"
                          editorLabel="Back"
                          toolbarMode="contextual"
                          enableTables={false}
                          enableFindReplace={false}
                          placeholder="Definition or explanation..."
                          minHeightClassName="min-h-[116px] sm:min-h-[150px]"
                          ariaLabel="Flashcard back editor"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          Reversible card
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Study both Front → Back and Back → Front automatically.
                        </p>
                      </div>
                      <Switch
                        checked={reversible}
                        onCheckedChange={setReversible}
                        disabled={saving}
                        aria-label="Enable reversible flashcard"
                      />
                    </div>
                  </>
                ) : null}

                {/* CLOZE DELETION */}
                {cardType === "flashcard_cloze" ? (
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-brand/25 bg-brand-soft/30 px-3.5 py-2.5 text-xs text-foreground">
                      Highlight any word or phrase and tap{" "}
                      <strong className="font-semibold text-brand-text">
                        Cloze
                      </strong>{" "}
                      (or press{" "}
                      <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px]">
                        Ctrl+Shift+C
                      </kbd>
                      ) to hide it.
                    </div>

                    <LazyRichTextEditor
                      value={frontDoc}
                      onChange={setFrontDoc}
                      context="flashcard_front"
                      variant="compact"
                      editorLabel="Cloze text"
                      toolbarMode="contextual"
                      enableCloze={true}
                      enableTables={false}
                      enableFindReplace={false}
                      placeholder="e.g., The mitochondria generates ATP through oxidative phosphorylation."
                      minHeightClassName="min-h-[150px]"
                      ariaLabel="Cloze flashcard editor"
                    />

                    <div className="rounded-2xl border border-border bg-surface-subtle p-3 space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        Detected cloze groups ({clozeGroups.length})
                      </p>
                      {clozeGroups.length === 0 ? (
                        <p className="text-xs text-subtle-foreground">
                          No hidden terms marked yet. Select text above and mark it as Cloze.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {clozeGroups.map((g) => (
                            <Badge key={g.group} variant="brand" className="gap-1.5">
                              <span>c{g.group}:</span>
                              <span className="font-normal">
                                {g.answers.join(", ")}
                              </span>
                              {g.hint ? (
                                <span className="opacity-75">
                                  (hint: {g.hint})
                                </span>
                              ) : null}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}

                {/* IMAGE OCCLUSION */}
                {cardType === "flashcard_occlusion" ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="occ-prompt">Prompt / Title</Label>
                      <Input
                        id="occ-prompt"
                        value={occlusionPrompt}
                        onChange={(e) => setOcclusionPrompt(e.target.value)}
                        placeholder="e.g., Label the chambers and valves of the heart"
                        maxLength={240}
                        disabled={saving}
                      />
                    </div>
                    <ImageOcclusionEditor
                      userId={userId}
                      imageId={occlusionImageId}
                      masks={occlusionMasks}
                      mode={occlusionMode}
                      onChangeImageId={setOcclusionImageId}
                      onChangeMasks={setOcclusionMasks}
                      onChangeMode={setOcclusionMode}
                      suggestedImageIds={initialDraft?.suggestedImageIds}
                    />
                  </div>
                ) : null}

                {/* Progressive Disclosure: Additional Options (Collapsed by default on mobile; expandable on desktop!) */}
                <CollapsibleEditorOptions
                  title="Additional options"
                  contentIndicator={optionalIndicator}
                  defaultOpen={false}
                >
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">
                        Extra study notes / mnemonic
                      </Label>
                      <LazyRichTextEditor
                        value={notesDoc}
                        onChange={setNotesDoc}
                        context="explanation"
                        variant="compact"
                        editorLabel="Extra study notes"
                        toolbarMode="contextual"
                        enableTables={false}
                        enableFindReplace={false}
                        placeholder="Shown after revealing the answer..."
                        minHeightClassName="min-h-[96px]"
                        ariaLabel="Flashcard extra notes editor"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label
                        htmlFor="fc-tags"
                        className="text-xs text-muted-foreground"
                      >
                        Tags (optional, up to 10)
                      </Label>
                      <TagInput
                        id="fc-tags"
                        value={tags}
                        onChange={setTags}
                        disabled={saving}
                        placeholder="e.g., anatomy, high-yield"
                      />
                    </div>
                  </div>
                </CollapsibleEditorOptions>
              </TabsContent>

              {/* Full-Width Responsive Live Preview */}
              <TabsContent value="preview" className="mt-4">
                <div className="rounded-3xl border border-border bg-surface-subtle/60 p-4 sm:p-6 min-h-[260px] flex flex-col justify-between gap-5">
                  {cardType === "flashcard_basic" ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={previewFlipped ? "success" : "brand"}>
                          {previewFlipped ? "Back (Answer)" : "Front (Prompt)"}
                        </Badge>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setPreviewFlipped((f) => !f)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Flip card
                        </Button>
                      </div>
                      <div className="my-auto py-4">
                        <RichTextViewer
                          doc={previewFlipped ? backDoc : frontDoc}
                          interactiveImages={true}
                        />
                      </div>
                      {previewFlipped && hasNotesContent ? (
                        <div className="rounded-2xl border border-border bg-card p-3.5 text-sm">
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Extra study notes
                          </p>
                          <RichTextViewer doc={notesDoc} />
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  {cardType === "flashcard_cloze" ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">
                            Test group:
                          </span>
                          {clozeGroups.map((g) => (
                            <Button
                              key={g.group}
                              type="button"
                              size="sm"
                              variant={
                                previewClozeGroup === g.group
                                  ? "default"
                                  : "outline"
                              }
                              className="h-7 px-2.5 text-xs"
                              onClick={() => {
                                setPreviewClozeGroup(g.group);
                                setPreviewFlipped(false);
                              }}
                            >
                              c{g.group}
                            </Button>
                          ))}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setPreviewFlipped((f) => !f)}
                        >
                          {previewFlipped ? "Hide answer" : "Reveal blank"}
                        </Button>
                      </div>
                      <div className="my-auto py-4">
                        <RichTextViewer
                          doc={frontDoc}
                          clozeMode={previewFlipped ? "revealed" : "hidden"}
                          activeClozeGroup={previewClozeGroup}
                          onRevealCloze={() => setPreviewFlipped(true)}
                          interactiveImages={true}
                        />
                      </div>
                    </>
                  ) : null}

                  {cardType === "flashcard_occlusion" ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground">
                          {occlusionPrompt || "Image occlusion preview"}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setPreviewOcclusionRevealed((prev) =>
                              prev.size === occlusionMasks.length
                                ? new Set()
                                : new Set(occlusionMasks.map((m) => m.id))
                            )
                          }
                        >
                          {previewOcclusionRevealed.size === occlusionMasks.length
                            ? "Hide all masks"
                            : "Reveal all masks"}
                        </Button>
                      </div>
                      {occlusionImageId ? (
                        <ImageOcclusionViewer
                          userId={userId}
                          imageId={occlusionImageId}
                          masks={occlusionMasks}
                          revealedMaskIds={previewOcclusionRevealed}
                          activeMaskId={
                            occlusionMode === "hide_all_guess_one"
                              ? occlusionMasks[0]?.id ?? null
                              : null
                          }
                          onToggleMask={(id) =>
                            setPreviewOcclusionRevealed((prev) => {
                              const next = new Set(prev);
                              if (next.has(id)) next.delete(id);
                              else next.add(id);
                              return next;
                            })
                          }
                        />
                      ) : (
                        <p className="text-xs text-muted-foreground text-center py-8">
                          Select an image in the Edit tab to preview occlusion.
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter className="pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={requestClose}
                className="w-full sm:w-auto min-h-[44px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={saving}
                loadingText={editingCard ? "Saving..." : "Creating..."}
                className="w-full sm:w-auto sm:min-w-[160px] min-h-[46px]"
              >
                {editingCard ? "Save flashcard" : "Create flashcard"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Single Shared Adaptive Mobile Toolbar (renders only on mobile when an editor is active) */}
      <AdaptiveEditorToolbar />

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="warning"
        icon={AlertTriangle}
        title="Discard unsaved flashcard?"
        description="Your flashcard changes have not been saved yet."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onConfirm={() => {
          activeEditorCtx?.deactivateEditor(undefined, true);
          onOpenChange(false);
        }}
      />
    </>
  );
}

export function FlashcardEditorDialog(props: FlashcardEditorDialogProps) {
  return (
    <ActiveEditorProvider>
      <FlashcardEditorDialogInner {...props} />
    </ActiveEditorProvider>
  );
}
