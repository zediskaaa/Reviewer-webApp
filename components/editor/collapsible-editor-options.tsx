"use client";

import * as React from "react";
import { ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface CollapsibleEditorOptionsProps {
  title?: string;
  /** Optional summary badge displayed when collapsed and optional fields already contain content */
  contentIndicator?: string | null;
  defaultOpen?: boolean;
  /** When true (active compact writing inside a child editor), removes chrome and lets the child fill vertical space */
  focusPassthrough?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Progressive-disclosure wrapper for secondary editor options (Extra Study Notes, Tags, etc.).
 * Preserves all form state when collapsed and shows a subtle badge whenever hidden fields have content.
 */
export function CollapsibleEditorOptions({
  title = "Additional options",
  contentIndicator = null,
  defaultOpen = false,
  focusPassthrough = false,
  children,
  className,
}: CollapsibleEditorOptionsProps) {
  const [open, setOpen] = React.useState(defaultOpen);
  const contentId = React.useId();

  return (
    <div
      className={cn(
        focusPassthrough
          ? "flex min-h-0 flex-1 flex-col"
          : "rounded-2xl border border-border bg-surface-subtle/50 transition-colors",
        className
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={contentId}
        className={cn(
          "flex min-h-[46px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-subtle rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          focusPassthrough && "hidden"
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Plus
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
              open && "rotate-45 text-brand-text"
            )}
            aria-hidden="true"
          />
          <span className="truncate text-sm font-medium text-foreground">
            {title}
          </span>
          {!open && contentIndicator ? (
            <span className="inline-flex shrink-0 items-center rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-text">
              {contentIndicator}
            </span>
          ) : null}
        </div>

        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
            open && "rotate-180"
          )}
          aria-hidden="true"
        />
      </button>

      {/* Smooth CSS Grid accordion keeps child editors mounted so cursor/draft state is never lost */}
      {focusPassthrough ? (
        <div id={contentId} className="flex min-h-0 flex-1 flex-col">
          {children}
        </div>
      ) : (
        <div
          id={contentId}
          aria-hidden={!open}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
            open
              ? "grid-rows-[1fr] opacity-100 visible"
              : "grid-rows-[0fr] opacity-0 invisible pointer-events-none"
          )}
        >
          <div className="overflow-hidden">
            <div className="border-t border-border px-4 pb-4 pt-3.5">
              {children}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
