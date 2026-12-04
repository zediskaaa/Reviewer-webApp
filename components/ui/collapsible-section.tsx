"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { getGlobalSmartAutoScroll } from "@/lib/storage/local-store";
import { scrollElementIntoViewSmart } from "@/lib/ui/smart-scroll";
import { cn } from "@/lib/utils";

export interface CollapsibleSectionProps {
  title: string;
  /** Concise summary shown when collapsed (or alongside the title) so key state stays visible. */
  summary?: string;
  icon?: React.ComponentType<{ className?: string }>;
  defaultOpen?: boolean;
  /** Gently scroll newly expanded content into view when Smart Auto-scroll is enabled (defaults to true) */
  autoScrollOnExpand?: boolean;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
}

/**
 * Reusable progressive-disclosure accordion section with smooth CSS grid-row
 * animation, accessible aria attributes, and zero layout jank.
 */
export function CollapsibleSection({
  title,
  summary,
  icon: Icon,
  defaultOpen = false,
  autoScrollOnExpand = true,
  children,
  className,
  contentClassName,
}: CollapsibleSectionProps) {
  const [open, setOpen] = React.useState(defaultOpen);
  const contentId = React.useId();
  const sectionRef = React.useRef<HTMLDivElement | null>(null);
  const gridRef = React.useRef<HTMLDivElement | null>(null);
  const userToggledRef = React.useRef(false);

  React.useEffect(() => {
    if (!open || !userToggledRef.current) return;
    userToggledRef.current = false;
    if (!autoScrollOnExpand || !getGlobalSmartAutoScroll()) return;
    scrollElementIntoViewSmart(sectionRef.current, {
      topPadding: 14,
      bottomPadding: 20,
      tallPreference: "start",
      waitForTransitionEl: gridRef.current,
      trackLiveBounds: true,
    });
  }, [open, autoScrollOnExpand]);

  return (
    <div
      ref={sectionRef}
      className={cn(
        "rounded-[20px] border border-border bg-card overflow-hidden",
        className
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => {
          userToggledRef.current = true;
          setOpen((prev) => !prev);
        }}
        className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-subtle/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon ? (
            <Icon className="h-[18px] w-[18px] shrink-0 text-brand-text" />
          ) : null}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{title}</p>
            {summary && !open ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {summary}
              </p>
            ) : null}
          </div>
        </div>

        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none",
            open && "rotate-180 text-foreground"
          )}
          aria-hidden="true"
        />
      </button>

      <div
        ref={gridRef}
        id={contentId}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="overflow-hidden">
          <div
            className={cn(
              "border-t border-border px-4 py-4 sm:px-5",
              contentClassName
            )}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
