"use client";

import * as React from "react";
import { List } from "lucide-react";
import { cn } from "@/lib/utils";

interface ContentsShortcutProps {
  /** The Contents button at the top of the note that this one stands in for. */
  anchor: HTMLElement | null;
  sectionCount: number;
  onOpen: () => void;
}

/**
 * Floating stand-in for the Contents button: fades in once that button has
 * scrolled off the top, and out when it is back. Wide screens (xl) keep the
 * contents list beside the note, so neither button shows there.
 */
export function ContentsShortcut({
  anchor,
  sectionCount,
  onOpen,
}: ContentsShortcutProps) {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (!anchor || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [anchor]);

  return (
    <button
      type="button"
      onClick={onOpen}
      inert={!visible}
      aria-label={`Table of contents (${sectionCount} sections)`}
      className={cn(
        "folio-dock-surface fixed right-4 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-border-strong text-foreground transition-opacity duration-300 ease-out hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none cursor-pointer xl:hidden",
        // Clears the floating dock, which is gone from lg up
        "bottom-[calc(max(14px,env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px))+72px)] sm:bottom-[calc(max(18px,env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px))+72px)] lg:bottom-6",
        visible ? "opacity-100" : "opacity-0"
      )}
    >
      <List className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
