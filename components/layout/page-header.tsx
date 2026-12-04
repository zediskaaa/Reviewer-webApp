import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Global 4px-based layout spacing primitives for Folion.
 *
 * Scale:
 * - gap-1 (4px):  Closely related elements (heading + subtitle)
 * - gap-2 (8px):  Icons, labels, compact controls
 * - gap-3 (12px): Related components and button groups
 * - gap-4 (16px): Standard mobile container gaps
 * - md:gap-5 (20px): Tablet container gaps
 * - lg:gap-6 (24px): Desktop container gaps
 * - gap-8 (32px): Major section separation
 */
export const PAGE_STACK_CLASS = "flex flex-col gap-4 md:gap-5 lg:gap-6";
export const CARD_GRID_GAP_CLASS = "gap-4 md:gap-5 lg:gap-6";
export const SECTION_STACK_CLASS = "flex flex-col gap-6 md:gap-7 lg:gap-8";
export const PRIMARY_ACTION_BUTTON_CLASS = "h-11 w-full sm:h-10 sm:w-auto";

interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: React.ReactNode;
  meta?: React.ReactNode;
  /** Compact borderless utility control aligned to the top-right of the heading row on mobile and inline with actions on desktop */
  headerAction?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  meta,
  headerAction,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between md:gap-4",
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {eyebrow ? <div className="mb-1">{eyebrow}</div> : null}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] leading-tight text-foreground break-words">
              {title}
            </h1>
            {meta ? (
              <div className="flex flex-wrap items-center gap-2">{meta}</div>
            ) : null}
          </div>
          {headerAction ? (
            <div className="flex items-center shrink-0 sm:hidden">
              {headerAction}
            </div>
          ) : null}
        </div>
        {description ? (
          <p className="text-sm text-muted-foreground leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>

      {headerAction || actions ? (
        <div
          className={cn(
            "flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:shrink-0",
            !actions && "hidden sm:flex"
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
