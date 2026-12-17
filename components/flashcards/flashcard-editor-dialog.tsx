"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  Image as ImageIcon,
  RotateCcw,
  X,
} from "lucide-react";
import {
  DiscardIcon,
  FlashcardsIcon,
} from "@/components/icons/folion-icons";
import {
  createFlashcardAction,
  updateFlashcardAction,
} from "@/lib/offline/study-actions";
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
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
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
import { DraftStatusIndicator } from "@/components/editor/editor-action-bar";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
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

const FLASHCARD_TYPES: FlashcardOnlyType[] = [
  "flashcard_basic",
  "flashcard_cloze",
  "flashcard_occlusion",
];

type FlashcardFieldKey = "front" | "back" | "cloze" | "notes";

interface FlashcardLocalDraftPayload {
  topicId: string;
  cardType: FlashcardOnlyType;
  frontDoc: RichTextDoc;
  backDoc: RichTextDoc;
  reversible: boolean;
  notesDoc: RichTextDoc;
  occlusionPrompt: string;
  occlusionImageId: string;
  occlusionMasks: ImageOcclusionMask[];
  occlusionMode: "hide_all_guess_one" | "hide_all_reveal_all";
  tags: string[];
  savedAt: number;
}

function parseFlashcardDraft(raw: unknown): FlashcardLocalDraftPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Partial<FlashcardLocalDraftPayload>;
  const frontDoc = sanitizeRichTextDoc(obj.frontDoc);
  const backDoc = sanitizeRichTextDoc(obj.backDoc);
  const notesDoc = sanitizeRichTextDoc(obj.notesDoc);
  if (!frontDoc || !backDoc || !notesDoc) return null;
  const cardType: FlashcardOnlyType = FLASHCARD_TYPES.includes(
    obj.cardType as FlashcardOnlyType
  )
    ? (obj.cardType as FlashcardOnlyType)
    : "flashcard_basic";
  return {
    topicId: typeof obj.topicId === "string" ? obj.topicId : "",
    cardType,
    frontDoc,
    backDoc,
    reversible: Boolean(obj.reversible),
    notesDoc,
    occlusionPrompt:
      typeof obj.occlusionPrompt === "string" ? obj.occlusionPrompt : "",
    occlusionImageId:
      typeof obj.occlusionImageId === "string" ? obj.occlusionImageId : "",
    occlusionMasks: Array.isArray(obj.occlusionMasks)
      ? obj.occlusionMasks
      : [],
    occlusionMode:
      obj.occlusionMode === "hide_all_reveal_all"
        ? "hide_all_reveal_all"
        : "hide_all_guess_one",
    tags: Array.isArray(obj.tags)
      ? obj.tags.filter((t): t is string => typeof t === "string")
      : [],
    savedAt: typeof obj.savedAt === "number" ? obj.savedAt : Date.now(),
  };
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
  const viewport = useMobileViewport();
  const { isCompactViewport } = viewport;
  const draftKey = buildLocalDraftKey("flashcard", userId, editingCard?.id);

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
  const errorAlertRef = React.useRef<HTMLDivElement>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [fieldDiscardSession, setFieldDiscardSession] =
    React.useState<FieldEditSession<FlashcardFieldKey> | null>(null);
  const fieldSessionRef =
    React.useRef<FieldEditSession<FlashcardFieldKey> | null>(null);

  const [recoverableDraft, setRecoverableDraft] =
    React.useState<FlashcardLocalDraftPayload | null>(() =>
      initialDraft ? null : readLocalDraft(draftKey, parseFlashcardDraft)
    );

  React.useEffect(() => {
    if (error) {
      errorAlertRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [error]);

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

  const [savedDraftSnapshot, setSavedDraftSnapshot] = React.useState<
    string | null
  >(null);
  const [failedDraftSnapshot, setFailedDraftSnapshot] = React.useState<
    string | null
  >(null);

  // Debounced client-side localStorage draft autosave (zero backend writes)
  React.useEffect(() => {
    if (!open || !isDirty) return;
    const hashToSave = currentSnapshot;
    const timer = window.setTimeout(() => {
      const ok = writeLocalDraft<FlashcardLocalDraftPayload>(draftKey, {
        topicId,
        cardType,
        frontDoc,
        backDoc,
        reversible,
        notesDoc,
        occlusionPrompt,
        occlusionImageId,
        occlusionMasks,
        occlusionMode,
        tags,
        savedAt: Date.now(),
      });
      if (ok) {
        setSavedDraftSnapshot(hashToSave);
        setFailedDraftSnapshot(null);
      } else {
        setFailedDraftSnapshot(hashToSave);
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    open,
    isDirty,
    draftKey,
    currentSnapshot,
    topicId,
    cardType,
    frontDoc,
    backDoc,
    reversible,
    notesDoc,
    occlusionPrompt,
    occlusionImageId,
    occlusionMasks,
    occlusionMode,
    tags,
  ]);

  const draftStatus = resolveLocalDraftStatus({
    isDirty,
    currentHash: currentSnapshot,
    savedHash: savedDraftSnapshot,
    failedHash: failedDraftSnapshot,
  });

  const applyRecoveredDraft = () => {
    if (!recoverableDraft) return;
    if (
      recoverableDraft.topicId &&
      topics.some((t) => t.id === recoverableDraft.topicId)
    ) {
      setTopicId(recoverableDraft.topicId);
    }
    if (!editingCard) {
      setCardType(recoverableDraft.cardType);
    }
    setFrontDoc(cloneRichTextDoc(recoverableDraft.frontDoc));
    setBackDoc(cloneRichTextDoc(recoverableDraft.backDoc));
    setReversible(recoverableDraft.reversible);
    setNotesDoc(cloneRichTextDoc(recoverableDraft.notesDoc));
    setOcclusionPrompt(recoverableDraft.occlusionPrompt);
    setOcclusionImageId(recoverableDraft.occlusionImageId);
    setOcclusionMasks(recoverableDraft.occlusionMasks);
    setOcclusionMode(recoverableDraft.occlusionMode);
    setTags(recoverableDraft.tags);
    setRecoverableDraft(null);
    notifySuccess("Local flashcard draft restored");
  };

  const dismissRecoveredDraft = () => {
    clearLocalDraft(draftKey);
    setRecoverableDraft(null);
  };

  const clozeGroups = React.useMemo(
    () => extractClozeGroupsFromDoc(frontDoc),
    [frontDoc]
  );

  const hasFrontContent = !isRichTextDocEmpty(frontDoc);
  const hasBackContent = !isRichTextDocEmpty(backDoc);
  const hasNotesContent = !isRichTextDocEmpty(notesDoc);
  const optionalIndicator = React.useMemo(() => {
    const parts: string[] = [];
    if (hasNotesContent) parts.push("Notes");
    if (tags.length > 0) {
      parts.push(`${tags.length} ${tags.length === 1 ? "tag" : "tags"}`);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [hasNotesContent, tags.length]);

  const beginFieldSession = React.useCallback(
    (
      field: FlashcardFieldKey,
      label: string,
      currentDoc: RichTextDoc,
      preserveHint: string
    ) => {
      if (fieldSessionRef.current?.field === field) return;
      fieldSessionRef.current = createFieldEditSession({
        field,
        label,
        currentDoc,
        preserveHint,
      });
    },
    []
  );

  const getLiveDocForField = React.useCallback(
    (field: FlashcardFieldKey): RichTextDoc => {
      if (field === "front" || field === "cloze") return frontDoc;
      if (field === "back") return backDoc;
      return notesDoc;
    },
    [frontDoc, backDoc, notesDoc]
  );

  const restoreFieldSnapshot = React.useCallback(
    (session: FieldEditSession<FlashcardFieldKey>) => {
      const restored = cloneRichTextDoc(session.snapshot);
      if (session.field === "front" || session.field === "cloze") {
        setFrontDoc(restored);
      } else if (session.field === "back") {
        setBackDoc(restored);
      } else {
        setNotesDoc(restored);
      }
    },
    []
  );

  const activeTiptapRef = React.useRef(activeEditorCtx?.activeEditor?.editor ?? null);
  React.useEffect(() => {
    activeTiptapRef.current = activeEditorCtx?.activeEditor?.editor ?? null;
  }, [activeEditorCtx?.activeEditor?.editor]);

  const setChromeModalOpen = activeEditorCtx?.setChromeModalOpen;
  const setOverflowSheetOpen = activeEditorCtx?.setOverflowSheetOpen;
  const deactivateEditor = activeEditorCtx?.deactivateEditor;

  const commitFieldSession = React.useCallback(() => {
    const activeTiptap = activeTiptapRef.current;
    fieldSessionRef.current = null;
    setFieldDiscardSession(null);
    setChromeModalOpen?.(false);
    setOverflowSheetOpen?.(false);
    activeTiptap?.commands.blur();
    deactivateEditor?.(undefined, true);
  }, [setChromeModalOpen, setOverflowSheetOpen, deactivateEditor]);

  const requestCancelFieldSession = React.useCallback((): "close" | "stay" => {
    const session = fieldSessionRef.current;
    if (!session) {
      commitFieldSession();
      return "close";
    }
    const liveDoc = getLiveDocForField(session.field);
    if (hasFieldSessionChanges(session, liveDoc)) {
      setChromeModalOpen?.(true);
      setFieldDiscardSession(session);
      return "stay";
    }
    commitFieldSession();
    return "close";
  }, [setChromeModalOpen, commitFieldSession, getLiveDocForField]);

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
        return;
      }

      clearLocalDraft(draftKey);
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
    } finally {
      setSaving(false);
    }
  };

  const activeEditorLabel = activeEditorCtx?.activeEditor?.label ?? null;
  const isCompactWriting = Boolean(
    isCompactViewport &&
      activeEditorCtx?.activeEditor &&
      activeTab === "edit" &&
      (cardType !== "flashcard_occlusion" ||
        activeEditorLabel === "Extra study notes")
  );

  // Layer 1: Device/browser Back while parent Flashcard modal is open
  useBackNavigationLayer(open, () => {
    if (discardOpen) {
      setDiscardOpen(false);
      return "stay";
    }
    return requestClose();
  });

  // Layer 2: Device/browser Back while inside an individual compact field editor (Front/Back/Cloze/Notes)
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
    return requestCancelFieldSession();
  });

  const isEditingFront = isCompactWriting && activeEditorLabel === "Front";
  const isEditingBack = isCompactWriting && activeEditorLabel === "Back";
  const isEditingCloze = isCompactWriting && activeEditorLabel === "Cloze text";
  const isEditingExtraNotes =
    isCompactWriting && activeEditorLabel === "Extra study notes";

  const fieldDiscardPrompt = fieldDiscardSession
    ? buildFieldDiscardPrompt(fieldDiscardSession)
    : null;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            if (isCompactWriting) {
              requestCancelFieldSession();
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
              : "max-w-5xl max-h-[92dvh] overflow-y-auto overflow-x-hidden"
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
              requestCancelFieldSession();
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
            <div className="flex items-center justify-between gap-2">
              <DialogTitle
                className={cn(
                  "flex items-center gap-2 min-w-0",
                  isCompactWriting && "truncate text-base"
                )}
              >
                <FlashcardsIcon
                  className="h-5 w-5 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {isCompactWriting && activeEditorLabel
                    ? `Editing ${activeEditorLabel}`
                    : editingCard
                      ? "Edit flashcard"
                      : "Create flashcard"}
                </span>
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
                    onClick={commitFieldSession}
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
                    onClick={() => requestCancelFieldSession()}
                    aria-label={`Cancel editing ${activeEditorLabel ?? "field"}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>
            <DialogDescription className="sr-only">
              {editingCard ? "Edit your flashcard." : "Create a new flashcard."}
            </DialogDescription>
          </DialogHeader>

          <OfflineEditNotice />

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
                    onClick={applyRecoveredDraft}
                  >
                    Restore draft
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={dismissRecoveredDraft}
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
                  "scroll-mt-20 rounded-xl border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text",
                  isCompactWriting && "mx-3 mt-2 shrink-0 py-2 text-xs"
                )}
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
                  fieldSessionRef.current = null;
                  activeEditorCtx?.deactivateEditor(undefined, true);
                }
                setPreviewFlipped(false);
                setPreviewOcclusionRevealed(new Set());
                if (clozeGroups[0]) setPreviewClozeGroup(clozeGroups[0].group);
                setActiveTab(nextTab);
              }}
              className={cn(isCompactWriting && "flex min-h-0 flex-1 flex-col")}
            >
              {!isCompactWriting ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                  <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto p-1">
                    <TabsTrigger
                      value="edit"
                      className="h-8 px-3.5 py-0 text-xs sm:text-sm"
                    >
                      Edit card
                    </TabsTrigger>
                    <TabsTrigger
                      value="preview"
                      className="h-8 gap-1.5 px-3.5 py-0 text-xs sm:text-sm"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </TabsTrigger>
                  </TabsList>
                  <DraftStatusIndicator status={draftStatus} />
                </div>
              ) : null}

              <TabsContent
                value="edit"
                className={cn(
                  isCompactWriting
                    ? "mt-0 flex min-h-0 flex-1 flex-col px-3 pt-2.5 pb-2"
                    : "mt-1.5 space-y-3.5"
                )}
              >
                {/* Topic + Card Format Row */}
                <div
                  className={cn(
                    "grid grid-cols-1 gap-3.5 md:grid-cols-2",
                    isCompactWriting && "hidden"
                  )}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="fc-topic">
                      Topic <span className="text-destructive-text">*</span>
                    </Label>
                    <Select
                      value={topicId}
                      onValueChange={setTopicId}
                      disabled={saving}
                    >
                      <SelectTrigger id="fc-topic" className="h-12 rounded-xl">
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
                    <div className="grid h-12 grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-subtle p-1">
                      <button
                        type="button"
                        disabled={saving || Boolean(editingCard)}
                        onClick={() => {
                          fieldSessionRef.current = null;
                          activeEditorCtx?.deactivateEditor(undefined, true);
                          setCardType("flashcard_basic");
                        }}
                        className={cn(
                          "flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer",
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
                          fieldSessionRef.current = null;
                          activeEditorCtx?.deactivateEditor(undefined, true);
                          setCardType("flashcard_cloze");
                        }}
                        className={cn(
                          "flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer",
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
                          fieldSessionRef.current = null;
                          activeEditorCtx?.deactivateEditor(undefined, true);
                          setCardType("flashcard_occlusion");
                        }}
                        className={cn(
                          "flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer",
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
                    <div
                      className={cn(
                        isCompactWriting
                          ? isEditingExtraNotes
                            ? "hidden"
                            : "flex min-h-0 flex-1 flex-col"
                          : "grid grid-cols-1 gap-4 lg:grid-cols-2"
                      )}
                    >
                      <div
                        className={cn(
                          isCompactWriting
                            ? isEditingFront
                              ? "flex min-h-0 flex-1 flex-col"
                              : "hidden"
                            : "space-y-1.5"
                        )}
                      >
                        <div
                          className={cn(
                            "flex items-center justify-between gap-2",
                            isCompactWriting && "hidden"
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <Label>Front (Prompt)</Label>
                            {isDirty && hasFrontContent ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success-text">
                                <CheckCircle2
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Retained in draft
                              </span>
                            ) : null}
                          </div>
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
                          fillHeight={isEditingFront}
                          stayActiveOnBlur={isCompactViewport}
                          onFocusEditor={() =>
                            beginFieldSession(
                              "front",
                              "Front",
                              frontDoc,
                              "Your Back content and other flashcard details will be kept."
                            )
                          }
                          activeStatusLabel={
                            isEditingFront ? "Editing Front (Prompt)" : undefined
                          }
                          placeholder="Term, question, or diagram..."
                          minHeightClassName={
                            isEditingFront
                              ? "min-h-full"
                              : "min-h-[116px] sm:min-h-[150px]"
                          }
                          ariaLabel="Flashcard front editor"
                        />
                      </div>

                      <div
                        className={cn(
                          isCompactWriting
                            ? isEditingBack
                              ? "flex min-h-0 flex-1 flex-col"
                              : "hidden"
                            : "space-y-1.5"
                        )}
                      >
                        <div
                          className={cn(
                            "flex items-center justify-between gap-2",
                            isCompactWriting && "hidden"
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <Label>Back (Answer)</Label>
                            {isDirty && hasBackContent ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success-text">
                                <CheckCircle2
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Retained in draft
                              </span>
                            ) : null}
                          </div>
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
                          fillHeight={isEditingBack}
                          stayActiveOnBlur={isCompactViewport}
                          onFocusEditor={() =>
                            beginFieldSession(
                              "back",
                              "Back",
                              backDoc,
                              "Your Front content and other flashcard details will be kept."
                            )
                          }
                          activeStatusLabel={
                            isEditingBack ? "Editing Back (Answer)" : undefined
                          }
                          placeholder="Definition or explanation..."
                          minHeightClassName={
                            isEditingBack
                              ? "min-h-full"
                              : "min-h-[116px] sm:min-h-[150px]"
                          }
                          ariaLabel="Flashcard back editor"
                        />
                      </div>
                    </div>

                    <div
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle px-3.5 py-2.5",
                        isCompactWriting && "hidden"
                      )}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          Reversible card
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Study Front → Back and Back → Front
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
                  <div
                    className={cn(
                      isCompactWriting
                        ? isEditingCloze
                          ? "flex min-h-0 flex-1 flex-col"
                          : "hidden"
                        : "space-y-3"
                    )}
                  >
                    <div
                      className={cn(
                        "rounded-xl border border-brand/25 bg-brand-soft/30 px-3 py-2 text-xs text-foreground",
                        isCompactWriting && "hidden"
                      )}
                    >
                      Select text and tap{" "}
                      <strong className="font-semibold text-brand-text">
                        Cloze
                      </strong>{" "}
                      to hide it.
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
                      fillHeight={isEditingCloze}
                      stayActiveOnBlur={isCompactViewport}
                      onFocusEditor={() =>
                        beginFieldSession(
                          "cloze",
                          "Cloze text",
                          frontDoc,
                          "Your topic, tags, and other flashcard details will be kept."
                        )
                      }
                      activeStatusLabel={
                        isEditingCloze
                          ? clozeGroups.length > 0
                            ? `Editing Cloze text · ${clozeGroups.length} ${clozeGroups.length === 1 ? "group" : "groups"} (${clozeGroups.map((g) => `c${g.group}`).join(", ")})`
                            : "Editing Cloze text · Select text to create Cloze"
                          : undefined
                      }
                      placeholder="e.g., The mitochondria generates ATP through oxidative phosphorylation."
                      minHeightClassName={
                        isEditingCloze ? "min-h-full" : "min-h-[150px]"
                      }
                      ariaLabel="Cloze flashcard editor"
                    />

                    <div
                      className={cn(
                        "rounded-2xl border border-border bg-surface-subtle p-3 space-y-2",
                        isCompactWriting && "hidden"
                      )}
                    >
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
                  <div className={cn("space-y-3", isCompactWriting && "hidden")}>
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

                {/* Progressive Disclosure: Additional Options */}
                <CollapsibleEditorOptions
                  title="Additional options"
                  contentIndicator={optionalIndicator}
                  defaultOpen={false}
                  focusPassthrough={isEditingExtraNotes}
                  className={cn(
                    isCompactWriting && !isEditingExtraNotes && "hidden"
                  )}
                >
                  <div
                    className={cn(
                      isEditingExtraNotes
                        ? "flex min-h-0 flex-1 flex-col"
                        : "grid grid-cols-1 gap-4 lg:grid-cols-2"
                    )}
                  >
                    <div
                      className={cn(
                        isEditingExtraNotes
                          ? "flex min-h-0 flex-1 flex-col"
                          : "space-y-1.5"
                      )}
                    >
                      <Label
                        className={cn(
                          "text-xs text-muted-foreground",
                          isEditingExtraNotes && "hidden"
                        )}
                      >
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
                        fillHeight={isEditingExtraNotes}
                        stayActiveOnBlur={isCompactViewport}
                        onFocusEditor={() =>
                          beginFieldSession(
                            "notes",
                            "Extra study notes",
                            notesDoc,
                            "Your card content and other flashcard details will be kept."
                          )
                        }
                        activeStatusLabel={
                          isEditingExtraNotes
                            ? "Editing Extra study notes"
                            : undefined
                        }
                        placeholder="Shown after revealing the answer..."
                        minHeightClassName={
                          isEditingExtraNotes ? "min-h-full" : "min-h-[96px]"
                        }
                        ariaLabel="Flashcard extra notes editor"
                      />
                    </div>

                    <div
                      className={cn(
                        "space-y-1.5",
                        isEditingExtraNotes && "hidden"
                      )}
                    >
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
              <TabsContent value="preview" className="mt-2">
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
                      <div className="folio-flip-scene my-auto py-4">
                        <div
                          className="folio-flip-inner"
                          data-flipped={previewFlipped ? "true" : "false"}
                        >
                          <div
                            aria-hidden={previewFlipped}
                            className={cn(
                              "folio-flip-face folio-flip-face-front flex flex-col justify-center",
                              previewFlipped && "pointer-events-none"
                            )}
                          >
                            <RichTextViewer
                              doc={frontDoc}
                              interactiveImages={true}
                            />
                          </div>
                          <div
                            aria-hidden={!previewFlipped}
                            className={cn(
                              "folio-flip-face folio-flip-face-back flex flex-col justify-center space-y-4",
                              !previewFlipped && "pointer-events-none"
                            )}
                          >
                            <RichTextViewer
                              doc={backDoc}
                              interactiveImages={true}
                            />
                            {previewFlipped && hasNotesContent ? (
                              <div className="folio-panel-reveal rounded-2xl border border-border bg-card p-3.5 text-sm">
                                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                  Extra study notes
                                </p>
                                <RichTextViewer doc={notesDoc} />
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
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

            {!isCompactWriting ? (
              <div className="border-t border-border/75 pt-3.5">
                <ModalActionFooter>
                  <Button
                    type="button"
                    variant="cancel"
                    disabled={saving}
                    onClick={requestClose}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={saving}
                    loadingText={editingCard ? "Saving..." : "Creating..."}
                    disabled={saving}
                  >
                    {editingCard ? "Save flashcard" : "Create flashcard"}
                  </Button>
                </ModalActionFooter>
              </div>
            ) : null}
          </form>

          {/* Single Shared Docked Mobile / Tablet / iPad Toolbar */}
          {activeTab === "edit" &&
          (cardType !== "flashcard_occlusion" || isEditingExtraNotes) ? (
            <AdaptiveEditorToolbar mode="docked" />
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Nested Field Discard Confirmation (strictly scoped to active field — preserves parent draft!) */}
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
        title={fieldDiscardPrompt?.title ?? "Discard field changes?"}
        description={
          fieldDiscardPrompt?.description ??
          "Your other flashcard fields will be kept."
        }
        cancelLabel={fieldDiscardPrompt?.cancelLabel ?? "Keep editing"}
        confirmLabel={fieldDiscardPrompt?.confirmLabel ?? "Discard changes"}
        onConfirm={() => {
          if (fieldDiscardSession) {
            restoreFieldSnapshot(fieldDiscardSession);
          }
          commitFieldSession();
        }}
      />

      {/* Parent Flashcard Discard Confirmation (shown ONLY when abandoning the entire flashcard draft) */}
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="destructive"
        icon={DiscardIcon}
        title="Discard unsaved flashcard?"
        description="Your flashcard changes have not been saved yet. Discarding will close the editor and clear this local draft."
        cancelLabel="Keep editing"
        confirmLabel="Discard flashcard"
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

export function FlashcardEditorDialog(props: FlashcardEditorDialogProps) {
  return (
    <ActiveEditorProvider>
      <FlashcardEditorDialogInner {...props} />
    </ActiveEditorProvider>
  );
}
