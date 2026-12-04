"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface ModalActionFooterProps {
  /** Optional left-side summary / metadata (e.g., "12 topics · 48 questions"). */
  meta?: React.ReactNode;
  /**
   * Action buttons rendered in the footer.
   * Standard arrangement: Cancel / secondary button on the left (`variant="cancel"`),
   * primary action button on the right (`variant="default"` or `variant="destructive"`).
   */
  children: React.ReactNode;
  /**
   * "pair" (default): Equal-width 2-column pill buttons matching Folion's modal standard.
   * "single": Full-width on mobile, right-aligned balanced pill on tablet/desktop.
   * "auto": Balanced flexible group when 3+ buttons are present (e.g., partial retry).
   */
  layout?: "pair" | "single" | "auto";
  className?: string;
}

/**
 * Shared responsive modal & bottom-sheet action footer enforcing Folion's
 * standardized button layout (Cancel left with pill outline, Primary right,
 * matching heights and balanced widths across light/dark themes and all viewports).
 */
export function ModalActionFooter({
  meta,
  children,
  layout = "pair",
  className,
}: ModalActionFooterProps) {
  const actionsClass =
    layout === "pair"
      ? cn(
          "grid grid-cols-2 gap-2.5 [&>*]:w-full [&>*]:h-11 sm:[&>*]:h-10 [&>*]:px-4",
          meta && "sm:min-w-[290px]"
        )
      : layout === "single"
        ? "flex justify-end [&>*]:w-full sm:[&>*]:w-auto sm:[&>*]:min-w-[140px] [&>*]:h-11 sm:[&>*]:h-10 [&>*]:px-5"
        : "flex flex-wrap items-center justify-end gap-2.5 [&>*]:flex-1 sm:[&>*]:flex-none sm:[&>*]:min-w-[128px] [&>*]:h-11 sm:[&>*]:h-10 [&>*]:px-4";

  if (!meta) {
    return <div className={cn(actionsClass, className)}>{children}</div>;
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">{meta}</div>
      <div className={actionsClass}>{children}</div>
    </div>
  );
}
