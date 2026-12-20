"use client";

import * as React from "react";
import { Popover } from "radix-ui";
import { MoreHorizontal } from "lucide-react";
import { useFloatingDismiss } from "@/hooks/use-floating-dismiss";
import { cn } from "@/lib/utils";

/** Image controls stay tucked away until the user opens the options button. */
export function StudyImageToolbar({
  parentLayerId,
  children,
}: {
  parentLayerId: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const pinRef = React.useRef<HTMLElement | null>(null);
  const releaseFrameRef = React.useRef<number | null>(null);
  const cleanupPinRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => cleanupPinRef.current?.(), []);

  const pinOptions = () => {
    if (pinRef.current) return;
    const wrapper = ref.current?.closest<HTMLElement>("[data-radix-popper-content-wrapper]");
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    wrapper.style.setProperty("--image-options-x", `${rect.left}px`);
    wrapper.style.setProperty("--image-options-y", `${rect.top}px`);
    wrapper.dataset.imageOptionsPinned = "";
    pinRef.current = wrapper;
    const cleanup = () => {
      if (releaseFrameRef.current !== null) cancelAnimationFrame(releaseFrameRef.current);
      releaseFrameRef.current = null;
      delete wrapper.dataset.imageOptionsPinned;
      wrapper.style.removeProperty("--image-options-x");
      wrapper.style.removeProperty("--image-options-y");
      pinRef.current = null;
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("keyup", release, true);
      window.removeEventListener("blur", release);
      cleanupPinRef.current = null;
    };
    const release = () => {
      if (releaseFrameRef.current !== null) return;
      // Allow the committed image width to render before following its anchor.
      releaseFrameRef.current = requestAnimationFrame(cleanup);
    };
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("keyup", release, true);
    window.addEventListener("blur", release);
    cleanupPinRef.current = cleanup;
  };
  React.useEffect(() => {
    if (!open) cleanupPinRef.current?.();
  }, [open]);
  useFloatingDismiss({
    open,
    parentLayerId,
    refs: [triggerRef, ref],
    onDismiss: (reason) => {
      setOpen(false);
      if (reason === "escape") triggerRef.current?.focus();
    },
  });

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          data-editor-chrome="true"
          aria-label="Image options"
          onMouseDown={(event) => event.preventDefault()}
          className="absolute right-2 top-2 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-popover text-popover-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={ref}
          data-editor-chrome="true"
          data-image-options-panel=""
          aria-label="Image options"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onPointerDownCapture={(event) => {
            if ((event.target as HTMLElement).matches('input[type="range"]')) pinOptions();
          }}
          onKeyDownCapture={(event) => {
            if ((event.target as HTMLElement).matches('input[type="range"]') && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) pinOptions();
          }}
          className="z-50 flex w-max max-w-[calc(100vw-24px)] flex-col gap-2 rounded-[14px] border border-border-strong bg-popover p-3 text-popover-foreground shadow-lg outline-none"
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function ImageToolButton({
  label,
  active,
  className,
  ...props
}: React.ComponentProps<"button"> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:min-w-9",
        active
          ? "folio-tool-active"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
        className
      )}
      {...props}
    />
  );
}
