"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  ChevronDown,
  EyeOff,
  Highlighter,
  ImagePlus,
  Italic,
  Loader2,
  MoreHorizontal,
  Palette,
  Redo2,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { useOptionalActiveEditor } from "@/components/editor/active-editor-context";
import { EditorColorPicker } from "@/components/editor/editor-color-picker";
import { FormattingOverflowMenu } from "@/components/editor/formatting-overflow-menu";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import {
  useAnimatedPresence,
  useFloatingDismiss,
  useRetainedValue,
} from "@/hooks/use-floating-dismiss";
import {
  computeAdaptivePanelMaxHeight,
  computeMobileToolbarBottomOffset,
  shouldFocusEditorOnToolbarAction,
  shouldShowUndoInPrimaryToolbar,
  useMobileViewport,
} from "@/hooks/use-mobile-viewport";
import { MOTION_DURATIONS } from "@/lib/ui/motion";
import { cn } from "@/lib/utils";

/**
 * Dismisses the mobile virtual keyboard (Android Chrome & iOS Safari) and clears
 * stray collapsed cursor handles without destroying ProseMirror's internal selection.
 * If the editor lives inside a Radix Dialog (`[role="dialog"]`), moves focus to the
 * non-editable dialog container itself so Radix FocusScope stays satisfied without
 * yanking focus back into `contenteditable` or reopening the soft keyboard.
 */
function dismissMobileKeyboard(
  editor: Editor,
  nonEditableFallback?: HTMLElement | null
) {
  const selectionWasEmpty = editor.state.selection.empty;

  editor.commands.blur();

  const editorDom = editor.view?.dom as HTMLElement | undefined;
  editorDom?.blur();

  if (typeof document !== "undefined") {
    const activeEl = document.activeElement;
    if (
      activeEl instanceof HTMLElement &&
      activeEl !== document.body &&
      (activeEl.isContentEditable ||
        activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA")
    ) {
      activeEl.blur();
    }
  }

  // Clear collapsed native DOM caret so Android's blue selection teardrop disappears
  // while ProseMirror retains its exact cursor position in editor.state.selection.
  if (selectionWasEmpty && typeof window !== "undefined") {
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // Ignore selection API errors in restricted environments
    }
  }

  const enclosingDialog = editorDom?.closest<HTMLElement>("[role='dialog']");
  if (enclosingDialog) {
    enclosingDialog.focus({ preventScroll: true });
  } else if (nonEditableFallback) {
    nonEditableFallback.focus({ preventScroll: true });
  }
}

export interface AdaptiveEditorToolbarProps {
  /**
   * "docked" (default): renders inline as a coordinated `shrink-0` bottom flex child
   * inside a Visual-Viewport-locked editor modal so the writing area above resizes cleanly
   * with zero overlap when the keyboard or More Formatting panel opens.
   * "portal": legacy fixed portal fallback if rendered outside a flex editor modal.
   */
  mode?: "docked" | "portal";
}

/**
 * Single shared mobile, tablet, and iPad adaptive formatting toolbar.
 * Mount ONE inside any dialog/view wrapped in `ActiveEditorProvider`.
 * On desktop (>= 1024px without virtual keyboard) or when no editor is active, renders nothing.
 */
export function AdaptiveEditorToolbar({
  mode = "docked",
}: AdaptiveEditorToolbarProps) {
  const ctx = useOptionalActiveEditor();
  const {
    isCompactViewport,
    viewportWidth,
    viewportHeight,
    keyboardInset,
    isKeyboardOpen,
  } = useMobileViewport();
  const [moreOpenForEditorId, setMoreOpenForEditorId] = React.useState<
    string | null
  >(null);
  const toolbarContainerRef = React.useRef<HTMLDivElement>(null);
  const cursorTimerRef = React.useRef<number | null>(null);
  const openingMoreRef = React.useRef(false);

  const activeEditor = ctx?.activeEditor ?? null;
  const activeId = activeEditor?.id ?? null;
  const activeTiptap = activeEditor?.editor ?? null;
  const ensureCursorVisible = activeEditor?.ensureCursorVisible;
  const captureSelection = ctx?.captureSelection;
  const setOverflowSheetOpen = ctx?.setOverflowSheetOpen;
  const markChromeInteraction = ctx?.markChromeInteraction;
  const deactivateEditor = ctx?.deactivateEditor;

  // Close overflow drawer automatically whenever the active editor changes, deactivates, or context closes it
  const effectiveMoreOpen = Boolean(
    activeId && ctx?.overflowSheetOpen && moreOpenForEditorId === activeId
  );

  const syncCursorAfterLayout = React.useCallback(
    (force = true) => {
      if (!ensureCursorVisible) return;
      ensureCursorVisible(force);
      if (typeof window !== "undefined") {
        if (cursorTimerRef.current !== null) {
          window.clearTimeout(cursorTimerRef.current);
        }
        cursorTimerRef.current = window.setTimeout(() => {
          cursorTimerRef.current = null;
          ensureCursorVisible(force);
        }, 180);
      }
    },
    [ensureCursorVisible]
  );

  const openMoreSheet = React.useCallback(() => {
    if (!setOverflowSheetOpen || !activeId || !activeTiptap) return;
    openingMoreRef.current = true;
    try {
      // Snapshot selection & lock chrome BEFORE blur so formatting applies cleanly without keyboard pop-up
      captureSelection?.(activeTiptap);
      setOverflowSheetOpen(true);
      markChromeInteraction?.(900);
      dismissMobileKeyboard(activeTiptap, toolbarContainerRef.current);
      setMoreOpenForEditorId(activeId);
      syncCursorAfterLayout(true);
    } finally {
      openingMoreRef.current = false;
    }
  }, [
    captureSelection,
    setOverflowSheetOpen,
    markChromeInteraction,
    activeId,
    activeTiptap,
    syncCursorAfterLayout,
  ]);

  const closeMoreSheet = React.useCallback(() => {
    setMoreOpenForEditorId(null);
    setOverflowSheetOpen?.(false);
    markChromeInteraction?.(450);
    syncCursorAfterLayout(true);
  }, [setOverflowSheetOpen, markChromeInteraction, syncCursorAfterLayout]);

  // Device/browser Back closes More Formatting FIRST before touching the nested field editor
  useBackNavigationLayer(Boolean(isCompactViewport && effectiveMoreOpen), () => {
    closeMoreSheet();
    return "close";
  });

  // Safety net: ensure keyboard stays dismissed while More Formatting panel is open
  React.useEffect(() => {
    if (!isCompactViewport || !effectiveMoreOpen || !activeTiptap) return;
    if (activeTiptap.isFocused) {
      dismissMobileKeyboard(activeTiptap, toolbarContainerRef.current);
    }
  }, [isCompactViewport, effectiveMoreOpen, activeTiptap]);

  // Auto-close More Formatting the instant the user taps back into the editor to type
  React.useEffect(() => {
    if (!effectiveMoreOpen || !activeTiptap) return;
    const handleEditorFocus = () => {
      if (openingMoreRef.current) return;
      closeMoreSheet();
    };
    activeTiptap.on("focus", handleEditorFocus);
    return () => {
      activeTiptap.off("focus", handleEditorFocus);
    };
  }, [effectiveMoreOpen, activeTiptap, closeMoreSheet]);

  // Centralized dismissal for mobile/tablet More Formatting sheet:
  // tapping anywhere outside the toolbar (including non-focusable dialog areas),
  // pressing Escape, moving focus to another input, opening a conflicting menu, or navigating away.
  useFloatingDismiss({
    open: Boolean(isCompactViewport && effectiveMoreOpen),
    refs: [toolbarContainerRef],
    onDismiss: (reason) => {
      closeMoreSheet();
      if (reason === "focus-outside" && typeof document !== "undefined") {
        const target = document.activeElement as HTMLElement | null;
        // The editor's own fields (such as the Find box) are still part of writing,
        // so moving into them must not end the full-screen writing mode.
        if (
          target &&
          activeId &&
          !target.closest("[data-editor-chrome='true']") &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT")
        ) {
          deactivateEditor?.(activeId, true);
        }
      }
    },
  });

  const sheetPresence = useAnimatedPresence(
    Boolean(isCompactViewport && effectiveMoreOpen),
    MOTION_DURATIONS.dismissMs
  );

  // Release overflow sheet lock and pending layout timer ONLY on actual unmount
  React.useEffect(() => {
    return () => {
      if (cursorTimerRef.current !== null) {
        window.clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      setOverflowSheetOpen?.(false);
    };
  }, [setOverflowSheetOpen]);

  if (!isCompactViewport || !ctx || !activeEditor) {
    return null;
  }

  const { editor } = activeEditor;
  const showUndoInPrimary = shouldShowUndoInPrimaryToolbar(viewportWidth);
  const focusOnPrimaryAction = shouldFocusEditorOnToolbarAction(
    isCompactViewport,
    effectiveMoreOpen
  );

  const handleInteract = () => ctx.markChromeInteraction(500);

  const runPrimaryChain = () => {
    const chain = focusOnPrimaryAction
      ? editor.chain().focus()
      : editor.chain();
    if (!focusOnPrimaryAction && editor.state.selection.empty) {
      const saved = ctx.getSavedSelection();
      const maxPos = editor.state.doc.content.size;
      if (
        saved &&
        saved.from !== saved.to &&
        saved.from >= 0 &&
        saved.to <= maxPos
      ) {
        return chain.setTextSelection(saved);
      }
    }
    return chain;
  };

  const runPrimaryAction = (
    apply: (chain: ReturnType<typeof runPrimaryChain>) => void
  ) => {
    handleInteract();
    apply(runPrimaryChain());
    activeEditor.ensureCursorVisible?.(false);
  };

  const panelMaxHeight = computeAdaptivePanelMaxHeight(viewportHeight);
  const activeHighlight = String(editor.getAttributes("highlight")?.color ?? "");
  const highlightIndicatorColor = activeHighlight || ctx.lastHighlightColor;
  const isImageLimitReached = activeEditor.imageCount >= activeEditor.maxImages;

  const primaryRow = (
    <div
      role="toolbar"
      aria-label="Primary formatting controls"
      className="flex items-center justify-between gap-0.5 px-1.5 py-1"
    >
      {showUndoInPrimary ? (
        <button
          type="button"
          disabled={!editor.can().undo()}
          onPointerDown={handleInteract}
          onMouseDown={(e) => {
            e.preventDefault();
            handleInteract();
          }}
          onClick={() => runPrimaryAction((c) => c.undo().run())}
          aria-label="Undo"
          className="inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-[12px] text-muted-foreground hover:bg-surface-subtle hover:text-foreground disabled:opacity-35 transition-colors cursor-pointer"
        >
          <Undo2 className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      ) : null}

      <button
        type="button"
        onPointerDown={handleInteract}
        onMouseDown={(e) => {
          e.preventDefault();
          handleInteract();
        }}
        onClick={() => runPrimaryAction((c) => c.toggleBold().run())}
        aria-label="Bold"
        aria-pressed={editor.isActive("bold")}
        className={cn(
          "inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-[12px] transition-colors cursor-pointer",
          editor.isActive("bold")
            ? "folio-tool-active"
            : "text-foreground/90 hover:bg-surface-subtle"
        )}
      >
        <Bold className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>

      <button
        type="button"
        onPointerDown={handleInteract}
        onMouseDown={(e) => {
          e.preventDefault();
          handleInteract();
        }}
        onClick={() => runPrimaryAction((c) => c.toggleItalic().run())}
        aria-label="Italic"
        aria-pressed={editor.isActive("italic")}
        className={cn(
          "inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-[12px] transition-colors cursor-pointer",
          editor.isActive("italic")
            ? "folio-tool-active"
            : "text-foreground/90 hover:bg-surface-subtle"
        )}
      >
        <Italic className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>

      <button
        type="button"
        onPointerDown={handleInteract}
        onMouseDown={(e) => {
          e.preventDefault();
          handleInteract();
        }}
        onClick={() => runPrimaryAction((c) => c.toggleUnderline().run())}
        aria-label="Underline"
        aria-pressed={editor.isActive("underline")}
        className={cn(
          "inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-[12px] transition-colors cursor-pointer",
          editor.isActive("underline")
            ? "folio-tool-active"
            : "text-foreground/90 hover:bg-surface-subtle"
        )}
      >
        <UnderlineIcon className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>

      <button
        type="button"
        onPointerDown={handleInteract}
        onMouseDown={(e) => {
          e.preventDefault();
          handleInteract();
        }}
        onClick={() =>
          runPrimaryAction((c) =>
            c.toggleHighlight({ color: ctx.lastHighlightColor }).run()
          )
        }
        aria-label="Toggle highlight"
        aria-pressed={editor.isActive("highlight")}
        className={cn(
          "relative inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-[12px] transition-colors cursor-pointer",
          editor.isActive("highlight")
            ? "folio-tool-active"
            : "text-foreground/90 hover:bg-surface-subtle"
        )}
      >
        <Highlighter className="h-[18px] w-[18px]" aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute bottom-1.5 h-1 w-4 rounded-full border border-black/15"
          style={{ backgroundColor: highlightIndicatorColor }}
        />
      </button>

      {activeEditor.enableImages ? (
        <button
          type="button"
          disabled={isImageLimitReached || activeEditor.uploadingInline}
          onPointerDown={handleInteract}
          onMouseDown={(e) => {
            e.preventDefault();
            handleInteract();
          }}
          onClick={() => {
            handleInteract();
            closeMoreSheet();
            activeEditor.openImagePicker();
          }}
          aria-label={`Insert image (${activeEditor.imageCount} of ${activeEditor.maxImages})`}
          className="relative inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-[12px] text-foreground/90 hover:bg-surface-subtle disabled:opacity-40 transition-colors cursor-pointer"
        >
          {activeEditor.uploadingInline ? (
            <Loader2
              className="h-[18px] w-[18px] animate-spin text-brand-text"
              aria-hidden="true"
            />
          ) : (
            <ImagePlus className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
          {activeEditor.imageCount > 0 ? (
            <span className="absolute right-1.5 top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-medium text-brand-foreground">
              {activeEditor.imageCount}
            </span>
          ) : null}
        </button>
      ) : null}

      {activeEditor.enableCloze ? (
        <button
          type="button"
          onPointerDown={handleInteract}
          onMouseDown={(e) => {
            e.preventDefault();
            handleInteract();
          }}
          onClick={() => {
            handleInteract();
            closeMoreSheet();
            activeEditor.openClozeBar();
          }}
          aria-label="Mark selected text as Cloze"
          aria-pressed={editor.isActive("cloze")}
          className={cn(
            "inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-[12px] transition-colors cursor-pointer",
            editor.isActive("cloze")
              ? "bg-brand text-brand-foreground"
              : "text-brand-text hover:bg-surface-subtle"
          )}
        >
          <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      ) : null}

      <button
        type="button"
        onPointerDown={handleInteract}
        onMouseDown={(e) => {
          e.preventDefault();
          handleInteract();
        }}
        onClick={() => {
          if (effectiveMoreOpen) {
            closeMoreSheet();
          } else {
            openMoreSheet();
          }
        }}
        aria-label="More formatting options"
        aria-expanded={effectiveMoreOpen}
        className={cn(
          "inline-flex h-11 min-w-[42px] flex-1 items-center justify-center rounded-[12px] transition-colors cursor-pointer",
          effectiveMoreOpen
            ? "folio-tool-active"
            : "text-foreground/90 hover:bg-surface-subtle"
        )}
      >
        <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
    </div>
  );

  const overflowPanel = sheetPresence.mounted ? (
    <FormattingOverflowMenu
      editor={editor}
      enableCloze={activeEditor.enableCloze}
      enableTables={activeEditor.enableTables}
      enableFindReplace={activeEditor.enableFindReplace}
      includeUndo={!showUndoInPrimary}
      presentation="sheet"
      dataState={sheetPresence.state}
      maxHeightPx={panelMaxHeight}
      getSavedSelection={ctx.getSavedSelection}
      onClose={closeMoreSheet}
      onBeforeInteract={handleInteract}
      onAfterCommand={() => activeEditor.ensureCursorVisible?.(false)}
      onHighlightColorPicked={(color) => ctx.setLastHighlightColor(color)}
      onTextColorPicked={(color) => ctx.setLastTextColor(color)}
      onOpenLinkBar={activeEditor.openLinkBar}
      onOpenClozeBar={activeEditor.openClozeBar}
      onToggleFindBar={activeEditor.toggleFindBar}
    />
  ) : null;

  if (mode === "docked") {
    return (
      <div
        key={activeId ?? "none"}
        ref={toolbarContainerRef}
        tabIndex={-1}
        data-editor-chrome="true"
        role="region"
        aria-label={`Formatting toolbar for ${activeEditor.label}`}
        style={{
          paddingBottom: !isKeyboardOpen
            ? "max(0.25rem, env(safe-area-inset-bottom, 0px))"
            : "0.25rem",
        }}
        className="shrink-0 border-t border-border/80 bg-card px-2.5 pt-1.5 outline-none"
      >
        {overflowPanel ? <div className="mb-1.5">{overflowPanel}</div> : null}
        {primaryRow}
      </div>
    );
  }

  if (typeof document === "undefined") {
    return null;
  }

  const bottomOffset = computeMobileToolbarBottomOffset(
    keyboardInset,
    effectiveMoreOpen
  );

  return createPortal(
    <div
      key={activeId ?? "none"}
      ref={toolbarContainerRef}
      tabIndex={-1}
      data-editor-chrome="true"
      role="region"
      aria-label={`Formatting toolbar for ${activeEditor.label}`}
      style={{
        bottom: `${bottomOffset}px`,
        paddingBottom:
          bottomOffset > 0 ? "0px" : "env(safe-area-inset-bottom, 0px)",
      }}
      className="pointer-events-auto fixed inset-x-0 z-[70] mx-auto max-w-lg px-2 outline-none transition-[bottom] duration-150 ease-out"
    >
      {overflowPanel ? <div className="mb-1.5">{overflowPanel}</div> : null}
      <div className="mb-1.5 rounded-[24px] border border-border-strong bg-popover">
        {primaryRow}
      </div>
    </div>,
    document.body
  );
}

// ============================================================================
// COMPACT DESKTOP INLINE / CONTEXTUAL TOOLBAR (>= 768px)
// ============================================================================

export interface DesktopInlineToolbarProps {
  editor: Editor;
  visible: boolean;
  lastHighlightColor: string;
  onHighlightColorPicked: (color: string) => void;
  onTextColorPicked?: (color: string | null) => void;
  enableCloze?: boolean;
  enableTables?: boolean;
  enableImages?: boolean;
  enableFindReplace?: boolean;
  imageCount: number;
  maxImages: number;
  uploadingInline: boolean;
  onOpenImagePicker: () => void;
  onOpenLinkBar: () => void;
  onOpenClozeBar: () => void;
  onToggleFindBar: () => void;
  onBeforeInteract?: () => void;
  onPopoverOpenChange?: (open: boolean) => void;
}

export function DesktopInlineToolbar({
  editor,
  visible,
  lastHighlightColor,
  onHighlightColorPicked,
  onTextColorPicked,
  enableCloze = false,
  enableTables = false,
  enableImages = true,
  enableFindReplace = false,
  imageCount,
  maxImages,
  uploadingInline,
  onOpenImagePicker,
  onOpenLinkBar,
  onOpenClozeBar,
  onToggleFindBar,
  onBeforeInteract,
  onPopoverOpenChange,
}: DesktopInlineToolbarProps) {
  const [popover, setPopover] = React.useState<
    null | "highlight" | "textColor" | "more"
  >(null);

  const popoverRef = React.useRef<HTMLDivElement | null>(null);
  const highlightTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const textColorTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const moreTriggerRef = React.useRef<HTMLButtonElement | null>(null);

  const activeHighlight = String(editor.getAttributes("highlight")?.color ?? "");
  const highlightColor = activeHighlight || lastHighlightColor;
  const effectivePopover = visible ? popover : null;
  const popoverOpen = Boolean(effectivePopover);

  React.useEffect(() => {
    onPopoverOpenChange?.(popoverOpen);
    return () => {
      if (popoverOpen) {
        onPopoverOpenChange?.(false);
      }
    };
  }, [popoverOpen, onPopoverOpenChange]);

  useFloatingDismiss({
    open: popoverOpen,
    refs: [popoverRef, highlightTriggerRef, textColorTriggerRef, moreTriggerRef],
    onDismiss: () => {
      setPopover(null);
    },
  });

  const popoverPresence = useAnimatedPresence(
    Boolean(effectivePopover),
    MOTION_DURATIONS.dismissMs
  );
  const renderedPopover = useRetainedValue(
    effectivePopover,
    popoverPresence.mounted
  );

  return (
    <div
      data-editor-chrome="true"
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "relative transition-all duration-150 ease-out",
        visible
          ? "opacity-100"
          : "max-h-0 overflow-hidden opacity-0 pointer-events-none border-b-0"
      )}
    >
      <div
        role="toolbar"
        aria-label="Formatting toolbar"
        className="flex flex-wrap items-center justify-between gap-1 rounded-t-[12px] border-b border-border bg-surface-subtle/90 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            disabled={!editor.can().undo()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => editor.chain().focus().undo().run()}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35 transition-colors cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={!editor.can().redo()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => editor.chain().focus().redo().run()}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35 transition-colors cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Bold (Ctrl+B)"
            aria-label="Bold"
            aria-pressed={editor.isActive("bold")}
            className={cn(
              "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer",
              editor.isActive("bold")
                ? "folio-tool-active"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Bold className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Italic (Ctrl+I)"
            aria-label="Italic"
            aria-pressed={editor.isActive("italic")}
            className={cn(
              "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer",
              editor.isActive("italic")
                ? "folio-tool-active"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Italic className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            title="Underline (Ctrl+U)"
            aria-label="Underline"
            aria-pressed={editor.isActive("underline")}
            className={cn(
              "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer",
              editor.isActive("underline")
                ? "folio-tool-active"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <UnderlineIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          {/* Split Highlight button: quick apply last color + compact color picker popover */}
          <div className="inline-flex items-center rounded-lg">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .toggleHighlight({ color: lastHighlightColor })
                  .run()
              }
              title="Toggle highlight"
              aria-label="Toggle highlight"
              aria-pressed={editor.isActive("highlight")}
              className={cn(
                "relative inline-flex h-8 w-7 items-center justify-center rounded-l-lg transition-colors cursor-pointer",
                editor.isActive("highlight")
                  ? "folio-tool-active"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
              <span
                aria-hidden="true"
                className="absolute bottom-1 h-1 w-3.5 rounded-full border border-black/15"
                style={{ backgroundColor: highlightColor }}
              />
            </button>
            <button
              ref={highlightTriggerRef}
              type="button"
              onPointerDown={(e) => {
                if (e.pointerType === "mouse") e.preventDefault();
                onBeforeInteract?.();
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() =>
                setPopover((p) => (p === "highlight" ? null : "highlight"))
              }
              title="Choose highlight color"
              aria-label="Choose highlight color"
              aria-expanded={effectivePopover === "highlight"}
              className={cn(
                "inline-flex h-8 w-5 items-center justify-center rounded-r-lg transition-colors cursor-pointer",
                effectivePopover === "highlight"
                  ? "folio-tool-active"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <button
            ref={textColorTriggerRef}
            type="button"
            onPointerDown={(e) => {
              if (e.pointerType === "mouse") e.preventDefault();
              onBeforeInteract?.();
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() =>
              setPopover((p) => (p === "textColor" ? null : "textColor"))
            }
            title="Text color"
            aria-label="Text color"
            aria-expanded={effectivePopover === "textColor"}
            className={cn(
              "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer",
              effectivePopover === "textColor"
                ? "folio-tool-active"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {enableImages ? (
            <button
              type="button"
              disabled={imageCount >= maxImages || uploadingInline}
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() => {
                onBeforeInteract?.();
                setPopover(null);
                onOpenImagePicker();
              }}
              title={`Insert image (${imageCount}/${maxImages})`}
              aria-label={`Insert image (${imageCount} of ${maxImages})`}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 transition-colors cursor-pointer"
            >
              {uploadingInline ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-brand-text"
                  aria-hidden="true"
                />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="text-xs tabular-nums">
                {imageCount}/{maxImages}
              </span>
            </button>
          ) : null}

          {enableCloze ? (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() => {
                onBeforeInteract?.();
                setPopover(null);
                onOpenClozeBar();
              }}
              title="Mark selected text as Cloze (Ctrl+Shift+C)"
              aria-label="Mark selected text as Cloze"
              aria-pressed={editor.isActive("cloze")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer",
                editor.isActive("cloze")
                  ? "bg-brand text-brand-foreground"
                  : "folio-tool-active hover:bg-surface-subtle"
              )}
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cloze</span>
            </button>
          ) : null}
        </div>

        {/* More Formatting Popover Trigger */}
        <button
          ref={moreTriggerRef}
          type="button"
          onPointerDown={(e) => {
            if (e.pointerType === "mouse") e.preventDefault();
            onBeforeInteract?.();
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => setPopover((p) => (p === "more" ? null : "more"))}
          title="More formatting options"
          aria-label="More formatting options"
          aria-expanded={effectivePopover === "more"}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer",
            effectivePopover === "more"
              ? "bg-brand text-brand-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Compact Desktop Popovers (centralized outside-click, Escape & smooth fade/scale dismissal) */}
      {popoverPresence.mounted && renderedPopover === "highlight" ? (
        <div
          ref={popoverRef}
          data-state={popoverPresence.state}
          className="folio-popover absolute left-2 top-full z-30 mt-1.5 w-64 rounded-[12px] border border-border-strong bg-popover p-3"
        >
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            Highlight colors
          </p>
          <EditorColorPicker
            editor={editor}
            mode="highlight"
            size="sm"
            onBeforeInteract={onBeforeInteract}
            onApplied={(color) => {
              if (color) onHighlightColorPicked(color);
              setPopover(null);
            }}
          />
        </div>
      ) : null}

      {popoverPresence.mounted && renderedPopover === "textColor" ? (
        <div
          ref={popoverRef}
          data-state={popoverPresence.state}
          className="folio-popover absolute left-10 top-full z-30 mt-1.5 w-64 rounded-[12px] border border-border-strong bg-popover p-3"
        >
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            Text color
          </p>
          <EditorColorPicker
            editor={editor}
            mode="text"
            size="sm"
            onBeforeInteract={onBeforeInteract}
            onApplied={(color) => {
              onTextColorPicked?.(color);
              setPopover(null);
            }}
          />
        </div>
      ) : null}

      {popoverPresence.mounted && renderedPopover === "more" ? (
        <div
          ref={popoverRef}
          data-state={popoverPresence.state}
          className="folio-popover absolute right-0 top-full z-30 mt-1.5"
        >
          <FormattingOverflowMenu
            editor={editor}
            enableCloze={enableCloze}
            enableTables={enableTables}
            enableFindReplace={enableFindReplace}
            presentation="popover"
            onClose={() => setPopover(null)}
            onBeforeInteract={onBeforeInteract}
            onHighlightColorPicked={(color) => onHighlightColorPicked(color)}
            onTextColorPicked={(color) => onTextColorPicked?.(color)}
            onOpenLinkBar={onOpenLinkBar}
            onOpenClozeBar={onOpenClozeBar}
            onToggleFindBar={onToggleFindBar}
          />
        </div>
      ) : null}
    </div>
  );
}
