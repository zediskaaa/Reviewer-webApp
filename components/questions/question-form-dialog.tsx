"use client";

import * as React from "react";
import { Check, History, Plus, Sparkles, Trash2, X } from "lucide-react";
import { DiscardIcon } from "@/components/icons/folion-icons";
import {
  QUESTION_TYPES,
  SELECTABLE_QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type QuestionRecord,
  type QuestionType,
  type RichTextDoc,
} from "@/types/database";
import {
  EMPTY_RICH_TEXT_DOC,
  countImagesInDoc,
  extractPlainTextFromDoc,
  plainTextToRichTextDoc,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import { LazyRichTextEditor } from "@/components/editor/lazy-rich-text-editor";
import { TagInput } from "@/components/ui/tag-input";
import {
  createQuestionAction,
  updateQuestionAction,
} from "@/lib/offline/study-actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { questionInputSchema } from "@/lib/validation/schemas";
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
import {
  DraftStatusIndicator,
  EditorActionBar,
} from "@/components/editor/editor-action-bar";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

interface QuestionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  subjects: SubjectOption[];
  topics: TopicOption[];
  defaultTopicId: string;
  editingQuestion: QuestionRecord | null;
  onSaved: () => void;
}

const DEFAULT_MC_CHOICES = [
  { id: "a", text: "" },
  { id: "b", text: "" },
  { id: "c", text: "" },
  { id: "d", text: "" },
];

type QuestionFieldKey = "question" | "explanation";

interface QuestionLocalDraftPayload {
  topicId: string;
  type: QuestionType;
  useRichMode: boolean;
  questionText: string;
  explanation: string;
  questionDoc: RichTextDoc;
  explanationDoc: RichTextDoc;
  tags: string[];
  mcChoices: Array<{ id: string; text: string }>;
  mcCorrectId: string;
  idAnswersText: string;
  idCaseSensitive: boolean;
  tfCorrect: boolean;
  mtfUnderlined: string;
  mtfIsTrue: boolean;
  mtfCorrectionsText: string;
  mtfCaseSensitive: boolean;
  enumOrdered: boolean;
  enumCaseSensitive: boolean;
  enumRows: string[];
  matchPrompts: Array<{ id: string; text: string }>;
  matchOptions: Array<{ id: string; text: string }>;
  matchPairs: Record<string, string>;
  savedAt: number;
}

function parseQuestionDraft(raw: unknown): QuestionLocalDraftPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Partial<QuestionLocalDraftPayload>;
  const questionDoc = sanitizeRichTextDoc(obj.questionDoc);
  const explanationDoc = sanitizeRichTextDoc(obj.explanationDoc);
  if (!questionDoc || !explanationDoc) return null;
  const type: QuestionType = QUESTION_TYPES.includes(obj.type as QuestionType)
    ? (obj.type as QuestionType)
    : "multiple_choice";
  return {
    topicId: typeof obj.topicId === "string" ? obj.topicId : "",
    type,
    useRichMode: obj.useRichMode !== false,
    questionText: typeof obj.questionText === "string" ? obj.questionText : "",
    explanation: typeof obj.explanation === "string" ? obj.explanation : "",
    questionDoc,
    explanationDoc,
    tags: Array.isArray(obj.tags)
      ? obj.tags.filter((t): t is string => typeof t === "string")
      : [],
    mcChoices:
      Array.isArray(obj.mcChoices) && obj.mcChoices.length >= 2
        ? obj.mcChoices
        : DEFAULT_MC_CHOICES.map((c) => ({ ...c })),
    mcCorrectId: typeof obj.mcCorrectId === "string" ? obj.mcCorrectId : "a",
    idAnswersText:
      typeof obj.idAnswersText === "string" ? obj.idAnswersText : "",
    idCaseSensitive: Boolean(obj.idCaseSensitive),
    tfCorrect: obj.tfCorrect !== false,
    mtfUnderlined:
      typeof obj.mtfUnderlined === "string" ? obj.mtfUnderlined : "",
    mtfIsTrue: Boolean(obj.mtfIsTrue),
    mtfCorrectionsText:
      typeof obj.mtfCorrectionsText === "string" ? obj.mtfCorrectionsText : "",
    mtfCaseSensitive: Boolean(obj.mtfCaseSensitive),
    enumOrdered: Boolean(obj.enumOrdered),
    enumCaseSensitive: Boolean(obj.enumCaseSensitive),
    enumRows:
      Array.isArray(obj.enumRows) && obj.enumRows.length >= 2
        ? obj.enumRows
        : ["", ""],
    matchPrompts:
      Array.isArray(obj.matchPrompts) && obj.matchPrompts.length >= 2
        ? obj.matchPrompts
        : [
            { id: "p1", text: "" },
            { id: "p2", text: "" },
          ],
    matchOptions:
      Array.isArray(obj.matchOptions) && obj.matchOptions.length >= 2
        ? obj.matchOptions
        : [
            { id: "o1", text: "" },
            { id: "o2", text: "" },
          ],
    matchPairs:
      obj.matchPairs && typeof obj.matchPairs === "object"
        ? obj.matchPairs
        : { p1: "o1", p2: "o2" },
    savedAt: typeof obj.savedAt === "number" ? obj.savedAt : Date.now(),
  };
}

function QuestionFormDialogInner({
  open,
  onOpenChange,
  userId,
  subjects,
  topics,
  defaultTopicId,
  editingQuestion,
  onSaved,
}: QuestionFormDialogProps) {
  const activeEditorCtx = useOptionalActiveEditor();
  const viewport = useMobileViewport();
  const { isCompactViewport } = viewport;
  const draftKey = buildLocalDraftKey("question", userId, editingQuestion?.id);
  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const [topicId, setTopicId] = React.useState(
    editingQuestion?.topic_id ?? defaultTopicId
  );
  const [type, setType] = React.useState<QuestionType>(
    editingQuestion?.type ?? "multiple_choice"
  );
  const [questionText, setQuestionText] = React.useState(
    editingQuestion?.question ?? ""
  );
  const [explanation, setExplanation] = React.useState(
    editingQuestion?.explanation ?? ""
  );
  const [useRichMode, setUseRichMode] = React.useState<boolean>(true);
  const [questionDoc, setQuestionDoc] = React.useState<RichTextDoc>(() =>
    editingQuestion?.question_json
      ? sanitizeRichTextDoc(editingQuestion.question_json) ?? EMPTY_RICH_TEXT_DOC
      : editingQuestion?.question
        ? plainTextToRichTextDoc(editingQuestion.question)
        : EMPTY_RICH_TEXT_DOC
  );
  const [explanationDoc, setExplanationDoc] = React.useState<RichTextDoc>(() =>
    editingQuestion?.explanation_json
      ? sanitizeRichTextDoc(editingQuestion.explanation_json) ?? EMPTY_RICH_TEXT_DOC
      : editingQuestion?.explanation
        ? plainTextToRichTextDoc(editingQuestion.explanation)
        : EMPTY_RICH_TEXT_DOC
  );
  const [tags, setTags] = React.useState<string[]>(editingQuestion?.tags ?? []);

  const [mcChoices, setMcChoices] = React.useState(() =>
    editingQuestion?.type === "multiple_choice"
      ? editingQuestion.choices.map((c) => ({ ...c }))
      : DEFAULT_MC_CHOICES.map((c) => ({ ...c }))
  );
  const [mcCorrectId, setMcCorrectId] = React.useState(() =>
    editingQuestion?.type === "multiple_choice"
      ? editingQuestion.answer.correctChoiceId
      : "a"
  );

  const [idAnswersText, setIdAnswersText] = React.useState(() =>
    editingQuestion?.type === "identification"
      ? editingQuestion.answer.acceptedAnswers.join("\n")
      : ""
  );
  const [idCaseSensitive, setIdCaseSensitive] = React.useState(() =>
    editingQuestion?.type === "identification"
      ? Boolean(editingQuestion.answer.caseSensitive)
      : false
  );

  const [tfCorrect, setTfCorrect] = React.useState(() =>
    editingQuestion?.type === "true_or_false"
      ? editingQuestion.answer.correct
      : true
  );

  const [mtfUnderlined, setMtfUnderlined] = React.useState(() =>
    editingQuestion?.type === "modified_true_or_false"
      ? editingQuestion.choices?.underlinedTerm ?? ""
      : ""
  );
  const [mtfIsTrue, setMtfIsTrue] = React.useState(() =>
    editingQuestion?.type === "modified_true_or_false"
      ? editingQuestion.answer.isTrue
      : false
  );
  const [mtfCorrectionsText, setMtfCorrectionsText] = React.useState(() =>
    editingQuestion?.type === "modified_true_or_false"
      ? (editingQuestion.answer.acceptedCorrections ?? []).join("\n")
      : ""
  );
  const [mtfCaseSensitive, setMtfCaseSensitive] = React.useState(() =>
    editingQuestion?.type === "modified_true_or_false"
      ? Boolean(editingQuestion.answer.caseSensitive)
      : false
  );

  const [enumOrdered, setEnumOrdered] = React.useState(() =>
    editingQuestion?.type === "enumeration"
      ? editingQuestion.answer.ordered
      : false
  );
  const [enumCaseSensitive, setEnumCaseSensitive] = React.useState(() =>
    editingQuestion?.type === "enumeration"
      ? Boolean(editingQuestion.answer.caseSensitive)
      : false
  );
  const [enumRows, setEnumRows] = React.useState<string[]>(() =>
    editingQuestion?.type === "enumeration"
      ? editingQuestion.answer.items.map((item) => item.accepted.join(" | "))
      : ["", ""]
  );

  const [matchPrompts, setMatchPrompts] = React.useState(() =>
    editingQuestion?.type === "matching"
      ? editingQuestion.choices.prompts.map((p) => ({ ...p }))
      : [
          { id: "p1", text: "" },
          { id: "p2", text: "" },
        ]
  );
  const [matchOptions, setMatchOptions] = React.useState(() =>
    editingQuestion?.type === "matching"
      ? editingQuestion.choices.options.map((o) => ({ ...o }))
      : [
          { id: "o1", text: "" },
          { id: "o2", text: "" },
        ]
  );
  const [matchPairs, setMatchPairs] = React.useState<Record<string, string>>(() =>
    editingQuestion?.type === "matching"
      ? { ...editingQuestion.answer.pairs }
      : { p1: "o1", p2: "o2" }
  );

  const [error, setError] = React.useState<string | null>(null);
  const errorAlertRef = React.useRef<HTMLDivElement>(null);
  const [saving, setSaving] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [fieldDiscardSession, setFieldDiscardSession] =
    React.useState<FieldEditSession<QuestionFieldKey> | null>(null);
  const fieldSessionRef =
    React.useRef<FieldEditSession<QuestionFieldKey> | null>(null);
  const [recoverableDraft, setRecoverableDraft] =
    React.useState<QuestionLocalDraftPayload | null>(() =>
      readLocalDraft(draftKey, parseQuestionDraft)
    );

  React.useEffect(() => {
    if (error) {
      errorAlertRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [error]);

  const currentSnapshot = React.useMemo(
    () =>
      JSON.stringify({
        topicId,
        type,
        questionText,
        explanation,
        useRichMode,
        questionDoc,
        explanationDoc,
        tags,
        mcChoices,
        mcCorrectId,
        idAnswersText,
        idCaseSensitive,
        tfCorrect,
        mtfUnderlined,
        mtfIsTrue,
        mtfCorrectionsText,
        mtfCaseSensitive,
        enumOrdered,
        enumCaseSensitive,
        enumRows,
        matchPrompts,
        matchOptions,
        matchPairs,
      }),
    [
      topicId,
      type,
      questionText,
      explanation,
      useRichMode,
      questionDoc,
      explanationDoc,
      tags,
      mcChoices,
      mcCorrectId,
      idAnswersText,
      idCaseSensitive,
      tfCorrect,
      mtfUnderlined,
      mtfIsTrue,
      mtfCorrectionsText,
      mtfCaseSensitive,
      enumOrdered,
      enumCaseSensitive,
      enumRows,
      matchPrompts,
      matchOptions,
      matchPairs,
    ]
  );

  const [initialSnapshot] = React.useState(currentSnapshot);
  const isDirty = currentSnapshot !== initialSnapshot;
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
      const ok = writeLocalDraft<QuestionLocalDraftPayload>(draftKey, {
        topicId,
        type,
        useRichMode,
        questionText,
        explanation,
        questionDoc,
        explanationDoc,
        tags,
        mcChoices,
        mcCorrectId,
        idAnswersText,
        idCaseSensitive,
        tfCorrect,
        mtfUnderlined,
        mtfIsTrue,
        mtfCorrectionsText,
        mtfCaseSensitive,
        enumOrdered,
        enumCaseSensitive,
        enumRows,
        matchPrompts,
        matchOptions,
        matchPairs,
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
    type,
    useRichMode,
    questionText,
    explanation,
    questionDoc,
    explanationDoc,
    tags,
    mcChoices,
    mcCorrectId,
    idAnswersText,
    idCaseSensitive,
    tfCorrect,
    mtfUnderlined,
    mtfIsTrue,
    mtfCorrectionsText,
    mtfCaseSensitive,
    enumOrdered,
    enumCaseSensitive,
    enumRows,
    matchPrompts,
    matchOptions,
    matchPairs,
  ]);

  const draftStatus = resolveLocalDraftStatus({
    isDirty,
    currentHash: currentSnapshot,
    savedHash: savedDraftSnapshot,
    failedHash: failedDraftSnapshot,
  });

  const handleSetRichMode = (nextRich: boolean) => {
    if (nextRich === useRichMode) return;
    fieldSessionRef.current = null;
    activeEditorCtx?.deactivateEditor(undefined, true);
    if (nextRich) {
      setQuestionDoc(plainTextToRichTextDoc(questionText));
      setExplanationDoc(plainTextToRichTextDoc(explanation));
    } else {
      setQuestionText(extractPlainTextFromDoc(questionDoc));
      setExplanation(extractPlainTextFromDoc(explanationDoc));
    }
    setUseRichMode(nextRich);
  };

  const applyRecoveredDraft = () => {
    if (!recoverableDraft) return;
    if (
      recoverableDraft.topicId &&
      topics.some((t) => t.id === recoverableDraft.topicId)
    ) {
      setTopicId(recoverableDraft.topicId);
    }
    setType(recoverableDraft.type);
    setUseRichMode(recoverableDraft.useRichMode);
    setQuestionText(recoverableDraft.questionText);
    setExplanation(recoverableDraft.explanation);
    setQuestionDoc(cloneRichTextDoc(recoverableDraft.questionDoc));
    setExplanationDoc(cloneRichTextDoc(recoverableDraft.explanationDoc));
    setTags(recoverableDraft.tags);
    setMcChoices(recoverableDraft.mcChoices);
    setMcCorrectId(recoverableDraft.mcCorrectId);
    setIdAnswersText(recoverableDraft.idAnswersText);
    setIdCaseSensitive(recoverableDraft.idCaseSensitive);
    setTfCorrect(recoverableDraft.tfCorrect);
    setMtfUnderlined(recoverableDraft.mtfUnderlined);
    setMtfIsTrue(recoverableDraft.mtfIsTrue);
    setMtfCorrectionsText(recoverableDraft.mtfCorrectionsText);
    setMtfCaseSensitive(recoverableDraft.mtfCaseSensitive);
    setEnumOrdered(recoverableDraft.enumOrdered);
    setEnumCaseSensitive(recoverableDraft.enumCaseSensitive);
    setEnumRows(recoverableDraft.enumRows);
    setMatchPrompts(recoverableDraft.matchPrompts);
    setMatchOptions(recoverableDraft.matchOptions);
    setMatchPairs(recoverableDraft.matchPairs);
    setRecoverableDraft(null);
    notifySuccess("Local question draft restored");
  };

  const dismissRecoveredDraft = () => {
    clearLocalDraft(draftKey);
    setRecoverableDraft(null);
  };

  const beginFieldSession = React.useCallback(
    (
      field: QuestionFieldKey,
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
    const liveDoc =
      session.field === "question" ? questionDoc : explanationDoc;
    if (hasFieldSessionChanges(session, liveDoc)) {
      setChromeModalOpen?.(true);
      setFieldDiscardSession(session);
      return "stay";
    }
    commitFieldSession();
    return "close";
  }, [setChromeModalOpen, commitFieldSession, questionDoc, explanationDoc]);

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

  const buildPayload = () => {
    const derivedQuestionText = useRichMode
      ? extractPlainTextFromDoc(questionDoc) ||
        (countImagesInDoc(questionDoc) > 0 ? "[Visual question]" : "")
      : questionText;
    const derivedExplanationText = useRichMode
      ? extractPlainTextFromDoc(explanationDoc) ||
        (countImagesInDoc(explanationDoc) > 0 ? "[Visual explanation]" : "")
      : explanation;
    const hasExplanationContent =
      derivedExplanationText.trim().length > 0 ||
      (useRichMode && countImagesInDoc(explanationDoc) > 0);

    const common = {
      topic_id: topicId,
      question: derivedQuestionText,
      question_json: useRichMode ? questionDoc : null,
      explanation: hasExplanationContent ? derivedExplanationText : null,
      explanation_json:
        useRichMode && hasExplanationContent ? explanationDoc : null,
      tags,
    };

    switch (type) {
      case "multiple_choice":
        return {
          ...common,
          type,
          choices: mcChoices,
          answer: { correctChoiceId: mcCorrectId },
        };
      case "identification":
        return {
          ...common,
          type,
          choices: null,
          answer: {
            acceptedAnswers: idAnswersText
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean),
            caseSensitive: idCaseSensitive,
          },
        };
      case "true_or_false":
        return {
          ...common,
          type,
          choices: null,
          answer: { correct: tfCorrect },
        };
      case "modified_true_or_false":
        return {
          ...common,
          type,
          choices: mtfUnderlined.trim()
            ? { underlinedTerm: mtfUnderlined.trim() }
            : null,
          answer: {
            isTrue: mtfIsTrue,
            acceptedCorrections: mtfIsTrue
              ? undefined
              : mtfCorrectionsText
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean),
            caseSensitive: mtfCaseSensitive,
          },
        };
      case "enumeration":
        return {
          ...common,
          type,
          choices: null,
          answer: {
            ordered: enumOrdered,
            caseSensitive: enumCaseSensitive,
            items: enumRows
              .map((line) => ({
                accepted: line
                  .split("|")
                  .map((s) => s.trim())
                  .filter(Boolean),
              }))
              .filter((item) => item.accepted.length > 0),
          },
        };
      case "matching":
        return {
          ...common,
          type,
          choices: { prompts: matchPrompts, options: matchOptions },
          answer: { pairs: matchPairs },
        };
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const validated = questionInputSchema.safeParse(buildPayload());
    if (!validated.success) {
      const issue = validated.error.issues[0];
      setError(
        issue
          ? `${issue.path.join(".") || "form"}: ${issue.message}`
          : "Invalid question fields."
      );
      return;
    }

    setSaving(true);
    try {
      const res = editingQuestion
        ? await updateQuestionAction(editingQuestion.id, validated.data)
        : await createQuestionAction(validated.data);

      if (!res.ok) {
        setError(res.error);
        playSound("error");
        return;
      }

      clearLocalDraft(draftKey);
      await invalidateCatalogCache(userId);
      await invalidateCachedTopicQuestions(userId, validated.data.topic_id);
      if (editingQuestion && editingQuestion.topic_id !== validated.data.topic_id) {
        await invalidateCachedTopicQuestions(userId, editingQuestion.topic_id);
      }

      playSound("success");
      notifySuccess(editingQuestion ? "Question updated" : "Question added", {
        description: "Your question bank has been updated.",
      });
      activeEditorCtx?.deactivateEditor(undefined, true);
      onOpenChange(false);
      onSaved();
    } catch (err) {
      const msg = getFriendlyErrorMessage(
        err,
        "Connection interrupted. Check your network and try again."
      );
      setError(msg);
      playSound("error");
    } finally {
      setSaving(false);
    }
  };

  const activeEditorLabel = activeEditorCtx?.activeEditor?.label ?? null;
  const isCompactWriting = Boolean(
    isCompactViewport && useRichMode && activeEditorCtx?.activeEditor
  );

  // Layer 1: Device/browser Back while parent Question modal is open
  useBackNavigationLayer(open, () => {
    if (discardOpen) {
      setDiscardOpen(false);
      return "stay";
    }
    return requestClose();
  });

  // Layer 2: Device/browser Back while editing Question or Explanation field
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

  const isEditingQuestion =
    isCompactWriting && activeEditorLabel === "Question";
  const isEditingExplanation =
    isCompactWriting && activeEditorLabel === "Explanation";

  const fieldDiscardPrompt = fieldDiscardSession
    ? buildFieldDiscardPrompt(fieldDiscardSession)
    : null;

  const questionOptionsIndicator = React.useMemo(() => {
    const parts: string[] = [];
    const hasExp = useRichMode
      ? extractPlainTextFromDoc(explanationDoc).length > 0 ||
        countImagesInDoc(explanationDoc) > 0
      : explanation.trim().length > 0;
    if (hasExp) parts.push("Explanation");
    if (tags.length > 0) {
      parts.push(`${tags.length} ${tags.length === 1 ? "tag" : "tags"}`);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [useRichMode, explanationDoc, explanation, tags.length]);

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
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
              : "max-w-2xl"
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
              className={cn(isCompactWriting && "truncate text-base")}
            >
              {isCompactWriting && activeEditorLabel
                ? `Editing ${activeEditorLabel}`
                : editingQuestion
                  ? "Edit question"
                  : "Add question"}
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
            {editingQuestion ? "Edit this question." : "Add a new question."}
          </DialogDescription>
        </DialogHeader>

        <OfflineEditNotice />

        <form
          onSubmit={handleSubmit}
          className={cn(
            isCompactWriting
              ? "flex min-h-0 flex-1 flex-col overflow-hidden px-3 pt-2.5 pb-2"
              : "space-y-3.5"
          )}
        >
          <EditorActionBar
            hidden={isCompactWriting}
            left={
              <div
                role="group"
                aria-label="Question editor formatting mode"
                className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto items-center gap-1 rounded-full border border-border bg-surface-subtle p-1"
              >
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={useRichMode}
                  onClick={() => handleSetRichMode(true)}
                  className={cn(
                    "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    useRichMode
                      ? "bg-card text-foreground border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Rich text
                </button>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={!useRichMode}
                  onClick={() => handleSetRichMode(false)}
                  className={cn(
                    "inline-flex h-8 items-center justify-center whitespace-nowrap rounded-full px-3.5 text-xs sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    !useRichMode
                      ? "bg-card text-foreground border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Plain text
                </button>
              </div>
            }
            center={<DraftStatusIndicator status={draftStatus} />}
            onCancel={requestClose}
            submitLabel={editingQuestion ? "Save changes" : "Add question"}
            submitLoadingText={editingQuestion ? "Saving..." : "Adding..."}
            submitting={saving}
          />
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
                "scroll-mt-20 rounded-[12px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text",
                isCompactWriting && "mb-2 shrink-0 py-2 text-xs"
              )}
            >
              {error}
            </div>
          ) : null}

          <div
            className={cn(
              "grid grid-cols-1 gap-3.5 sm:grid-cols-2",
              isCompactWriting && "hidden"
            )}
          >
            <div className="space-y-2">
              <Label htmlFor="q-topic">
                Topic{" "}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
                <span className="sr-only"> (required)</span>
              </Label>
              <Select value={topicId} onValueChange={setTopicId} disabled={saving}>
                <SelectTrigger id="q-topic">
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
              <Label htmlFor="q-type">
                Question type{" "}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
                <span className="sr-only"> (required)</span>
              </Label>
              <Select
                value={type}
                onValueChange={(v) => setType(v as QuestionType)}
                disabled={saving}
              >
                <SelectTrigger id="q-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(editingQuestion?.type === "true_or_false"
                    ? QUESTION_TYPES
                    : SELECTABLE_QUESTION_TYPES
                  ).map((t) => (
                    <SelectItem key={t} value={t}>
                      {QUESTION_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div
            className={cn(
              isCompactWriting
                ? isEditingQuestion
                  ? "flex min-h-0 flex-1 flex-col"
                  : "hidden"
                : "space-y-2"
            )}
          >
            <div
              className={cn(
                "flex items-center justify-between gap-2",
                isCompactWriting && "hidden"
              )}
            >
              <Label htmlFor="q-prompt">
                Question text{" "}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
                <span className="sr-only"> (required)</span>
              </Label>
            </div>
            {useRichMode ? (
              <LazyRichTextEditor
                value={questionDoc}
                onChange={setQuestionDoc}
                context="quiz_question"
                variant="compact"
                editorLabel="Question"
                toolbarMode="contextual"
                enableTables={false}
                enableFindReplace={false}
                fillHeight={isEditingQuestion}
                stayActiveOnBlur={isCompactViewport}
                onFocusEditor={() =>
                  beginFieldSession(
                    "question",
                    "Question",
                    questionDoc,
                    "Your answer choices, explanation, and other question details will be kept."
                  )
                }
                activeStatusLabel={
                  isEditingQuestion ? "Editing Question" : undefined
                }
                placeholder="Write the formatted question prompt or attach up to 2 images..."
                minHeightClassName={
                  isEditingQuestion ? "min-h-full" : "min-h-[116px]"
                }
                ariaLabel="Rich question prompt editor"
              />
            ) : (
              <Textarea
                id="q-prompt"
                rows={3}
                value={questionText}
                disabled={saving}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder="Write the question prompt clearly..."
              />
            )}
          </div>

          <div
            className={cn(
              "rounded-[16px] border border-border bg-surface-subtle/55 p-4 space-y-3.5",
              isCompactWriting && "hidden"
            )}
          >
            {type === "multiple_choice" ? (
              <>
                <div className="flex items-center justify-between">
                  <Label>Choices &amp; correct option</Label>
                  {mcChoices.length < 8 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => {
                        const nextId = String.fromCharCode(97 + mcChoices.length);
                        setMcChoices([...mcChoices, { id: nextId, text: "" }]);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add choice
                    </Button>
                  ) : null}
                </div>

                <div className="space-y-2">
                  {mcChoices.map((choice, idx) => (
                    <div key={choice.id} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="mc-correct"
                        checked={mcCorrectId === choice.id}
                        onChange={() => setMcCorrectId(choice.id)}
                        aria-label={`Mark option ${choice.id.toUpperCase()} as correct`}
                        className="h-4 w-4 accent-[var(--accent-brand)] cursor-pointer"
                      />
                      <span className="w-6 text-xs font-semibold uppercase text-muted-foreground">
                        {choice.id}.
                      </span>
                      <Input
                        value={choice.text}
                        onChange={(e) => {
                          const next = [...mcChoices];
                          next[idx] = { ...choice, text: e.target.value };
                          setMcChoices(next);
                        }}
                        placeholder={`Option ${choice.id.toUpperCase()}`}
                        className="flex-1 bg-card"
                      />
                      {mcChoices.length > 2 ? (
                        <IconTooltip label="Remove choice">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            className="text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                            aria-label="Remove choice"
                            onClick={() => {
                              const next = mcChoices.filter(
                                (c) => c.id !== choice.id
                              );
                              setMcChoices(next);
                              if (mcCorrectId === choice.id && next[0]) {
                                setMcCorrectId(next[0].id);
                              }
                            }}
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </Button>
                        </IconTooltip>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            {type === "identification" ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="id-answers">
                    Accepted answers (one per line)
                  </Label>
                  <Textarea
                    id="id-answers"
                    rows={3}
                    value={idAnswersText}
                    onChange={(e) => setIdAnswersText(e.target.value)}
                    placeholder={"Oxygen\nMolecular oxygen\nO2"}
                    className="bg-card"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="id-case" className="cursor-pointer">
                    Case-sensitive matching (recommended for chemical formulas)
                  </Label>
                  <Switch
                    id="id-case"
                    checked={idCaseSensitive}
                    onCheckedChange={setIdCaseSensitive}
                  />
                </div>
              </>
            ) : null}

            {type === "true_or_false" ? (
              <div className="space-y-2">
                <Label>Correct statement value</Label>
                <div className="flex gap-2">
                  <Button
                    variant={tfCorrect ? "brand" : "outline"}
                    size="sm"
                    onClick={() => setTfCorrect(true)}
                  >
                    True
                  </Button>
                  <Button
                    variant={!tfCorrect ? "brand" : "outline"}
                    size="sm"
                    onClick={() => setTfCorrect(false)}
                  >
                    False
                  </Button>
                </div>
              </div>
            ) : null}

            {type === "modified_true_or_false" ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="mtf-term">
                    Underlined / evaluated term (optional)
                  </Label>
                  <Input
                    id="mtf-term"
                    value={mtfUnderlined}
                    onChange={(e) => setMtfUnderlined(e.target.value)}
                    placeholder="e.g., intermembrane space"
                    className="bg-card"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Statement is</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant={mtfIsTrue ? "brand" : "outline"}
                      size="sm"
                      onClick={() => setMtfIsTrue(true)}
                    >
                      True
                    </Button>
                    <Button
                      variant={!mtfIsTrue ? "brand" : "outline"}
                      size="sm"
                      onClick={() => setMtfIsTrue(false)}
                    >
                      False (requires correction)
                    </Button>
                  </div>
                </div>

                {!mtfIsTrue ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="mtf-corrections">
                        Accepted corrections (one per line)
                      </Label>
                      <Textarea
                        id="mtf-corrections"
                        rows={3}
                        value={mtfCorrectionsText}
                        onChange={(e) => setMtfCorrectionsText(e.target.value)}
                        placeholder={"mitochondrial matrix\nmatrix"}
                        className="bg-card"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="mtf-case" className="cursor-pointer">
                        Case-sensitive correction
                      </Label>
                      <Switch
                        id="mtf-case"
                        checked={mtfCaseSensitive}
                        onCheckedChange={setMtfCaseSensitive}
                      />
                    </div>
                  </>
                ) : null}
              </>
            ) : null}

            {type === "enumeration" ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>
                    Required items (separate accepted aliases with `|`)
                  </Label>
                  {enumRows.length < 15 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => setEnumRows([...enumRows, ""])}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add item
                    </Button>
                  ) : null}
                </div>

                <div className="space-y-2">
                  {enumRows.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-6 text-xs font-semibold text-muted-foreground tabular-nums">
                        {idx + 1}.
                      </span>
                      <Input
                        value={row}
                        onChange={(e) => {
                          const next = [...enumRows];
                          next[idx] = e.target.value;
                          setEnumRows(next);
                        }}
                        placeholder="e.g., Citric acid cycle | Krebs cycle"
                        className="flex-1 bg-card"
                      />
                      {enumRows.length > 2 ? (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          className="text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                          aria-label={`Remove item ${idx + 1}`}
                          onClick={() =>
                            setEnumRows(enumRows.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2.5">
                    <Switch
                      id="enum-ordered"
                      checked={enumOrdered}
                      onCheckedChange={setEnumOrdered}
                    />
                    <Label htmlFor="enum-ordered" className="cursor-pointer">
                      Require exact sequence order
                    </Label>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Switch
                      id="enum-case"
                      checked={enumCaseSensitive}
                      onCheckedChange={setEnumCaseSensitive}
                    />
                    <Label htmlFor="enum-case" className="cursor-pointer">
                      Case-sensitive
                    </Label>
                  </div>
                </div>
              </>
            ) : null}

            {type === "matching" ? (
              <>
                <div className="flex items-center justify-between">
                  <Label>Matching pairs (Prompt → Correct Option)</Label>
                  {matchPrompts.length < 12 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => {
                        const n = matchPrompts.length + 1;
                        const pId = `p${n}`;
                        const oId = `o${n}`;
                        setMatchPrompts([...matchPrompts, { id: pId, text: "" }]);
                        setMatchOptions([...matchOptions, { id: oId, text: "" }]);
                        setMatchPairs({ ...matchPairs, [pId]: oId });
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add pair
                    </Button>
                  ) : null}
                </div>

                <div className="space-y-2">
                  {matchPrompts.map((prompt, idx) => {
                    const matchedOptId =
                      matchPairs[prompt.id] ?? matchOptions[idx]?.id ?? "";
                    const optIdx = matchOptions.findIndex(
                      (o) => o.id === matchedOptId
                    );
                    const opt =
                      optIdx >= 0 ? matchOptions[optIdx]! : matchOptions[idx];

                    return (
                      <div
                        key={prompt.id}
                        className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center"
                      >
                        <Input
                          value={prompt.text}
                          onChange={(e) => {
                            const next = [...matchPrompts];
                            next[idx] = { ...prompt, text: e.target.value };
                            setMatchPrompts(next);
                          }}
                          placeholder={`Prompt ${idx + 1}`}
                          className="sm:col-span-5 bg-card"
                        />
                        <Input
                          value={opt?.text ?? ""}
                          onChange={(e) => {
                            if (!opt) return;
                            const next = [...matchOptions];
                            const targetIndex = next.findIndex(
                              (o) => o.id === opt.id
                            );
                            if (targetIndex >= 0) {
                              next[targetIndex] = { ...opt, text: e.target.value };
                              setMatchOptions(next);
                            }
                          }}
                          placeholder={`Matching option ${idx + 1}`}
                          className="sm:col-span-6 bg-card"
                        />
                        <div className="sm:col-span-1 flex justify-end">
                          {matchPrompts.length > 2 ? (
                            <Button
                              variant="ghost"
                              size="iconSm"
                              className="text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                              aria-label="Remove pair"
                              onClick={() => {
                                const nextP = matchPrompts.filter(
                                  (p) => p.id !== prompt.id
                                );
                                const nextO = matchOptions.filter(
                                  (o) => o.id !== opt?.id
                                );
                                const nextPairs = { ...matchPairs };
                                delete nextPairs[prompt.id];
                                setMatchPrompts(nextP);
                                setMatchOptions(nextO);
                                setMatchPairs(nextPairs);
                              }}
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}
          </div>

          <CollapsibleEditorOptions
            title="Explanation & tags"
            contentIndicator={questionOptionsIndicator}
            defaultOpen={!isCompactViewport}
            focusPassthrough={isEditingExplanation}
            className={cn(
              isCompactWriting && !isEditingExplanation && "hidden"
            )}
          >
            <div
              className={cn(
                isEditingExplanation
                  ? "flex min-h-0 flex-1 flex-col"
                  : "space-y-4"
              )}
            >
              <div
                className={cn(
                  isEditingExplanation
                    ? "flex min-h-0 flex-1 flex-col"
                    : "space-y-2"
                )}
              >
                <Label
                  htmlFor="q-explanation"
                  className={cn(isEditingExplanation && "hidden")}
                >
                  Explanation (optional)
                </Label>
                {useRichMode ? (
                  <LazyRichTextEditor
                    value={explanationDoc}
                    onChange={setExplanationDoc}
                    context="explanation"
                    variant="compact"
                    editorLabel="Explanation"
                    toolbarMode="contextual"
                    enableTables={false}
                    enableFindReplace={false}
                    fillHeight={isEditingExplanation}
                    stayActiveOnBlur={isCompactViewport}
                    onFocusEditor={() =>
                      beginFieldSession(
                        "explanation",
                        "Explanation",
                        explanationDoc,
                        "Your question prompt, answer choices, and tags will be kept."
                      )
                    }
                    activeStatusLabel={
                      isEditingExplanation ? "Editing Explanation" : undefined
                    }
                    placeholder="Explain why the answer is correct (supports up to 2 images)..."
                    minHeightClassName={
                      isEditingExplanation ? "min-h-full" : "min-h-[96px]"
                    }
                    ariaLabel="Rich explanation editor"
                  />
                ) : (
                  <Textarea
                    id="q-explanation"
                    rows={2}
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Explain why the answer is correct..."
                  />
                )}
              </div>

              <div
                className={cn(
                  "space-y-1.5",
                  isEditingExplanation && "hidden"
                )}
              >
                <Label htmlFor="q-tags" className="text-xs text-muted-foreground">
                  Tags (optional, up to 10)
                </Label>
                <TagInput
                  id="q-tags"
                  value={tags}
                  onChange={setTags}
                  disabled={saving}
                  placeholder="e.g., exam-1, formulas"
                />
              </div>
            </div>
          </CollapsibleEditorOptions>
        </form>

        {useRichMode ? <AdaptiveEditorToolbar mode="docked" /> : null}
      </DialogContent>
    </Dialog>

      {/* Nested Field Discard Confirmation (strictly scoped to Question or Explanation — keeps rest of draft!) */}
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
          "Your other question fields will be kept."
        }
        cancelLabel={fieldDiscardPrompt?.cancelLabel ?? "Keep editing"}
        confirmLabel={fieldDiscardPrompt?.confirmLabel ?? "Discard changes"}
        onConfirm={() => {
          if (fieldDiscardSession) {
            const restored = cloneRichTextDoc(fieldDiscardSession.snapshot);
            if (fieldDiscardSession.field === "question") {
              setQuestionDoc(restored);
            } else {
              setExplanationDoc(restored);
            }
          }
          commitFieldSession();
        }}
      />

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="destructive"
        icon={DiscardIcon}
        title="Discard unsaved question?"
        description="Your edits to this question have not been saved yet. Discarding will close the dialog and clear this local draft."
        cancelLabel="Keep editing"
        confirmLabel="Discard question"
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

export function QuestionFormDialog(props: QuestionFormDialogProps) {
  return (
    <ActiveEditorProvider>
      <QuestionFormDialogInner {...props} />
    </ActiveEditorProvider>
  );
}
