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
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  meta,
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
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] leading-tight text-foreground break-words">
            {title}
          </h1>
          {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>
        {description ? (
          <p className="text-sm text-muted-foreground leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>

      {actions ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:shrink-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
