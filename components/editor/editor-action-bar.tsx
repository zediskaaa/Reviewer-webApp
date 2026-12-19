"use client";

import * as React from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LocalDraftStatus } from "@/lib/editor/draft-manager";

/**
 * Finds the nearest vertical scroll container wrapping an element (e.g. Radix DialogContent)
 * so sticky separation styling activates cleanly inside modals and page containers alike.
 */
function findVerticalScrollContainer(el: HTMLElement | null): HTMLElement | null {
  let parent = el?.parentElement ?? null;
  while (parent) {
    const style = window.getComputedStyle(parent);
    if (
      (style.overflowY === "auto" || style.overflowY === "scroll") &&
      parent.scrollHeight >= parent.clientHeight
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

export interface DraftStatusIndicatorProps {
  status: LocalDraftStatus;
  className?: string;
}

/**
 * Compact, honest local-draft status indicator.
 * Shows full descriptive copy on tablet/desktop (`md+`) and concise status copy
 * with accessible screen-reader text on compact viewports.
 */
export function DraftStatusIndicator({
  status,
  className,
}: DraftStatusIndicatorProps) {
  if (status === "idle") {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 text-xs font-medium transition-opacity duration-150 select-none",
        status === "saved" && "text-success-text",
        status === "saving" && "text-muted-foreground",
        status === "error" && "text-destructive-text",
        className
      )}
    >
      {status === "saved" ? (
        <>
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate hidden md:inline">Draft saved locally</span>
          <span className="truncate md:hidden">Saved</span>
          <span className="sr-only md:hidden"> — draft saved locally</span>
        </>
      ) : status === "saving" ? (
        <>
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin opacity-80"
            aria-hidden="true"
          />
          <span className="truncate hidden md:inline">Saving draft...</span>
          <span className="truncate md:hidden">Saving...</span>
        </>
      ) : (
        <>
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate hidden md:inline">Local draft unavailable</span>
          <span className="truncate md:hidden">Not saved</span>
          <span className="sr-only md:hidden">
            {" "}
            — unable to save draft locally
          </span>
        </>
      )}
    </div>
  );
}

export interface EditorActionBarProps {
  /** Left section slot (e.g. Editor / Preview tabs or format switcher) */
  left?: React.ReactNode;
  /** Center section slot (e.g. DraftStatusIndicator or validation feedback) */
  center?: React.ReactNode;
  /** Cancel button label (default: "Cancel") */
  cancelLabel?: string;
  /** Invoked when Cancel is pressed (scoped to parent modal's discard logic) */
  onCancel: () => void;
  /** Disable Cancel while an active submission is in progress */
  cancelDisabled?: boolean;
  /** Primary action label (e.g. "Create reviewer", "Save changes") */
  submitLabel: string;
  /** Loading text shown during submission */
  submitLoadingText?: string;
  /** Whether submission is currently in progress (prevents duplicate submits) */
  submitting?: boolean;
  /** Disable primary action independently of loading state */
  submitDisabled?: boolean;
  /** Button type ("submit" inside <form>, or "button" with onSubmitClick) */
  submitType?: "submit" | "button";
  /** Click handler when submitType === "button" */
  onSubmitClick?: () => void;
  /** Hide the entire action bar (e.g. during mobile full-screen compact writing) */
  hidden?: boolean;
  /** Enable sticky positioning within the nearest modal/page scroll container */
  sticky?: boolean;
  /** Optional negative horizontal bleed to align hairline divider edge-to-edge in dialogs */
  bleedInDialog?: boolean;
  className?: string;
}

/**
 * Unified, responsive, sticky top action bar for scrollable editors and long forms.
 *
 * - Desktop / iPad (`md+`): balanced 3-column horizontal grid (Left controls | Centered status | Right actions)
 * - Small tablet (`sm`): clean single horizontal row with compact status copy
 * - Mobile (`< sm`): prioritized compact two-row layout keeping Cancel & Submit immediately reachable
 *   at the top without overcrowding or horizontal overflow
 */
export function EditorActionBar({
  left,
  center,
  cancelLabel = "Cancel",
  onCancel,
  cancelDisabled = false,
  submitLabel,
  submitLoadingText,
  submitting = false,
  submitDisabled = false,
  submitType = "submit",
  onSubmitClick,
  hidden = false,
  sticky = true,
  bleedInDialog = true,
  className,
}: EditorActionBarProps) {
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const [isStuck, setIsStuck] = React.useState(false);

  React.useEffect(() => {
    if (!sticky || hidden) {
      return;
    }
    const bar = barRef.current;
    if (!bar) return;

    const scroller = findVerticalScrollContainer(bar);
    if (!scroller) return;

    const evaluateStuck = () => {
      if (scroller.scrollTop <= 4) {
        setIsStuck((prev) => (prev ? false : prev));
        return;
      }
      const barTop = bar.getBoundingClientRect().top;
      const scrollerTop = scroller.getBoundingClientRect().top;
      const nextStuck = barTop <= scrollerTop + 2;
      setIsStuck((prev) => (prev === nextStuck ? prev : nextStuck));
    };

    const rafId = window.requestAnimationFrame(evaluateStuck);
    scroller.addEventListener("scroll", evaluateStuck, { passive: true });
    window.addEventListener("resize", evaluateStuck, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      scroller.removeEventListener("scroll", evaluateStuck);
      window.removeEventListener("resize", evaluateStuck);
    };
  }, [sticky, hidden]);

  if (hidden) {
    return null;
  }

  const stuckActive = sticky && isStuck;

  return (
    <div
      ref={barRef}
      data-sticky-active={stuckActive ? "true" : "false"}
      className={cn(
        sticky && "sticky z-20",
        // Matches the dialog's padding. Sticky offsets start inside that padding,
        // so the negative top lets the bar reach the dialog's edge.
        sticky && (bleedInDialog ? "-top-6 sm:-top-8" : "top-0"),
        bleedInDialog && "-mx-6 px-6 sm:-mx-8 sm:px-8",
        "py-2.5 transition-[background-color,border-color,box-shadow] duration-150 ease-out border-b",
        stuckActive
          ? "bg-card border-border/80"
          : "bg-transparent border-transparent",
        className
      )}
    >
      <div
        className={cn(
          "grid items-center gap-x-2.5 gap-y-2.5",
          left
            ? "grid-cols-[minmax(0,1fr)_auto] sm:flex sm:items-center sm:justify-between md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
            : "grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
        )}
      >
        {/* Left section: Mode / view switcher (Row 2 full-width on mobile, Left on sm+) */}
        {left ? (
          <div className="col-span-2 order-2 min-w-0 sm:col-span-1 sm:order-1 sm:shrink-0 md:justify-self-start">
            {left}
          </div>
        ) : (
          <div className="hidden md:block" aria-hidden="true" />
        )}

        {/* Center section: Draft status / validation feedback (Row 1 left on mobile, Centered on md+) */}
        <div className="order-1 min-w-0 justify-self-start sm:order-2 sm:flex sm:flex-1 sm:justify-center md:flex-none md:justify-self-center">
          {center}
        </div>

        {/* Right section: Cancel & Primary Submit (Row 1 right on mobile, Right on sm+) */}
        <div className="order-1 flex shrink-0 items-center justify-end gap-2 justify-self-end sm:order-3">
          <Button
            type="button"
            variant="cancel"
            size="sm"
            disabled={cancelDisabled || submitting}
            onClick={onCancel}
            className="h-9 sm:h-10 min-w-[84px] sm:min-w-[96px] px-3.5 sm:px-4 text-xs sm:text-sm font-medium"
          >
            {cancelLabel}
          </Button>
          <Button
            type={submitType}
            size="sm"
            loading={submitting}
            loadingText={submitLoadingText}
            disabled={submitDisabled || submitting}
            onClick={submitType === "button" ? onSubmitClick : undefined}
            className="h-9 sm:h-10 min-w-[96px] sm:min-w-[116px] px-4 sm:px-5 text-xs sm:text-sm font-medium"
          >
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
