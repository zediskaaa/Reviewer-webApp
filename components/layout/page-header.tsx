import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Global 4px-based layout spacing primitives for Folionz.
 *
 * Scale:
 * - gap-1 (4px):  Closely related elements (heading + subtitle)
 * - gap-2 (8px):  Icons, labels, compact controls
 * - gap-3 (12px): Related components and button groups
 * - gap-4 (16px): Between cards
 * - gap-8 (32px): Between sections
 */
export const PAGE_STACK_CLASS = "flex flex-col gap-6 lg:gap-8";
export const CARD_GRID_GAP_CLASS = "gap-4";
export const SECTION_STACK_CLASS = "flex flex-col gap-8";
export const PRIMARY_ACTION_BUTTON_CLASS =
  "h-11 w-full sm:w-auto";

interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: React.ReactNode;
  meta?: React.ReactNode;
  /** Compact borderless utility control aligned to the top-right of the heading row on mobile and inline with actions on desktop */
  headerAction?: React.ReactNode;
  actions?: React.ReactNode;
  /** Visibility/layout of the secondary action row, including its flex gap. */
  actionsClassName?: string;
  className?: string;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  meta,
  headerAction,
  actions,
  actionsClassName,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between md:gap-4",
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {eyebrow ? (
          <div className="mb-3 flex">
            {eyebrow}
          </div>
        ) : null}

        <div
          className={cn(
            headerAction
              ? "flex items-center justify-between gap-2"
              : "flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between"
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="font-editorial text-[34px] sm:text-[44px] font-normal leading-[1.05] tracking-[-0.015em] text-foreground break-words">
              {title}
            </h1>
            {meta && !headerAction ? (
              <div className="flex flex-wrap items-center gap-2">
                {meta}
              </div>
            ) : null}
            {meta && headerAction ? (
              <div className="hidden sm:flex sm:flex-wrap sm:items-center sm:gap-2">
                {meta}
              </div>
            ) : null}
          </div>

          {headerAction ? (
            <div className="flex items-center justify-self-end shrink-0 sm:hidden">
              {headerAction}
            </div>
          ) : null}
        </div>

        {meta && headerAction ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 sm:hidden">
            {meta}
          </div>
        ) : null}

        {description ? (
          <p className="max-w-[60ch] pt-1 text-[15px] text-muted-foreground leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>

      {headerAction || actions ? (
        <div
          className={cn(
            "flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:shrink-0",
            !actions && "hidden sm:flex",
            actionsClassName
          )}
        >
          {headerAction ? (
            <div className="hidden sm:flex sm:items-center shrink-0">
              {headerAction}
            </div>
          ) : null}
          {actions}
        </div>
      ) : null}
    </div>
  );
}
