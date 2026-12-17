"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Pencil,
  Plus,
  SkipForward,
  Trash2,
  Wand2,
  X,
  XCircle,
} from "lucide-react";
import {
  IMPORT_QUESTION_TYPE_LABELS,
  REQUIRED_MC_DISTRACTORS,
  sanitizeImportSequenceData,
  sanitizeMatchingPairs,
  summarizeTypedImportAnswer,
  type ImportDifficulty,
  type UniversalQuestionDraft,
  type ValidatedQuestionItem,
} from "@/lib/import/schema";
import { cleanQuestionDistractors } from "@/lib/import/validator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface ImportQuestionCardProps {
  item: ValidatedQuestionItem;
  displayIndex: number;
  onUpdate: (draftId: string, next: UniversalQuestionDraft) => void;
  onRemove: (draftId: string) => void;
}

export const ImportQuestionCard = React.memo(function ImportQuestionCard({
  item,
  displayIndex,
  onUpdate,
  onRemove,
}: ImportQuestionCardProps) {
  const [editing, setEditing] = React.useState(false);
  const [focusDistractors, setFocusDistractors] = React.useState(false);
  const { draft } = item;

  const questionType = draft.questionType ?? "";
  const usesDistractors = questionType === "" || questionType === "multiple_choice";
  const hasStructuredAnswer =
    questionType === "modified_true_or_false" ||
    questionType === "enumeration" ||
    questionType === "matching";

  // Multi-line structured fields are edited as raw text and committed on blur,
  // so blank lines can be typed without being sanitized away mid-edit.
  const [enumerationText, setEnumerationText] = React.useState<string | null>(null);
  const [matchingText, setMatchingText] = React.useState<string | null>(null);
  const [correctionText, setCorrectionText] = React.useState<string | null>(null);

  const updateTyped = (next: UniversalQuestionDraft) => {
    onUpdate(draft.draftId, { ...next, answer: summarizeTypedImportAnswer(next) });
  };

  const mtf = draft.modifiedTrueOrFalse ?? null;
  const updateMtf = (patchData: Partial<NonNullable<typeof mtf>>) => {
    const base = mtf ?? { isTrue: true, underlinedTerm: "", corrections: [] };
    updateTyped({ ...draft, modifiedTrueOrFalse: { ...base, ...patchData } });
  };

  const commitEnumeration = () => {
    if (enumerationText === null) return;
    const sequence = sanitizeImportSequenceData({
      items: enumerationText.split("\n"),
      ordered: draft.sequence?.ordered ?? false,
    });
    setEnumerationText(null);
    updateTyped({ ...draft, sequence });
  };

  const commitMatching = () => {
    if (matchingText === null) return;
    const pairs = sanitizeMatchingPairs(matchingText.split("\n"));
    setMatchingText(null);
    updateTyped({ ...draft, matchingPairs: pairs });
  };

  const isDuplicate = item.isDuplicateInBatch || item.isDuplicateInTarget;
  const isSkipped = Boolean(isDuplicate && draft.skipDuplicate);
  const hasDistractorConflict = item.errors.some(
    (e) =>
      e.code === "distractor_matches_answer" ||
      e.code === "duplicate_distractor" ||
      e.code === "too_many_distractors"
  );

  // Local padded 3-slot distractor editing array
  const distractorSlots = React.useMemo(() => {
    const base = [...draft.distractors];
    while (base.length < REQUIRED_MC_DISTRACTORS) base.push("");
    return base;
  }, [draft.distractors]);

  const handleDistractorChange = (slotIdx: number, value: string) => {
    const next = [...distractorSlots];
    next[slotIdx] = value;
    onUpdate(draft.draftId, {
      ...draft,
      distractors: next,
    });
  };

  const handleCleanConflicts = () => {
    onUpdate(draft.draftId, cleanQuestionDistractors(draft));
  };

  const handleToggleSkipDuplicate = () => {
    onUpdate(draft.draftId, {
      ...draft,
      skipDuplicate: !draft.skipDuplicate,
    });
  };

  const openEditorForDistractors = () => {
    setFocusDistractors(true);
    setEditing(true);
  };

  return (
    <div
      className={cn(
        "min-w-0 max-w-full rounded-[18px] border bg-card p-4 transition-colors",
        item.status === "invalid" && !isSkipped
          ? "border-destructive/45 bg-destructive-soft/20"
          : isSkipped
            ? "border-border bg-surface-subtle/50 opacity-75"
            : isDuplicate
              ? "border-highlight/50 bg-highlight-soft/20"
              : "border-border"
      )}
    >
      {/* Top Row: Number + Status Badges on left, Edit/Done + Delete pinned upper-right */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 pt-1 sm:pt-0.5">
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-surface-subtle border border-border px-2 text-[11px] font-semibold text-muted-foreground tabular-nums">
            #{displayIndex}
          </span>

          {item.status === "invalid" && !isSkipped ? (
            <Badge variant="destructive">
              <XCircle className="h-3 w-3" aria-hidden="true" />
              Needs fix
            </Badge>
          ) : isSkipped ? (
            <Badge variant="outline">
              <SkipForward className="h-3 w-3" aria-hidden="true" />
              Duplicate skipped
            </Badge>
          ) : isDuplicate ? (
            <Badge variant="highlight">
              <Copy className="h-3 w-3" aria-hidden="true" />
              {item.isDuplicateInTarget
                ? "Duplicate in destination"
                : `Duplicate of #${item.duplicateOfIndex}`}
            </Badge>
          ) : item.isQuizCompatible ? (
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              All 4 modes
            </Badge>
          ) : (
            <Badge variant="highlight">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Flashcards &amp; Memorize only
            </Badge>
          )}

          {questionType ? (
            <Badge variant="brand">{IMPORT_QUESTION_TYPE_LABELS[questionType]}</Badge>
          ) : null}

          {draft.difficulty ? (
            <Badge variant="outline" className="capitalize">
              {draft.difficulty}
            </Badge>
          ) : null}

          {draft.answerType && !hasStructuredAnswer ? (
            <Badge variant="outline" className="capitalize">
              {draft.answerType.replace(/_/g, " ")}
            </Badge>
          ) : null}

          {draft.sequence && draft.sequence.items.length >= 2 && questionType !== "enumeration" ? (
            <Badge variant="brand">
              {draft.sequence.ordered ? "Ordered" : "Any-order"} ({draft.sequence.items.length})
            </Badge>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {hasDistractorConflict ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCleanConflicts}
              className="hidden sm:inline-flex min-h-[32px] rounded-full px-3 text-xs"
            >
              <Wand2 className="h-3 w-3" aria-hidden="true" />
              Clean choices
            </Button>
          ) : null}

          {isDuplicate ? (
            <Button
              type="button"
              variant={isSkipped ? "outline" : "soft"}
              size="sm"
              onClick={handleToggleSkipDuplicate}
              className="hidden sm:inline-flex min-h-[32px] rounded-full px-3 text-xs"
            >
              {isSkipped ? "Include again" : "Skip duplicate"}
            </Button>
          ) : null}

          <Button
            type="button"
            variant={editing ? "brand" : "outline"}
            size="sm"
            onClick={() => {
              setFocusDistractors(false);
              setEditing((prev) => !prev);
            }}
            className="h-9 sm:h-8 rounded-full px-2.5 sm:px-3 text-xs"
            aria-expanded={editing}
          >
            {editing ? (
              <>
                <Check className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
                Done
              </>
            ) : (
              <>
                <Pencil className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
                Edit
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onRemove(draft.draftId)}
            aria-label={`Remove question #${displayIndex}`}
            className="h-9 w-9 sm:h-8 sm:w-8 rounded-full p-0 text-muted-foreground hover:text-destructive-text hover:bg-destructive-soft"
          >
            <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Contextual mobile-only quick fixes so Edit/Done + Delete always stay pinned upper-right */}
      {hasDistractorConflict || isDuplicate ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:hidden">
          {hasDistractorConflict ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCleanConflicts}
              className="h-8 rounded-full px-3 text-xs"
            >
              <Wand2 className="h-3 w-3" aria-hidden="true" />
              Clean choices
            </Button>
          ) : null}
          {isDuplicate ? (
            <Button
              type="button"
              variant={isSkipped ? "outline" : "soft"}
              size="sm"
              onClick={handleToggleSkipDuplicate}
              className="h-8 rounded-full px-3 text-xs"
            >
              {isSkipped ? "Include again" : "Skip duplicate"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Inline View Mode vs Edit Mode */}
      {!editing ? (
        <div className="mt-3 space-y-2.5 min-w-0">
          <p className="text-sm font-medium text-foreground leading-relaxed whitespace-pre-wrap break-words">
            {draft.question.trim() || (
              <span className="italic text-destructive-text">
                (Missing question text — tap Edit to add)
              </span>
            )}
          </p>

          {questionType === "modified_true_or_false" && mtf?.underlinedTerm ? (
            <p className="text-xs text-muted-foreground break-words">
              <span className="font-semibold text-foreground/80">Underlined term: </span>
              <u className="text-foreground underline-offset-2">{mtf.underlinedTerm}</u>
            </p>
          ) : null}

          {questionType === "matching" && draft.matchingPairs && draft.matchingPairs.length > 0 ? (
            <div className="rounded-[12px] border border-success/25 bg-success-soft/50 px-3 py-2 text-xs space-y-1">
              <p className="font-semibold text-success-text">Matching pairs:</p>
              <ul className="space-y-0.5 text-foreground/90">
                {draft.matchingPairs.map((pair, idx) => (
                  <li key={`pair-${idx}`} className="break-words">
                    {pair.prompt} <span className="text-muted-foreground">→</span> {pair.match}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {questionType === "matching" || questionType === "enumeration" ? null : (
          <div className="rounded-[12px] border border-success/25 bg-success-soft/50 px-3 py-2 text-xs sm:text-[13px]">
            <span className="font-semibold text-success-text mr-1.5">
              Answer:
            </span>
            <span className="text-foreground whitespace-pre-wrap break-words">
              {draft.answer.trim() || (
                <span className="italic text-destructive-text">
                  (Missing correct answer)
                </span>
              )}
            </span>
          </div>
          )}

          {draft.sequence && draft.sequence.items.length >= 2 ? (
            <div className="rounded-[12px] border border-brand/25 bg-brand-soft/30 px-3 py-2 text-xs space-y-1">
              <p className="font-semibold text-brand-text">
                {draft.sequence.ordered
                  ? "Sequence steps (order required):"
                  : "Enumeration items (any order):"}
              </p>
              {draft.sequence.ordered ? (
                <ol className="list-decimal pl-4 space-y-0.5 text-foreground/90">
                  {draft.sequence.items.map((seqItem, idx) => (
                    <li key={`seq-${idx}`}>{seqItem}</li>
                  ))}
                </ol>
              ) : (
                <ul className="list-disc pl-4 space-y-0.5 text-foreground/90">
                  {draft.sequence.items.map((seqItem, idx) => (
                    <li key={`seq-${idx}`}>{seqItem}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {draft.acceptedAnswers && draft.acceptedAnswers.length > 0 ? (
            <p className="text-[11px] text-muted-foreground break-words">
              <span className="font-semibold text-foreground/80">
                Accepted variants:{" "}
              </span>
              {draft.acceptedAnswers.join(" · ")}
            </p>
          ) : null}

          {usesDistractors && draft.distractors.some((d) => d.trim().length > 0) ? (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {draft.distractors
                .filter((d) => d.trim().length > 0)
                .map((d, idx) => {
                  const hasErr = item.errors.some(
                    (e) => e.field === "distractors" && e.distractorIndex === idx
                  );
                  return (
                    <div
                      key={`${draft.draftId}-d-${idx}`}
                      className={cn(
                        "rounded-[10px] border px-2.5 py-2 sm:py-1.5 text-xs break-words",
                        hasErr
                          ? "border-destructive/40 bg-destructive-soft/50 text-destructive-text"
                          : "border-border bg-surface-subtle/70 text-muted-foreground"
                      )}
                    >
                      <span className="font-medium opacity-70 mr-1">
                        D{idx + 1}:
                      </span>
                      {d}
                    </div>
                  );
                })}
            </div>
          ) : null}

          {!item.isQuizCompatible && item.status !== "invalid" && !isSkipped ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-[12px] border border-highlight/30 bg-highlight-soft/45 px-3 py-2.5 text-xs">
              <span className="text-highlight-text leading-relaxed">
                {item.validDistractors.length === 0
                  ? "Available for Flashcards & Memorize. Add 3 distractors to unlock Practice Quiz & Exam."
                  : `Has ${item.validDistractors.length}/3 valid distractors. Add ${
                      REQUIRED_MC_DISTRACTORS - item.validDistractors.length
                    } more to unlock Practice Quiz & Exam.`}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openEditorForDistractors}
                className="min-h-[38px] sm:min-h-[30px] w-full sm:w-auto rounded-full px-3 text-xs bg-card shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add choices
              </Button>
            </div>
          ) : null}

          {draft.explanation.trim() ? (
            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap break-words">
              <span className="font-semibold text-foreground/80">Explanation: </span>
              {draft.explanation}
            </p>
          ) : null}

          {draft.sourceReference.trim() ? (
            <p className="text-[11px] text-subtle-foreground break-words">
              Source: {draft.sourceReference}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="mt-3.5 space-y-3.5 border-t border-border pt-3.5">
          <div className="space-y-1.5">
            <Label htmlFor={`${draft.draftId}-question`} className="text-xs">
              Question
            </Label>
            <Textarea
              id={`${draft.draftId}-question`}
              rows={2}
              value={draft.question}
              onChange={(e) =>
                onUpdate(draft.draftId, { ...draft, question: e.target.value })
              }
              placeholder="Enter question prompt..."
              className="text-base sm:text-sm"
            />
          </div>

          {questionType === "modified_true_or_false" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor={`${draft.draftId}-mtf`} className="text-xs">
                  Statement is
                </Label>
                <Select
                  value={mtf ? (mtf.isTrue ? "true" : "false") : "unset"}
                  onValueChange={(v) => updateMtf({ isTrue: v === "true" })}
                >
                  <SelectTrigger id={`${draft.draftId}-mtf`} className="h-11 sm:h-10 text-base sm:text-sm">
                    <SelectValue placeholder="Choose" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">True</SelectItem>
                    <SelectItem value="false">False</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${draft.draftId}-underlined`} className="text-xs">
                  Underlined term
                </Label>
                <Input
                  id={`${draft.draftId}-underlined`}
                  value={mtf?.underlinedTerm ?? ""}
                  onChange={(e) => updateMtf({ underlinedTerm: e.target.value })}
                  placeholder="Word from the statement"
                  className="h-11 sm:h-10 text-base sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${draft.draftId}-correction`} className="text-xs">
                  Correction <span className="text-muted-foreground font-normal">(if False)</span>
                </Label>
                <Input
                  id={`${draft.draftId}-correction`}
                  value={correctionText ?? (mtf?.corrections ?? []).join(" | ")}
                  disabled={!mtf || mtf.isTrue}
                  onChange={(e) => setCorrectionText(e.target.value)}
                  onBlur={() => {
                    if (correctionText === null) return;
                    const corrections = correctionText
                      .split("|")
                      .map((c) => c.trim())
                      .filter(Boolean);
                    setCorrectionText(null);
                    updateMtf({ corrections });
                  }}
                  placeholder="Correct word"
                  className="h-11 sm:h-10 text-base sm:text-sm"
                />
              </div>
            </div>
          ) : null}

          {questionType === "enumeration" ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`${draft.draftId}-items`} className="text-xs">
                  Items <span className="text-muted-foreground font-normal">(one per line)</span>
                </Label>
                <label className="inline-flex min-h-[36px] items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.sequence?.ordered ?? false}
                    onChange={(e) =>
                      draft.sequence &&
                      updateTyped({
                        ...draft,
                        sequence: { ...draft.sequence, ordered: e.target.checked },
                      })
                    }
                    className="h-4 w-4 accent-[var(--color-brand)]"
                  />
                  Order matters
                </label>
              </div>
              <Textarea
                id={`${draft.draftId}-items`}
                rows={4}
                value={enumerationText ?? (draft.sequence?.items ?? []).join("\n")}
                onChange={(e) => setEnumerationText(e.target.value)}
                onBlur={commitEnumeration}
                placeholder={"First item\nSecond item"}
                className="text-base sm:text-sm"
              />
            </div>
          ) : null}

          {questionType === "matching" ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${draft.draftId}-pairs`} className="text-xs">
                Pairs <span className="text-muted-foreground font-normal">(one per line: item = match)</span>
              </Label>
              <Textarea
                id={`${draft.draftId}-pairs`}
                rows={4}
                value={
                  matchingText ??
                  (draft.matchingPairs ?? []).map((p) => `${p.prompt} = ${p.match}`).join("\n")
                }
                onChange={(e) => setMatchingText(e.target.value)}
                onBlur={commitMatching}
                placeholder={"Router = Forwards packets between networks\nSwitch = Connects devices in a LAN"}
                className="text-base sm:text-sm"
              />
            </div>
          ) : null}

          {hasStructuredAnswer ? null : (
          <div className="space-y-1.5">
            <Label htmlFor={`${draft.draftId}-answer`} className="text-xs">
              Correct answer
            </Label>
            <Input
              id={`${draft.draftId}-answer`}
              value={draft.answer}
              onChange={(e) =>
                onUpdate(draft.draftId, { ...draft, answer: e.target.value })
              }
              placeholder="Enter the verified correct answer..."
              className="h-11 sm:h-10 text-base sm:text-sm"
            />
          </div>
          )}

          {usesDistractors ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs">
                Multiple-choice distractors{" "}
                <span className="text-muted-foreground font-normal">
                  (3 distinct wrong choices unlock Quiz &amp; Exam)
                </span>
              </Label>
              {draft.distractors.some((d) => d.trim()) ? (
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(draft.draftId, { ...draft, distractors: [] })
                  }
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear distractors (Flashcards only)
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {distractorSlots.map((val, idx) => (
                <Input
                  key={`${draft.draftId}-edit-d-${idx}`}
                  value={val}
                  autoFocus={focusDistractors && idx === 0}
                  onChange={(e) => handleDistractorChange(idx, e.target.value)}
                  placeholder={`Distractor ${idx + 1}`}
                  aria-label={`Question ${displayIndex} distractor ${idx + 1}`}
                  className="h-11 sm:h-10 text-base sm:text-sm"
                />
              ))}
            </div>
          </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor={`${draft.draftId}-exp`} className="text-xs">
              Explanation <span className="text-muted-foreground font-normal">(optional)</span>
            </Label>
            <Textarea
              id={`${draft.draftId}-exp`}
              rows={2}
              value={draft.explanation}
              onChange={(e) =>
                onUpdate(draft.draftId, { ...draft, explanation: e.target.value })
              }
              placeholder="Explain why the answer is correct..."
              className="text-base sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${draft.draftId}-diff`} className="text-xs">
                Difficulty
              </Label>
              <Select
                value={draft.difficulty || "none"}
                onValueChange={(v) =>
                  onUpdate(draft.draftId, {
                    ...draft,
                    difficulty: v === "none" ? "" : (v as ImportDifficulty),
                  })
                }
              >
                <SelectTrigger id={`${draft.draftId}-diff`} className="h-11 sm:h-9 text-base sm:text-xs">
                  <SelectValue placeholder="Unspecified" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unspecified</SelectItem>
                  <SelectItem value="easy">Easy</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="hard">Hard</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${draft.draftId}-src`} className="text-xs">
                Source reference <span className="text-muted-foreground font-normal">(optional)</span>
              </Label>
              <Input
                id={`${draft.draftId}-src`}
                value={draft.sourceReference}
                onChange={(e) =>
                  onUpdate(draft.draftId, {
                    ...draft,
                    sourceReference: e.target.value,
                  })
                }
                placeholder="e.g., Chapter 4, Slide 12"
                className="h-11 sm:h-9 text-base sm:text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* Blocking Error List with Actionable Suggestions */}
      {item.errors.length > 0 && !isSkipped ? (
        <div
          role="alert"
          className="mt-3 space-y-1 rounded-[12px] border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs text-destructive-text"
        >
          {item.errors.map((err, i) => (
            <div key={`${err.code}-${i}`}>
              <p className="font-medium">• {err.message}</p>
              <p className="pl-3 opacity-85">{err.suggestion}</p>
            </div>
          ))}
        </div>
      ) : null}

      {/* Duplicate Warning Note (when not yet skipped) */}
      {isDuplicate && !isSkipped ? (
        <div className="mt-2.5 rounded-[12px] border border-highlight/35 bg-highlight-soft px-3 py-2 text-xs text-highlight-text">
          <p className="font-medium">
            {item.isDuplicateInTarget
              ? "This question already exists in the chosen destination topic/reviewer."
              : `This question duplicates Question #${item.duplicateOfIndex} in this import.`}
          </p>
          <p className="opacity-85 mt-0.5">
            Tap <strong>Skip duplicate</strong>, remove it, or edit the question prompt to make it unique before confirming.
          </p>
        </div>
      ) : null}
    </div>
  );
});
