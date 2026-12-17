"use client";

import * as React from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import type { QuestionRecord } from "@/types/database";
import type { QuestionCheckResult, QuizUserAnswer } from "@/types/quiz";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { scrollElementIntoViewSmart } from "@/lib/ui/smart-scroll";
import { prefersReducedMotion } from "@/lib/ui/motion";

/** Select value that removes a Matching Type pair (Radix forbids an empty value). */
const MATCHING_CLEAR_VALUE = "__clear__";

interface QuestionInputProps {
  question: QuestionRecord;
  value: QuizUserAnswer | undefined;
  onChange: (next: QuizUserAnswer) => void;
  disabled?: boolean;
  feedback?: QuestionCheckResult | null;
  smartAutoScroll?: boolean;
  /**
   * Multiple choice only: once provided, the other options fade away, the correct
   * option settles at the top (below the learner's wrong pick, if any) and this
   * panel settles directly beneath them.
   */
  promotedFeedback?: React.ReactNode;
  /**
   * Multiple choice only: once the answer is checked, fade unrelated options and
   * settle the wrong pick + correct answer (and `promotedFeedback`, if any) at the top.
   */
  settleChoices?: boolean;
}

// Unrelated options fade out in place the moment feedback appears, then the
// correct option (and wrong pick) rise and the faded options collapse.
const FADE_OTHERS_MS = 180;
// One shared duration + curve for the rising items AND the shrinking list, so the
// whole card moves as a single motion instead of competing animations.
const PROMOTE_DURATION_MS = 620;
const PROMOTE_STAGGER_MS = 45;
const PROMOTE_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
/** Total time from feedback appearing until the multiple-choice list is settled. */
export const MULTIPLE_CHOICE_SETTLE_MS =
  FADE_OTHERS_MS + PROMOTE_DURATION_MS + PROMOTE_STAGGER_MS * 2;
const FEEDBACK_SLOT_KEY = "__promoted-feedback__";

interface ChoiceLayoutSnapshot {
  questionId: string;
  promoted: boolean;
  height: number;
  tops: Map<string, number>;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

export function QuestionInput({
  question,
  value,
  onChange,
  disabled = false,
  feedback = null,
  smartAutoScroll = true,
  promotedFeedback,
  settleChoices = false,
}: QuestionInputProps) {
  // ---- Multiple choice: lift the correct option to the top (FLIP animation) ----
  const hasPromotedFeedback =
    question.type === "multiple_choice" && settleChoices;
  const hasFeedbackSlot =
    hasPromotedFeedback &&
    promotedFeedback !== undefined &&
    promotedFeedback !== null;

  // Stages: 0 = no feedback, 1 = unrelated options fading, 2 = settled.
  // Freshly checked answers start fading immediately; revisits start settled.
  const [promoteTrack, setPromoteTrack] = React.useState({
    questionId: question.id,
    hadFeedback: hasPromotedFeedback,
    stage: hasPromotedFeedback ? 2 : 0,
  });
  if (promoteTrack.questionId !== question.id) {
    setPromoteTrack({
      questionId: question.id,
      hadFeedback: hasPromotedFeedback,
      stage: hasPromotedFeedback ? 2 : 0,
    });
  } else if (promoteTrack.hadFeedback !== hasPromotedFeedback) {
    setPromoteTrack({
      questionId: question.id,
      hadFeedback: hasPromotedFeedback,
      stage: hasPromotedFeedback ? 1 : 0,
    });
  }
  const promoteStage =
    promoteTrack.questionId === question.id ? promoteTrack.stage : 0;
  const isFadingOthers = hasPromotedFeedback && promoteStage >= 1;
  const isPromoted = hasPromotedFeedback && promoteStage >= 2;

  React.useEffect(() => {
    if (!hasPromotedFeedback || promoteStage !== 1) return;
    const timer = window.setTimeout(() => {
      setPromoteTrack((prev) =>
        prev.questionId === question.id ? { ...prev, stage: 2 } : prev
      );
    }, FADE_OTHERS_MS);
    return () => window.clearTimeout(timer);
  }, [hasPromotedFeedback, promoteStage, question.id]);

  const choiceListRef = React.useRef<HTMLDivElement | null>(null);
  const choiceNodesRef = React.useRef(new Map<string, HTMLElement>());
  const layoutSnapshotRef = React.useRef<ChoiceLayoutSnapshot | null>(null);

  const registerChoiceNode = React.useCallback(
    (key: string) => (node: HTMLElement | null) => {
      if (node) choiceNodesRef.current.set(key, node);
      else choiceNodesRef.current.delete(key);
    },
    []
  );

  React.useLayoutEffect(() => {
    const list = choiceListRef.current;
    if (question.type !== "multiple_choice" || !list) {
      layoutSnapshotRef.current = null;
      return;
    }
    const listRect = list.getBoundingClientRect();
    const listTop = listRect.top;
    const tops = new Map<string, number>();
    choiceNodesRef.current.forEach((node, key) => {
      tops.set(key, node.getBoundingClientRect().top - listTop);
    });

    const prev = layoutSnapshotRef.current;
    if (
      prev &&
      prev.questionId === question.id &&
      prev.promoted !== isPromoted &&
      !prefersReducedMotion()
    ) {
      const timing = {
        duration: PROMOTE_DURATION_MS,
        easing: PROMOTE_EASING,
      };

      // Shrink the list itself with the same curve so the surrounding card (and
      // everything below it) glides up together with the rising answer.
      if (Math.abs(prev.height - listRect.height) >= 1) {
        list.animate(
          [{ height: `${prev.height}px` }, { height: `${listRect.height}px` }],
          timing
        );
      }

      choiceNodesRef.current.forEach((node, key) => {
        // Collapsed options are already invisible; only the kept items glide.
        if (node.dataset.collapsed === "true") return;
        const before = prev.tops.get(key);
        const after = tops.get(key);
        if (before === undefined || after === undefined) return;
        const delta = before - after;
        if (Math.abs(delta) < 1) return;
        // Correct answer leads; the wrong pick and feedback panel follow just behind.
        const rank = Number(node.dataset.rank ?? 0);
        node.animate(
          [
            { transform: `translate3d(0, ${delta}px, 0)` },
            { transform: "translate3d(0, 0, 0)" },
          ],
          {
            ...timing,
            delay: rank * PROMOTE_STAGGER_MS,
            fill: "backwards",
          }
        );
      });
    }

    layoutSnapshotRef.current = {
      questionId: question.id,
      promoted: isPromoted,
      height: listRect.height,
      tops,
    };
  });

  const mtfCorrectionRef = React.useRef<HTMLDivElement | null>(null);
  const mtfInputRef = React.useRef<HTMLInputElement | null>(null);
  const mtfIsFalse =
    question.type === "modified_true_or_false" &&
    value?.type === "modified_true_or_false" &&
    value.isTrue === false;
  const prevMtfFalseRef = React.useRef(mtfIsFalse);

  React.useEffect(() => {
    const justExpandedCorrection = mtfIsFalse && !prevMtfFalseRef.current;
    prevMtfFalseRef.current = mtfIsFalse;
    if (justExpandedCorrection && mtfInputRef.current && !mtfInputRef.current.disabled) {
      mtfInputRef.current.focus({ preventScroll: true });
    }
    if (justExpandedCorrection && smartAutoScroll && mtfCorrectionRef.current) {
      scrollElementIntoViewSmart(mtfCorrectionRef.current, {
        topPadding: 14,
        bottomPadding: 26,
      });
    }
  }, [mtfIsFalse, smartAutoScroll, question.id]);
  switch (question.type) {
    case "multiple_choice": {
      const selectedId =
        value?.type === "multiple_choice" ? value.choiceId : "";
      const correctChoiceId = question.answer.correctChoiceId;
      const indexedChoices = question.choices.map((choice, idx) => ({
        choice,
        idx,
      }));
      const wrongPickId =
        feedback !== null && selectedId && selectedId !== correctChoiceId
          ? selectedId
          : null;
      const isKeptChoice = (id: string) =>
        id === correctChoiceId || id === wrongPickId;
      // Visual order once settled: wrong pick (if any), correct answer, feedback,
      // then the rest. CSS `order` is used so DOM nodes never move.
      const settledOrder = (id: string, originalIdx: number) => {
        if (id === wrongPickId) return 0;
        if (id === correctChoiceId) return wrongPickId ? 1 : 0;
        return 10 + originalIdx;
      };
      const entries: Array<{
        key: string;
        node: React.ReactNode;
        order: number;
        fading: boolean;
        collapsed: boolean;
      }> = [];

      indexedChoices.forEach(({ choice, idx }) => {
        const isSelected = selectedId === choice.id;
        const isCorrectChoice =
          feedback !== null && choice.id === question.answer.correctChoiceId;
        const isWrongSelected =
          feedback !== null && isSelected && !isCorrectChoice;
        // Spell out which option is which so "correct" vs. "picked" never look alike.
        const choiceLabel = isCorrectChoice
          ? isSelected
            ? "Your answer · Correct"
            : "Correct answer"
          : isWrongSelected
            ? "Your answer"
            : null;

        const button = (
          <button
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() =>
              onChange({ type: "multiple_choice", choiceId: choice.id })
            }
            className={cn(
              "flex w-full items-center gap-3.5 rounded-[16px] border p-4 text-left transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.99] disabled:active:scale-100 min-h-[52px] cursor-pointer disabled:cursor-default",
              isCorrectChoice
                ? "border-success bg-success-soft text-foreground"
                : isWrongSelected
                  ? "folio-feedback-shake border-dashed border-destructive/70 bg-transparent text-muted-foreground"
                  : isSelected
                    ? "border-brand bg-brand-soft/60 text-foreground"
                    : cn(
                        "border-border bg-card text-foreground",
                        !disabled &&
                          "hover:border-border-strong hover:bg-surface-subtle"
                      )
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold border transition-[color,background-color,border-color,transform] duration-150",
                isCorrectChoice
                  ? "border-success bg-success text-white"
                  : isWrongSelected
                    ? "border-destructive/70 bg-transparent text-destructive-text"
                    : isSelected
                      ? "border-brand bg-brand text-brand-foreground"
                      : "border-border bg-surface-subtle text-muted-foreground"
              )}
            >
              {OPTION_LETTERS[idx] ?? idx + 1}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={cn(
                  "text-sm sm:text-[15px] leading-relaxed",
                  isWrongSelected &&
                    "line-through decoration-destructive/70 decoration-[1.5px]"
                )}
              >
                {choice.text}
              </span>
              {choiceLabel ? (
                <span
                  className={cn(
                    "text-[10.5px] font-semibold uppercase tracking-[0.06em]",
                    isCorrectChoice
                      ? "text-success-text"
                      : "text-destructive-text"
                  )}
                >
                  {choiceLabel}
                </span>
              ) : null}
            </span>
            {isCorrectChoice ? (
              <CheckCircle2
                className="folio-icon-pop h-5 w-5 shrink-0 text-success"
                aria-label="Correct option"
              />
            ) : isWrongSelected ? (
              <XCircle
                className="folio-icon-pop h-5 w-5 shrink-0 text-destructive"
                aria-label="Incorrect selection"
              />
            ) : null}
          </button>
        );

        const hidden = !isKeptChoice(choice.id);
        entries.push({
          key: choice.id,
          node: button,
          order: isPromoted ? settledOrder(choice.id, idx) : idx,
          fading: isFadingOthers && hidden,
          collapsed: isPromoted && hidden,
        });
      });
      if (hasFeedbackSlot) {
        entries.push({
          key: FEEDBACK_SLOT_KEY,
          node: promotedFeedback,
          order: isPromoted ? 2 : 9,
          fading: false,
          collapsed: false,
        });
      }

      const firstVisibleKey = [...entries]
        .filter((entry) => !entry.collapsed)
        .sort((a, b) => a.order - b.order)[0]?.key;

      return (
        <div
          ref={choiceListRef}
          role="radiogroup"
          aria-label="Answer choices"
          className="flex flex-col"
        >
          {entries.map((entry) => (
            <div
              key={`${question.id}:${entry.key}`}
              ref={registerChoiceNode(entry.key)}
              data-collapsed={entry.collapsed ? "true" : undefined}
              data-rank={Math.min(entry.order, 2)}
              aria-hidden={entry.fading || undefined}
              inert={entry.fading}
              style={{
                order: entry.order,
                transitionDuration: `${FADE_OTHERS_MS}ms`,
                transitionTimingFunction: "ease-out",
              }}
              className={cn(
                "transition-opacity will-change-transform motion-reduce:transition-none",
                entry.collapsed
                  ? "mt-0 h-0 overflow-hidden opacity-0"
                  : cn(
                      entry.fading ? "opacity-0" : "opacity-100",
                      entry.key !== firstVisibleKey && "mt-2.5"
                    )
              )}
            >
              {entry.node}
            </div>
          ))}
        </div>
      );
    }

    case "identification": {
      const text = value?.type === "identification" ? value.text : "";
      return (
        <div className="space-y-2.5">
          <Label htmlFor={`id-answer-${question.id}`} className="text-sm font-medium">
            Your answer
          </Label>
          <Input
            id={`id-answer-${question.id}`}
            type="text"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            value={text}
            onChange={(e) =>
              onChange({ type: "identification", text: e.target.value })
            }
            placeholder="Type your exact answer..."
            className="h-12 text-base"
          />
          {question.answer.caseSensitive ? (
            <p className="text-xs text-highlight-text">
              Case-sensitive notation applies (e.g., chemical formulas or symbols).
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Extra spaces and capitalization are normalized automatically.
            </p>
          )}
        </div>
      );
    }

    case "true_or_false": {
      const selected =
        value?.type === "true_or_false" ? value.value : undefined;
      const options: Array<{ label: string; val: boolean }> = [
        { label: "True", val: true },
        { label: "False", val: false },
      ];

      return (
        <div
          role="radiogroup"
          aria-label="True or False"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          {options.map((opt) => {
            const isSelected = selected === opt.val;
            const isCorrectOpt =
              feedback !== null && question.answer.correct === opt.val;
            const isWrongSelected =
              feedback !== null && isSelected && !isCorrectOpt;

            return (
              <button
                key={opt.label}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={disabled}
                onClick={() =>
                  onChange({ type: "true_or_false", value: opt.val })
                }
                className={cn(
                  "flex items-center justify-between rounded-[16px] border px-5 py-4 text-left text-base font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] disabled:active:scale-100 min-h-[56px] cursor-pointer disabled:cursor-default",
                  isCorrectOpt
                    ? "border-success bg-success-soft text-foreground"
                    : isWrongSelected
                      ? "folio-feedback-shake border-destructive bg-destructive-soft text-foreground"
                      : isSelected
                        ? "border-brand bg-brand-soft/60 text-brand-text"
                        : cn(
                            "border-border bg-card text-foreground",
                            !disabled &&
                              "hover:border-border-strong hover:bg-surface-subtle"
                          )
                )}
              >
                <span>{opt.label}</span>
                {isCorrectOpt ? (
                  <CheckCircle2 className="folio-icon-pop h-5 w-5 text-success" aria-hidden="true" />
                ) : isWrongSelected ? (
                  <XCircle className="folio-icon-pop h-5 w-5 text-destructive" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      );
    }

    case "modified_true_or_false": {
      const current =
        value?.type === "modified_true_or_false"
          ? value
          : { type: "modified_true_or_false" as const, isTrue: undefined, correction: "" };
      const options: Array<{ label: string; val: boolean }> = [
        { label: "True", val: true },
        { label: "False (enter correction)", val: false },
      ];

      return (
        <div className="space-y-4">
          {question.choices?.underlinedTerm ? (
            <div className="rounded-[14px] border border-border bg-surface-subtle px-4 py-2.5 text-sm">
              <span className="text-muted-foreground">Highlighted term to evaluate: </span>
              <span className="font-semibold underline decoration-brand decoration-2 underline-offset-4 text-foreground">
                {question.choices.underlinedTerm}
              </span>
            </div>
          ) : null}

          <div
            role="radiogroup"
            aria-label="True or False statement evaluation"
            className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2"
          >
            {options.map((opt) => {
              const isSelected = current.isTrue === opt.val;
              const isCorrectOpt =
                feedback !== null && question.answer.isTrue === opt.val;
              const isWrongSelected =
                feedback !== null && isSelected && !isCorrectOpt;
              const showCorrection = !opt.val && isSelected;

              return (
                <div
                  key={opt.label}
                  ref={showCorrection ? mtfCorrectionRef : undefined}
                  className={cn(
                    "overflow-hidden rounded-[16px] border transition-[color,background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    isCorrectOpt
                      ? "border-success bg-success-soft text-foreground"
                      : isWrongSelected
                        ? "folio-feedback-shake border-destructive bg-destructive-soft text-foreground"
                        : isSelected
                          ? "border-brand bg-brand-soft/60 text-brand-text"
                          : cn(
                              "border-border bg-card text-foreground",
                              !disabled &&
                                "hover:border-border-strong hover:bg-surface-subtle"
                            )
                  )}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        type: "modified_true_or_false",
                        isTrue: opt.val,
                        correction: opt.val ? "" : current.correction,
                      })
                    }
                    className="flex min-h-[56px] w-full items-center justify-between rounded-[16px] px-5 py-4 text-left text-sm font-medium transition-transform duration-150 active:scale-[0.985] disabled:active:scale-100 cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:text-base"
                  >
                    <span>{showCorrection ? "False" : opt.label}</span>
                    {isCorrectOpt ? (
                      <CheckCircle2 className="folio-icon-pop h-5 w-5 text-success shrink-0" aria-hidden="true" />
                    ) : isWrongSelected ? (
                      <XCircle className="folio-icon-pop h-5 w-5 text-destructive shrink-0" aria-hidden="true" />
                    ) : null}
                  </button>

                  {showCorrection ? (
                    <div className="folio-panel-reveal px-4 pb-4">
                      <Input
                        ref={mtfInputRef}
                        id={`mtf-corr-${question.id}`}
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        disabled={disabled}
                        aria-label="Correction: the word or phrase that makes the statement true"
                        value={current.correction}
                        onChange={(e) =>
                          onChange({
                            type: "modified_true_or_false",
                            isTrue: false,
                            correction: e.target.value,
                          })
                        }
                        placeholder="Type the correct term..."
                        className="h-12 bg-card text-base text-foreground"
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case "enumeration": {
      const count = question.answer.items.length;
      const entries =
        value?.type === "enumeration"
          ? Array.from({ length: count }, (_, i) => value.entries[i] ?? "")
          : Array.from({ length: count }, () => "");

      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Provide {count} {count === 1 ? "item" : "items"}.
            </span>
            <span className="font-medium text-foreground">
              {question.answer.ordered
                ? "Order matters (enter sequentially)"
                : "Any order accepted"}
            </span>
          </div>

          <div className="space-y-2.5">
            {entries.map((entry, idx) => {
              const itemOk = feedback?.itemResults?.[idx];
              return (
                <div key={idx} className="flex items-center gap-3">
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
                      itemOk === true
                        ? "border-success bg-success-soft text-success-text"
                        : itemOk === false
                          ? "border-destructive bg-destructive-soft text-destructive-text"
                          : "border-border bg-surface-subtle text-muted-foreground"
                    )}
                  >
                    {idx + 1}
                  </span>
                  <Input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={disabled}
                    aria-label={`Item ${idx + 1}`}
                    value={entry}
                    onChange={(e) => {
                      const next = [...entries];
                      next[idx] = e.target.value;
                      onChange({ type: "enumeration", entries: next });
                    }}
                    placeholder={
                      question.answer.ordered
                        ? `Step or item #${idx + 1}`
                        : `Enter item ${idx + 1}`
                    }
                    className="h-11 text-sm sm:text-base"
                  />
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case "matching": {
      const pairs = value?.type === "matching" ? value.pairs : {};
      // Each option can be used once, unless the answer key itself reuses an
      // option (then hiding it would make the question unanswerable).
      const keyOptionIds = Object.values(question.answer.pairs);
      const allowReuse = new Set(keyOptionIds).size < keyOptionIds.length;

      return (
        <div>
          <div className="space-y-2.5">
            {question.choices.prompts.map((prompt, idx) => {
              const selectedOpt = pairs[prompt.id] ?? "";
              const pairOk = feedback?.pairResults?.[prompt.id];
              const usedElsewhere = new Set(
                Object.entries(pairs)
                  .filter(([pid, oid]) => pid !== prompt.id && oid)
                  .map(([, oid]) => oid)
              );
              const visibleOptions = allowReuse
                ? question.choices.options
                : question.choices.options.filter(
                    (opt) => !usedElsewhere.has(opt.id)
                  );

              return (
                <div
                  key={prompt.id}
                  className={cn(
                    "grid grid-cols-1 gap-2.5 rounded-[16px] border p-3.5 sm:grid-cols-12 sm:items-center",
                    pairOk === true
                      ? "border-success bg-success-soft/60"
                      : pairOk === false
                        ? "border-destructive bg-destructive-soft/60"
                        : "border-border bg-surface-subtle/50"
                  )}
                >
                  <div className="flex items-center gap-2.5 sm:col-span-6">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold text-muted-foreground">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-medium text-foreground">
                      {prompt.text}
                    </span>
                  </div>

                  <div className="sm:col-span-6">
                    <Select
                      disabled={disabled}
                      value={selectedOpt}
                      onValueChange={(optId) => {
                        if (optId === MATCHING_CLEAR_VALUE) {
                          const rest = { ...pairs };
                          delete rest[prompt.id];
                          onChange({ type: "matching", pairs: rest });
                          return;
                        }
                        onChange({
                          type: "matching",
                          pairs: { ...pairs, [prompt.id]: optId },
                        });
                      }}
                    >
                      <SelectTrigger
                        aria-label={`Select match for ${prompt.text}`}
                        className="h-10 bg-card"
                      >
                        <SelectValue placeholder="Choose match..." />
                      </SelectTrigger>
                      <SelectContent>
                        {selectedOpt ? (
                          <SelectItem
                            value={MATCHING_CLEAR_VALUE}
                            className="text-muted-foreground"
                          >
                            Clear selection
                          </SelectItem>
                        ) : null}
                        {visibleOptions.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id}>
                            {opt.text}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }
  }
}
