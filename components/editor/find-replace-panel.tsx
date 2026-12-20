"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { ChevronDown, ChevronUp, Replace, Search, X } from "lucide-react";
import { useFloatingDismiss } from "@/hooks/use-floating-dismiss";
import type { FindReplaceStorage } from "@/lib/editor/extensions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const PANEL_GAP_PX = 8;

const ICON_BUTTON_CLASS =
  "inline-flex h-10 w-8 shrink-0 items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground sm:w-9 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

interface FindReplacePanelProps {
  editor: Editor;
  state: "open" | "closed";
  /** True when a surrounding dialog scrolls, under its own sticky action bar. */
  belowStickyBar: boolean;
  onClose: () => void;
}

/**
 * Search box that floats over the top-right of the notes, so opening it never
 * moves the text. It slides below the current match when it would cover it.
 */
export function FindReplacePanel({
  editor,
  state,
  belowStickyBar,
  onClose,
}: FindReplacePanelProps) {
  const storage = (
    editor.storage as unknown as { findReplace: FindReplaceStorage }
  ).findReplace;

  const [searchTerm, setSearchTerm] = React.useState("");
  const [replaceTerm, setReplaceTerm] = React.useState("");
  const [replaceOpen, setReplaceOpen] = React.useState(false);
  const [offsetY, setOffsetY] = React.useState(0);
  const anchorRef = React.useRef<HTMLDivElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  const total = storage.results.length;
  const hasMatches = total > 0;
  const countLabel = searchTerm
    ? `${hasMatches ? storage.currentIndex + 1 : 0}/${total}`
    : "";

  // Highlights belong to the panel: however it closes, they go with it.
  React.useEffect(
    () => () => {
      if (!editor.isDestroyed) editor.commands.clearSearch();
    },
    [editor]
  );

  useFloatingDismiss({
    open: state === "open",
    refs: [panelRef],
    onDismiss: onClose,
    dismissOnOutsidePointer: false,
    dismissOnFocusOutside: false,
    dismissOnConflict: false,
  });

  const revealActiveMatch = () => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel || editor.isDestroyed) return;
    const match = editor.view.dom.querySelector(".folio-search-match-active");
    if (!match) {
      setOffsetY(0);
      return;
    }
    match.scrollIntoView({ block: "nearest", inline: "nearest" });

    const matchRect = match.getBoundingClientRect();
    const panelLeft = panel.getBoundingClientRect().left;
    const homeTop = anchor.getBoundingClientRect().top + PANEL_GAP_PX;
    const covered =
      matchRect.right > panelLeft &&
      matchRect.bottom > homeTop &&
      matchRect.top < homeTop + panel.offsetHeight;
    setOffsetY(covered ? matchRect.bottom - homeTop + PANEL_GAP_PX : 0);
  };

  const run = (command: () => void) => {
    command();
    revealActiveMatch();
  };

  // Keeps the cursor (and the phone keyboard) in the search box.
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();

  return (
    <div
      ref={anchorRef}
      data-editor-chrome="true"
      onClick={(event) => event.stopPropagation()}
      className={cn("sticky z-10 h-0", belowStickyBar ? "top-12" : "top-0")}
    >
      <div
        style={{ transform: `translateY(${offsetY}px)` }}
        className="absolute right-2 top-2 w-[min(400px,calc(100%-1rem))] transition-transform duration-200 ease-out motion-reduce:transition-none"
      >
        <div
          ref={panelRef}
          role="search"
          aria-label="Find in notes"
          data-state={state}
          className="folio-popover rounded-[16px] border border-border-strong bg-popover p-1.5 text-popover-foreground shadow-[0_12px_32px_-8px_rgb(0_0_0/0.45)]"
        >
          <div className="flex items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                data-find-input=""
                value={searchTerm}
                onChange={(event) => {
                  const next = event.target.value;
                  setSearchTerm(next);
                  run(() => editor.commands.setSearchTerm(next));
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  run(() =>
                    event.shiftKey
                      ? editor.commands.prevSearchMatch()
                      : editor.commands.nextSearchMatch()
                  );
                }}
                placeholder="Find in notes..."
                aria-label="Find in notes"
                autoComplete="off"
                enterKeyHint="search"
                autoFocus
                // Leaves just enough room for the match count
                style={{ paddingRight: `calc(${countLabel.length}ch + 0.75rem)` }}
                className="h-10 rounded-[10px] py-0 pl-9 text-base sm:text-sm"
              />
              <span
                role="status"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs tabular-nums text-muted-foreground"
              >
                {countLabel}
              </span>
            </div>
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => run(() => editor.commands.prevSearchMatch())}
              disabled={!hasMatches}
              aria-label="Previous match"
              className={cn(ICON_BUTTON_CLASS, "ml-1")}
            >
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => run(() => editor.commands.nextSearchMatch())}
              disabled={!hasMatches}
              aria-label="Next match"
              className={ICON_BUTTON_CLASS}
            >
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => setReplaceOpen((prev) => !prev)}
              aria-expanded={replaceOpen}
              aria-label="Replace and match case"
              title="Replace and match case"
              className={cn(
                ICON_BUTTON_CLASS,
                replaceOpen && "bg-surface-subtle text-brand-text"
              )}
            >
              <Replace className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={onClose}
              aria-label="Close find and replace"
              className={ICON_BUTTON_CLASS}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {replaceOpen ? (
            <div className="mt-1.5 space-y-1.5 border-t border-border pt-1.5">
              <Input
                value={replaceTerm}
                onChange={(event) => {
                  setReplaceTerm(event.target.value);
                  editor.commands.setReplaceTerm(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  run(() => editor.commands.replaceCurrentMatch());
                }}
                placeholder="Replace with..."
                aria-label="Replace with"
                autoComplete="off"
                className="h-10 rounded-[10px] py-0 text-base sm:text-sm"
              />
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 flex-1 text-xs"
                  disabled={!hasMatches}
                  onMouseDown={keepFocus}
                  onClick={() => run(() => editor.commands.replaceCurrentMatch())}
                >
                  Replace
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 flex-1 text-xs"
                  disabled={!hasMatches}
                  onMouseDown={keepFocus}
                  onClick={() => run(() => editor.commands.replaceAllMatches())}
                >
                  Replace all
                </Button>
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() =>
                    run(() =>
                      editor.commands.setSearchCaseSensitive(
                        !storage.caseSensitive
                      )
                    )
                  }
                  aria-pressed={storage.caseSensitive}
                  aria-label="Match case"
                  title="Match case"
                  className={cn(
                    ICON_BUTTON_CLASS,
                    "h-9 text-xs font-semibold",
                    storage.caseSensitive && "bg-surface-subtle text-brand-text"
                  )}
                >
                  Aa
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
