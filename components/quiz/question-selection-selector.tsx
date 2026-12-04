"use client";

import * as React from "react";
import {
  MistakesIcon,
  RotationBalancedIcon,
  RotationRandomIcon,
  RotationUnseenIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import type { QuizSelectionMode } from "@/types/quiz";
import type { PoolCoverageSummary } from "@/lib/quiz/rotation";
import { cn } from "@/lib/utils";

interface SelectionModeOption {
  id: QuizSelectionMode;
  label: string;
  description: string;
  icon: FolionIconComponent;
  iconToneClass: string;
}

export const SELECTION_MODE_LABELS: Record<QuizSelectionMode, string> = {
  randomized: "Randomized",
  unseen_first: "Unseen first",
  mistakes_first: "Mistakes first",
  balanced_coverage: "Balanced coverage",
};

const SELECTION_MODE_OPTIONS: readonly SelectionModeOption[] = [
  {
    id: "randomized",
    label: "Randomized",
    description: "Random questions from your selected topics.",
    icon: RotationRandomIcon,
    iconToneClass: "text-brand-text",
  },
  {
    id: "unseen_first",
    label: "Unseen first",
    description: "Prioritize questions you haven't answered yet.",
    icon: RotationUnseenIcon,
    iconToneClass: "text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "mistakes_first",
    label: "Mistakes first",
    description: "Focus on previously incorrect answers.",
    icon: MistakesIcon,
    iconToneClass: "text-highlight-text",
  },
  {
    id: "balanced_coverage",
    label: "Balanced coverage",
    description: "Distribute questions across selected topics.",
    icon: RotationBalancedIcon,
    iconToneClass: "text-sky-600 dark:text-sky-400",
  },
] as const;

export interface QuestionSelectionSelectorProps {
  value: QuizSelectionMode;
  onChange: (next: QuizSelectionMode) => void;
  coverage: PoolCoverageSummary;
  /** When mounted inside an AdaptiveSheet modal, omits the outer card border/padding. */
  embedded?: boolean;
  className?: string;
}

/**
 * Compact 2x2 Smart Question Rotation selector with an understated pool
 * coverage progress bar, using Folion's borderless duotone icons and
 * keyboard-accessible radiogroup semantics.
 */
export function QuestionSelectionSelector({
  value,
  onChange,
  coverage,
  embedded = false,
  className,
}: QuestionSelectionSelectorProps) {
  const headingId = React.useId();

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % SELECTION_MODE_OPTIONS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex =
        (index - 1 + SELECTION_MODE_OPTIONS.length) %
        SELECTION_MODE_OPTIONS.length;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const nextOpt = SELECTION_MODE_OPTIONS[nextIndex];
      if (nextOpt) onChange(nextOpt.id);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        !embedded && "rounded-[20px] border border-border bg-card p-5 sm:px-6 sm:py-5",
        className
      )}
    >
      {/* Header + Compact Coverage Indicator */}
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3
          id={headingId}
          className="text-[0.95rem] font-semibold tracking-[-0.01em] text-foreground"
        >
          Question selection
        </h3>

        {coverage.total > 0 ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span>
              <span className="font-medium text-foreground/90">
                {coverage.reviewed}
              </span>{" "}
              of {coverage.total} reviewed
            </span>
            <span aria-hidden="true" className="text-border-strong">
              ·
            </span>
            <span className="font-medium text-brand-text">
              {coverage.unseen} unseen
            </span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">0 available</span>
        )}
      </div>

      {/* Subtle Pool Coverage Progress Hairline */}
      {coverage.total > 0 ? (
        <div
          aria-label={`Question pool coverage: ${coverage.reviewed} of ${coverage.total} reviewed`}
          className="mb-4 h-1 w-full overflow-hidden rounded-full bg-surface-subtle"
        >
          <div
            style={{ width: `${coverage.percentage}%` }}
            className="h-full rounded-full bg-brand/80 transition-[width] duration-300 ease-out motion-reduce:transition-none"
          />
        </div>
      ) : null}

      {/* Compact 2x2 Rotation Strategy Grid */}
      <div
        role="radiogroup"
        aria-labelledby={headingId}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
      >
        {SELECTION_MODE_OPTIONS.map((option, index) => {
          const Icon = option.icon;
          const selected = value === option.id;
          const showMistakeCount =
            option.id === "mistakes_first" && coverage.mistakesInScope > 0;

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(option.id)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={cn(
                "group relative flex min-h-[86px] flex-col justify-between rounded-[16px] border p-3.5 text-left transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                selected
                  ? "border-brand bg-brand-soft/55 shadow-[0_0_0_1px_var(--accent-brand-soft)]"
                  : "border-border bg-surface-subtle/40 hover:border-border-strong hover:bg-surface-subtle/75"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <Icon
                  className={cn(
                    "h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-[1.04] motion-reduce:transform-none",
                    option.iconToneClass
                  )}
                  aria-hidden="true"
                />

                {/* Tactile Selection Indicator Ring */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors duration-150",
                    selected
                      ? "border-brand bg-brand/15"
                      : "border-border-strong bg-transparent group-hover:border-muted-foreground/60"
                  )}
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full bg-brand transition-transform duration-150",
                      selected ? "scale-100 opacity-100" : "scale-0 opacity-0"
                    )}
                  />
                </span>
              </div>

              <div className="mt-2.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "text-[13.5px] font-semibold tracking-[-0.01em] transition-colors",
                      selected ? "text-brand-text" : "text-foreground"
                    )}
                  >
                    {option.label}
                  </span>
                  {showMistakeCount ? (
                    <span className="text-[11px] font-medium text-highlight-text tabular-nums">
                      ({coverage.mistakesInScope})
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                  {option.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
