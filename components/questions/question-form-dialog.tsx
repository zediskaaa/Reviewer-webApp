"use client";

import * as React from "react";
import { Check, Plus, Sparkles, Trash2 } from "lucide-react";
import { DiscardIcon } from "@/components/icons/folion-icons";
import {
  QUESTION_TYPES,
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
} from "@/features/study/actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { questionInputSchema } from "@/lib/validation/schemas";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import {
  computeAdaptiveEditorDialogStyle,
  useMobileViewport,
} from "@/hooks/use-mobile-viewport";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { playSound } from "@/lib/audio/sound-engine";
import { notifySuccess } from "@/lib/ui/toast";
import {
  ActiveEditorProvider,
  useOptionalActiveEditor,
} from "@/components/editor/active-editor-context";
import { AdaptiveEditorToolbar } from "@/components/editor/adaptive-editor-toolbar";
import { CollapsibleEditorOptions } from "@/components/editor/collapsible-editor-options";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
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
import { Switch } from "@/components/ui/switch";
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
  const [useRichMode, setUseRichMode] = React.useState<boolean>(() =>
    Boolean(editingQuestion?.question_json || editingQuestion?.explanation_json)
  );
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

  const requestClose = () => {
    if (saving) return;
    if (isDirty) {
      setDiscardOpen(true);
      return;
    }
    activeEditorCtx?.deactivateEditor(undefined, true);
    onOpenChange(false);
  };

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

  const exitCompactWriting = React.useCallback(() => {
    const activeTiptap = activeEditorCtx?.activeEditor?.editor;
    activeEditorCtx?.setOverflowSheetOpen(false);
    activeTiptap?.commands.blur();
    activeEditorCtx?.deactivateEditor(undefined, true);
  }, [activeEditorCtx]);

  const isEditingQuestion =
    isCompactWriting && activeEditorLabel === "Question";
  const isEditingExplanation =
    isCompactWriting && activeEditorLabel === "Explanation";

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
          if (!nextOpen) requestClose();
          else onOpenChange(true);
        }}
      >
        <DialogContent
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
              exitCompactWriting();
            }
          }}
        >
        <DialogHeader
          data-editor-chrome={isCompactWriting ? "true" : undefined}
          className={cn(
            isCompactWriting &&
              "shrink-0 border-b border-border/60 px-4 py-3.5 pr-14"
          )}
        >
          <div className="flex items-center justify-between gap-2.5">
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
              <Button
                type="button"
                variant="soft"
                size="sm"
                onPointerDown={() => activeEditorCtx?.markChromeInteraction(400)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  activeEditorCtx?.markChromeInteraction(400);
                }}
                onClick={exitCompactWriting}
                className="shrink-0 h-8 rounded-full px-3 text-xs font-semibold"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Done
              </Button>
            ) : null}
          </div>
          <DialogDescription className="sr-only">
            {editingQuestion ? "Edit this question." : "Add a new question."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className={cn(
            isCompactWriting
              ? "flex min-h-0 flex-1 flex-col overflow-hidden px-3 pt-2.5 pb-2"
              : "space-y-3.5"
          )}
        >
          {error ? (
            <div
              ref={errorAlertRef}
              role="alert"
              className={cn(
                "rounded-[12px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text",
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
                  {QUESTION_TYPES.map((t) => (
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
              <Button
                type="button"
                variant={useRichMode ? "soft" : "outline"}
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  if (!useRichMode) {
                    setQuestionDoc(plainTextToRichTextDoc(questionText));
                    setExplanationDoc(plainTextToRichTextDoc(explanation));
                  } else {
                    setQuestionText(extractPlainTextFromDoc(questionDoc));
                    setExplanation(extractPlainTextFromDoc(explanationDoc));
                  }
                  setUseRichMode((v) => !v);
                }}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {useRichMode ? "Rich formatting on" : "Add formatting / images"}
              </Button>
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
                  <div className="flex gap-2">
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

          <DialogFooter className={cn(isCompactWriting && "hidden")}>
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
              loadingText={editingQuestion ? "Saving..." : "Adding..."}
              className="min-w-[132px]"
            >
              {editingQuestion ? "Save changes" : "Add question"}
            </Button>
          </DialogFooter>
        </form>

        {useRichMode ? <AdaptiveEditorToolbar mode="docked" /> : null}
      </DialogContent>
    </Dialog>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="destructive"
        icon={DiscardIcon}
        title="Discard unsaved question?"
        description="Your edits to this question have not been saved yet and will be lost if you close this dialog."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onConfirm={() => {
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
