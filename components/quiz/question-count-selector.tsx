"use client";

import * as React from "react";
import {
  MAX_SESSION_QUESTIONS,
  QUESTION_COUNT_PRESETS,
  clampQuestionCount,
  computeQuestionCountBounds,
  computeSliderFillPercent,
  computeSliderTicks,
} from "@/lib/quiz/question-count";
import { cn } from "@/lib/utils";

export interface QuestionCountSelectorProps {
  /** Requested question count (clamped automatically against active availability). */
  value: number;
  /** Actual total eligible questions matching current filters (Subject, Topics, Types, etc.). */
  availableCount: number;
  /** True briefly only when loading uncached topic question types for the first time. */
  loadingAvailability?: boolean;
  /** Invoked synchronously whenever the user updates the question count via any control. */
  onChange: (nextCount: number) => void;
  /** When mounted inside an AdaptiveSheet modal, omits the outer card border/padding. */
  embedded?: boolean;
  className?: string;
}

/**
 * Compact, real-time synchronized Question Count control matching the exact
 * two-row structure of `Question count.html`, integrated with folionz semantic
 * theme tokens and zero unnecessary network calls.
 */
export function QuestionCountSelector({
  value,
  availableCount,
  loadingAvailability = false,
  onChange,
  embedded = false,
  className,
}: QuestionCountSelectorProps) {
  const inputId = React.useId();
  const sliderId = React.useId();
  const [customDraft, setCustomDraft] = React.useState<string | null>(null);

  const bounds = computeQuestionCountBounds(availableCount);
  const { totalAvailable, maximumQuestions, hasQuestions, isCappedAtSessionLimit } =
    bounds;

  const effectiveValue = clampQuestionCount(value, maximumQuestions);
  const fillPercent = computeSliderFillPercent(effectiveValue, maximumQuestions);
  const ticks = computeSliderTicks(maximumQuestions);

  const displayedInputValue =
    customDraft !== null ? customDraft : String(effectiveValue);

  const commitCount = (next: number) => {
    const clamped = clampQuestionCount(next, maximumQuestions);
    setCustomDraft(null);
    onChange(clamped);
  };

  const handleCustomInputChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const raw = event.target.value;
    if (raw === "") {
      setCustomDraft("");
      return;
    }

    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      return;
    }

    const clamped = clampQuestionCount(parsed, maximumQuestions);
    if (parsed > maximumQuestions) {
      setCustomDraft(String(clamped));
    } else {
      setCustomDraft(raw);
    }
    onChange(clamped);
  };

  const handleCustomInputBlur = () => {
    setCustomDraft(null);
  };

  const handleCustomInputKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      setCustomDraft(null);
      event.currentTarget.blur();
    }
  };

  const handleSliderChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = Number.parseInt(event.target.value, 10);
    if (Number.isNaN(parsed)) return;
    commitCount(parsed);
  };

  const isAtMax = hasQuestions && effectiveValue === maximumQuestions;
  const sliderDisabled = maximumQuestions <= 1;

  return (
    <section
      aria-labelledby={`${inputId}-heading`}
      className={cn(
        "folio-qc-surface",
        !embedded && "rounded-[24px] border border-border bg-card p-5 sm:px-6 sm:py-5",
        className
      )}
    >
      {/* Top Section: Heading + Dynamic Total Available + 6 Preset Buttons */}
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3
          id={`${inputId}-heading`}
          className="font-editorial text-[24px] sm:text-[28px] font-normal leading-[1.1] tracking-[-0.01em] text-foreground"
        >
          Question count
        </h3>

        <span
          aria-live="polite"
          className="text-[0.84rem] text-muted-foreground tabular-nums"
        >
          {loadingAvailability ? (
            "Checking availability..."
          ) : (
            <>
              <span className="font-medium text-foreground/90">
                {totalAvailable}
              </span>{" "}
              available
              {isCappedAtSessionLimit ? (
                <span className="text-subtle-foreground">
                  {" "}
                  · max {MAX_SESSION_QUESTIONS}/session
                </span>
              ) : null}
            </>
          )}
        </span>
      </div>

      <div
        role="group"
        aria-label="Question count presets"
        className="folio-qc-presets"
      >
        {QUESTION_COUNT_PRESETS.map((preset) => {
          const disabled = !hasQuestions || preset > maximumQuestions;
          const active = hasQuestions && effectiveValue === preset;
          return (
            <button
              key={preset}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => commitCount(preset)}
              className="folio-qc-chip"
            >
              {preset}
            </button>
          );
        })}
      </div>

      {/* Bottom Section: Custom + Max | Synchronized Slider | Session Size */}
      <div className="folio-qc-bottom">
        {/* Left: Compact Custom Input + Dynamic Max Button */}
        <div>
          <label
            htmlFor={inputId}
            className="mb-2 block text-xs font-medium text-muted-foreground"
          >
            Custom
          </label>
          <div className="flex items-center gap-2.5">
            <input
              id={inputId}
              type="number"
              inputMode="numeric"
              min={hasQuestions ? 1 : 0}
              max={maximumQuestions}
              disabled={!hasQuestions}
              value={displayedInputValue}
              onChange={handleCustomInputChange}
              onBlur={handleCustomInputBlur}
              onKeyDown={handleCustomInputKeyDown}
              aria-label="Custom question count"
              className="folio-qc-number"
            />
            <button
              type="button"
              disabled={!hasQuestions}
              data-active={isAtMax ? "true" : "false"}
              onClick={() => commitCount(maximumQuestions)}
              className="folio-qc-max"
            >
              Max ({maximumQuestions})
            </button>
          </div>
        </div>

        {/* Center (Full-width row 2 on mobile): Interactive Slider + Dynamic Markers */}
        <div className="folio-qc-slider-wrap">
          <input
            id={sliderId}
            type="range"
            min={hasQuestions ? 1 : 0}
            max={maximumQuestions}
            step={1}
            disabled={sliderDisabled}
            value={effectiveValue}
            onChange={handleSliderChange}
            aria-label="Question count slider"
            aria-valuemin={hasQuestions ? 1 : 0}
            aria-valuemax={maximumQuestions}
            aria-valuenow={effectiveValue}
            style={{ "--qc-fill": `${fillPercent}%` } as React.CSSProperties}
            className="folio-qc-slider"
          />
          <div
            aria-hidden="true"
            className="mt-2 flex items-center justify-between text-[0.72rem] text-muted-foreground tabular-nums"
          >
            <span>{ticks.minLabel}</span>
            {ticks.midLabel ? <span>{ticks.midLabel}</span> : null}
            <span>{ticks.maxLabel}</span>
          </div>
        </div>

        {/* Right: Prominent Session Size Indicator */}
        <div className="folio-qc-size">
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">
            Session size
          </div>
          <div className="folio-qc-size-number">{effectiveValue}</div>
          <div className="mt-1 text-[0.78rem] text-muted-foreground">
            {effectiveValue === 1 ? "question" : "questions"}
          </div>
        </div>
      </div>
    </section>
  );
}
