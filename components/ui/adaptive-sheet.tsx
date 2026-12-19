"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { useSheetDragDismiss } from "@/hooks/use-sheet-drag-dismiss";
import { useSuppressFloatingDock } from "@/components/providers/workspace-provider";
import { notifyFloatingLayerOpened } from "@/lib/ui/floating-dismiss";
import { cn } from "@/lib/utils";

export interface AdaptiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Optional compact content rendered in the sticky header below the title (e.g., search input). */
  headerExtra?: React.ReactNode;
  /** Optional sticky footer rendered at the bottom with safe-area padding (e.g., Cancel / Apply). */
  footer?: React.ReactNode;
  /** Desktop modal max-width preset. */
  size?: "sm" | "md" | "lg";
  /**
   * Runs once the sheet has finished closing and the page can scroll again.
   * Call `preventDefault()` to keep focus from returning to the trigger.
   */
  onCloseAutoFocus?: (event: Event) => void;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}

const DESKTOP_SIZE_CLASS: Record<NonNullable<AdaptiveSheetProps["size"]>, string> = {
  sm: "md:max-w-[420px]",
  md: "md:max-w-[500px]",
  lg: "md:max-w-[580px]",
};

/**
 * Reusable mobile-first adaptive sheet / modal surface:
 * - Mobile (< 768px): native bottom sheet with grab handle, dynamic `dvh`
 *   height cap, internally scrollable body, and safe-area sticky footer.
 * - Tablet / Desktop (>= 768px): refined centered floating panel with
 *   controlled width and internal scroll.
 *
 * Automatically integrates Android/browser Back navigation dismissal and
 * floating dock suppression so nested sheets never conflict with parent forms.
 */
export function AdaptiveSheet({
  open,
  onOpenChange,
  title,
  description,
  headerExtra,
  footer,
  size = "md",
  onCloseAutoFocus,
  children,
  className,
  bodyClassName,
}: AdaptiveSheetProps) {
  const sheetLayerId = React.useId();
  useSuppressFloatingDock(open);

  React.useEffect(() => {
    if (open) {
      notifyFloatingLayerOpened(sheetLayerId);
    }
  }, [open, sheetLayerId]);

  const handleDismiss = React.useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const handleBackClose = React.useCallback(() => {
    onOpenChange(false);
    return "close" as const;
  }, [onOpenChange]);

  useBackNavigationLayer(open, handleBackClose);

  const { sheetRef, overlayRef, isDragging, handleProps } = useSheetDragDismiss({
    open,
    onDismiss: handleDismiss,
  });

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          ref={overlayRef}
          className="folio-sheet-overlay fixed inset-0 z-50 bg-black/70"
        />
        <DialogPrimitive.Content
          ref={sheetRef}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            "folio-adaptive-sheet fixed z-50 flex flex-col overflow-hidden border border-border-strong bg-card focus:outline-none",
            // Mobile: bottom sheet
            "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-[24px] border-b-0",
            // Tablet / Desktop: centered floating modal
            "md:inset-auto md:left-1/2 md:top-1/2 md:w-[calc(100%-2rem)] md:max-h-[82vh] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[24px] md:border-b",
            DESKTOP_SIZE_CLASS[size],
            className
          )}
        >
          {/* Mobile interactive drag handle (hold & drag down to dismiss) */}
          <div
            data-sheet-handle="true"
            aria-hidden="true"
            {...handleProps}
            className="flex w-full shrink-0 cursor-grab touch-none select-none items-center justify-center pt-3 pb-2 active:cursor-grabbing md:hidden"
          >
            <span
              className={cn(
                "h-1 rounded-full transition-[width,background-color] duration-150",
                isDragging ? "w-12 bg-brand/70" : "w-10 bg-border-strong/80"
              )}
            />
          </div>

          {/* Sticky header (header title row also supports drag-down on mobile) */}
          <div className="shrink-0 space-y-2.5 border-b border-border px-5 pb-4 pt-1.5 md:px-8 md:pt-7 md:pb-5">
            <div
              {...handleProps}
              className="flex items-start justify-between gap-3 touch-none md:touch-auto"
            >
              <div className="min-w-0">
                <DialogPrimitive.Title className="font-editorial text-[28px] font-normal leading-[1.1] tracking-[-0.01em] text-foreground">
                  {title}
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="mt-1.5 text-sm text-muted-foreground">
                    {description}
                  </DialogPrimitive.Description>
                ) : (
                  <DialogPrimitive.Description className="sr-only">
                    {title}
                  </DialogPrimitive.Description>
                )}
              </div>

              <DialogPrimitive.Close
                aria-label={`Close ${title}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>

            {headerExtra}
          </div>

          {/* Internally scrollable body */}
          <div
            className={cn(
              "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-8 md:py-6",
              !footer && "pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-5",
              bodyClassName
            )}
          >
            {children}
          </div>

          {/* Optional sticky footer */}
          {footer ? (
            <div className="shrink-0 border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-8 md:py-5">
              {footer}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
