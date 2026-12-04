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

interface QuestionInputProps {
  question: QuestionRecord;
  value: QuizUserAnswer | undefined;
  onChange: (next: QuizUserAnswer) => void;
  disabled?: boolean;
  feedback?: QuestionCheckResult | null;
  smartAutoScroll?: boolean;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

export function QuestionInput({
  question,
  value,
  onChange,
  disabled = false,
  feedback = null,
  smartAutoScroll = true,
}: QuestionInputProps) {
  const mtfCorrectionRef = React.useRef<HTMLDivElement | null>(null);
  const mtfIsFalse =
    question.type === "modified_true_or_false" &&
    value?.type === "modified_true_or_false" &&
    value.isTrue === false;
  const prevMtfFalseRef = React.useRef(mtfIsFalse);

  React.useEffect(() => {
    const justExpandedCorrection = mtfIsFalse && !prevMtfFalseRef.current;
    prevMtfFalseRef.current = mtfIsFalse;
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

      return (
        <div role="radiogroup" aria-label="Answer choices" className="space-y-2.5">
          {question.choices.map((choice, idx) => {
            const isSelected = selectedId === choice.id;
            const isCorrectChoice =
              feedback !== null && choice.id === question.answer.correctChoiceId;
            const isWrongSelected =
              feedback !== null && isSelected && !isCorrectChoice;

            return (
              <button
                key={choice.id}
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
                      ? "folio-feedback-shake border-destructive bg-destructive-soft text-foreground"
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
                        ? "border-destructive bg-destructive text-white"
                        : isSelected
                          ? "border-brand bg-brand text-brand-foreground"
                          : "border-border bg-surface-subtle text-muted-foreground"
                  )}
                >
                  {OPTION_LETTERS[idx] ?? idx + 1}
                </span>
                <span className="flex-1 text-sm sm:text-[15px] leading-relaxed">
                  {choice.text}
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
          })}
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
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {options.map((opt) => {
              const isSelected = current.isTrue === opt.val;
              const isCorrectOpt =
                feedback !== null && question.answer.isTrue === opt.val;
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
                    onChange({
                      type: "modified_true_or_false",
                      isTrue: opt.val,
                      correction: opt.val ? "" : current.correction,
                    })
                  }
                  className={cn(
                    "flex items-center justify-between rounded-[16px] border px-5 py-4 text-left text-sm sm:text-base font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] disabled:active:scale-100 min-h-[56px] cursor-pointer disabled:cursor-default",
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
                    <CheckCircle2 className="folio-icon-pop h-5 w-5 text-success shrink-0" aria-hidden="true" />
                  ) : isWrongSelected ? (
                    <XCircle className="folio-icon-pop h-5 w-5 text-destructive shrink-0" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {current.isTrue === false ? (
            <div ref={mtfCorrectionRef} className="folio-panel-reveal space-y-2">
              <Label htmlFor={`mtf-corr-${question.id}`} className="text-sm font-medium">
                Replacement term or correction
              </Label>
              <Input
                id={`mtf-corr-${question.id}`}
                type="text"
                autoComplete="off"
                spellCheck={false}
                disabled={disabled}
                value={current.correction}
                onChange={(e) =>
                  onChange({
                    type: "modified_true_or_false",
                    isTrue: false,
                    correction: e.target.value,
                  })
                }
                placeholder="Type the word or phrase that makes the statement true..."
                className="h-12 text-base"
              />
            </div>
          ) : null}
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

      return (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Pair each prompt on the left with its corresponding match on the right.
          </p>
          <div className="space-y-2.5">
            {question.choices.prompts.map((prompt, idx) => {
              const selectedOpt = pairs[prompt.id] ?? "";
              const pairOk = feedback?.pairResults?.[prompt.id];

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
                      onValueChange={(optId) =>
                        onChange({
                          type: "matching",
                          pairs: { ...pairs, [prompt.id]: optId },
                        })
                      }
                    >
                      <SelectTrigger
                        aria-label={`Select match for ${prompt.text}`}
                        className="h-10 bg-card"
                      >
                        <SelectValue placeholder="Choose match..." />
                      </SelectTrigger>
                      <SelectContent>
                        {question.choices.options.map((opt) => (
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
