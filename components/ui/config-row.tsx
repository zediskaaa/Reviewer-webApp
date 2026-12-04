"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ConfigRowGroupProps {
  /** Optional subtle group heading rendered above the card. */
  heading?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Native Settings-style container grouping compact configuration rows with
 * crisp hairline dividers and zero redundant nested card borders.
 */
export function ConfigRowGroup({
  heading,
  children,
  className,
}: ConfigRowGroupProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {heading ? (
        <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
          {heading}
        </p>
      ) : null}
      <div className="overflow-hidden rounded-[20px] border border-border bg-card divide-y divide-border/75">
        {children}
      </div>
    </div>
  );
}

export interface ConfigRowProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "value"> {
  label: string;
  /** Concise right-aligned current value summary (e.g., "All 12 topics", "20 questions"). */
  value: React.ReactNode;
  /** Optional subtle muted caption beneath the label when extra context is helpful. */
  hint?: string;
  /** Borderless duotone icon rendered on the left. */
  icon?: React.ComponentType<{ className?: string }>;
  /** Visual emphasis for the right-aligned value summary. */
  tone?: "default" | "accent" | "destructive";
  /** Show trailing chevron indicator (default: true). */
  showChevron?: boolean;
}

/**
 * Compact, native-feeling interactive configuration row:
 * [ Icon ] Label                               Current value >
 */
export const ConfigRow = React.forwardRef<HTMLButtonElement, ConfigRowProps>(
  function ConfigRow(
    {
      label,
      value,
      hint,
      icon: Icon,
      tone = "default",
      showChevron = true,
      disabled,
      className,
      type = "button",
      ...props
    },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        className={cn(
          "group flex w-full min-h-[54px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5",
          disabled
            ? "opacity-45 cursor-not-allowed"
            : "cursor-pointer hover:bg-surface-subtle/55 active:bg-surface-subtle/80",
          className
        )}
        {...props}
      >
        <span className="flex min-w-0 items-center gap-3">
          {Icon ? (
            <Icon
              className="h-[18px] w-[18px] shrink-0 text-brand-text"
              aria-hidden="true"
            />
          ) : null}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-foreground">
              {label}
            </span>
            {hint ? (
              <span className="mt-0.5 block truncate text-xs text-subtle-foreground">
                {hint}
              </span>
            ) : null}
          </span>
        </span>

        <span className="flex max-w-[54%] shrink-0 items-center gap-1.5">
          <span
            className={cn(
              "truncate text-[13px] tabular-nums",
              tone === "destructive"
                ? "font-medium text-destructive-text"
                : tone === "accent"
                  ? "font-medium text-brand-text"
                  : cn(
                      "text-muted-foreground transition-colors",
                      !disabled && "group-hover:text-foreground"
                    )
            )}
          >
            {value}
          </span>
          {showChevron ? (
            <ChevronRight
              className={cn(
                "h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150",
                !disabled &&
                  "group-hover:translate-x-0.5 group-hover:text-foreground"
              )}
              aria-hidden="true"
            />
          ) : null}
        </span>
      </button>
    );
  }
);
