import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Global 4px-based layout spacing primitives for Folionz.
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
export const PRIMARY_ACTION_BUTTON_CLASS =
  "h-11 w-[min(calc(100%-2.5rem),17rem)] mx-auto sm:mx-0 sm:h-10 sm:w-auto";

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
        "-mt-1 flex flex-col gap-2.5 sm:mt-0 sm:flex-row sm:items-end sm:justify-between md:gap-4",
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {eyebrow ? (
          <div className="mb-1 flex justify-center sm:justify-start">
            {eyebrow}
          </div>
        ) : null}

        <div
          className={cn(
            headerAction
              ? "grid grid-cols-[1fr_auto_1fr] items-center gap-1 sm:flex sm:items-center sm:justify-between sm:gap-2"
              : "flex flex-col items-center gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2"
          )}
        >
          {headerAction ? (
            <span className="sm:hidden" aria-hidden="true" />
          ) : null}

          <div className="flex min-w-0 flex-wrap items-center justify-center gap-2 sm:justify-start">
            <h1 className="text-center text-[22px] sm:text-left sm:text-[28px] font-semibold tracking-[-0.025em] leading-tight text-foreground break-words">
              {title}
            </h1>
            {meta && !headerAction ? (
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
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
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:hidden">
            {meta}
          </div>
        ) : null}

        {description ? (
          <p className="text-center text-sm text-muted-foreground leading-relaxed sm:text-left">
            {description}
          </p>
        ) : null}
      </div>

      {headerAction || actions ? (
        <div
          className={cn(
            "flex flex-col items-center gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:shrink-0",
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
