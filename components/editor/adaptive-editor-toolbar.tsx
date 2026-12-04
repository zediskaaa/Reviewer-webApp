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
import {
  computeMobileToolbarBottomOffset,
  shouldFocusEditorOnToolbarAction,
  shouldShowUndoInPrimaryToolbar,
  useMobileViewport,
} from "@/hooks/use-mobile-viewport";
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

/**
 * Single shared mobile adaptive toolbar (matches Reference Images 1 & 2).
 * Mount ONE inside any dialog/view wrapped in `ActiveEditorProvider`.
 * On desktop (>= 768px) or when no editor is active, renders nothing.
 */
export function AdaptiveEditorToolbar() {
  const ctx = useOptionalActiveEditor();
  const { isMobile, viewportWidth, keyboardInset } = useMobileViewport();
  const [moreOpenForEditorId, setMoreOpenForEditorId] = React.useState<
    string | null
  >(null);
  const toolbarContainerRef = React.useRef<HTMLDivElement>(null);

  const activeEditor = ctx?.activeEditor ?? null;
  const activeId = activeEditor?.id ?? null;
  const activeTiptap = activeEditor?.editor ?? null;

  // Close overflow drawer automatically whenever the active editor changes or deactivates
  const effectiveMoreOpen = Boolean(
    activeId && moreOpenForEditorId === activeId
  );

  const openMoreSheet = React.useCallback(() => {
    if (!ctx || !activeId || !activeTiptap) return;
    // Lock chrome BEFORE blur so RichTextEditor's blur handler keeps this editor active
    ctx.setOverflowSheetOpen(true);
    ctx.markChromeInteraction(800);
    dismissMobileKeyboard(activeTiptap, toolbarContainerRef.current);
    setMoreOpenForEditorId(activeId);
  }, [ctx, activeId, activeTiptap]);

  const closeMoreSheet = React.useCallback(() => {
    setMoreOpenForEditorId(null);
    ctx?.setOverflowSheetOpen(false);
    ctx?.markChromeInteraction(400);
  }, [ctx]);

  // Safety net: ensure keyboard stays dismissed while More Formatting sheet is open
  React.useEffect(() => {
    if (!isMobile || !effectiveMoreOpen || !activeTiptap) return;
    if (activeTiptap.isFocused) {
      dismissMobileKeyboard(activeTiptap, toolbarContainerRef.current);
    }
  }, [isMobile, effectiveMoreOpen, activeTiptap]);

  // Auto-close More Formatting the instant the user taps back into the editor to type
  React.useEffect(() => {
    if (!effectiveMoreOpen || !activeTiptap) return;
    const handleEditorFocus = () => {
      closeMoreSheet();
    };
    activeTiptap.on("focus", handleEditorFocus);
    return () => {
      activeTiptap.off("focus", handleEditorFocus);
    };
  }, [effectiveMoreOpen, activeTiptap, closeMoreSheet]);

  // Auto-close More Formatting if focus moves to a non-editor input (e.g. Title / Tags)
  React.useEffect(() => {
    if (!effectiveMoreOpen || !activeTiptap || !ctx || !activeId) return;
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-editor-chrome='true']")) return;
      // Ignore focus landing on the enclosing non-editable dialog container after keyboard dismissal
      if (target.getAttribute("role") === "dialog") return;
      if (activeTiptap.view?.dom?.contains(target)) {
        closeMoreSheet();
        return;
      }
      closeMoreSheet();
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT"
      ) {
        ctx.deactivateEditor(activeId, true);
      }
    };
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [effectiveMoreOpen, activeTiptap, ctx, activeId, closeMoreSheet]);

  // Always release overflow sheet lock on unmount
  React.useEffect(() => {
    return () => {
      ctx?.setOverflowSheetOpen(false);
    };
  }, [ctx]);

  if (typeof document === "undefined" || !isMobile || !ctx || !activeEditor) {
    return null;
  }

  const { editor } = activeEditor;
  const showUndoInPrimary = shouldShowUndoInPrimaryToolbar(viewportWidth);
  const focusOnPrimaryAction = shouldFocusEditorOnToolbarAction(
    isMobile,
    effectiveMoreOpen
  );
  const runPrimaryChain = () =>
    focusOnPrimaryAction ? editor.chain().focus() : editor.chain();
  const bottomOffset = computeMobileToolbarBottomOffset(
    keyboardInset,
    effectiveMoreOpen
  );
  const activeHighlight = String(editor.getAttributes("highlight")?.color ?? "");
  const highlightIndicatorColor = activeHighlight || ctx.lastHighlightColor;
  const isImageLimitReached = activeEditor.imageCount >= activeEditor.maxImages;

  const handleInteract = () => ctx.markChromeInteraction(450);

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
      {/* Docked More Formatting Bottom Panel (replaces virtual keyboard on mobile) */}
      {effectiveMoreOpen ? (
        <FormattingOverflowMenu
          editor={editor}
          enableCloze={activeEditor.enableCloze}
          enableTables={activeEditor.enableTables}
          enableFindReplace={activeEditor.enableFindReplace}
          includeUndo={!showUndoInPrimary}
          presentation="sheet"
          onClose={closeMoreSheet}
          onBeforeInteract={handleInteract}
          onHighlightColorPicked={(color) => ctx.setLastHighlightColor(color)}
          onTextColorPicked={(color) => ctx.setLastTextColor(color)}
          onOpenLinkBar={activeEditor.openLinkBar}
          onOpenClozeBar={activeEditor.openClozeBar}
          onToggleFindBar={activeEditor.toggleFindBar}
        />
      ) : null}

      {/* Main Shared Adaptive Bar */}
      <div
        className={cn(
          "border border-border-strong bg-popover/98 shadow-xl backdrop-blur-md",
          effectiveMoreOpen ? "rounded-b-[18px] border-t-border" : "rounded-[18px] mb-1.5"
        )}
      >
        {/* Active Editor Context Header (Matches Image 1: "Editing: Front" + collapse chevron) */}
        <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2">
          <span className="truncate text-xs font-medium text-brand-text">
            Editing: {activeEditor.label}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeEditor.enableCloze ? (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleInteract();
                }}
                onClick={() => {
                  handleInteract();
                  closeMoreSheet();
                  activeEditor.openClozeBar();
                }}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors cursor-pointer",
                  editor.isActive("cloze")
                    ? "bg-brand text-brand-foreground"
                    : "bg-brand-soft text-brand-text"
                )}
              >
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                Cloze
              </button>
            ) : null}

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                closeMoreSheet();
                editor.commands.blur();
                ctx.deactivateEditor(activeEditor.id, true);
              }}
              aria-label="Hide formatting toolbar"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
            >
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Single-Row Primary Controls (44px accessible touch targets) */}
        <div
          role="toolbar"
          aria-label="Primary formatting controls"
          className="flex items-center justify-between gap-0.5 px-2 py-1.5"
        >
          {showUndoInPrimary ? (
            <button
              type="button"
              disabled={!editor.can().undo()}
              onMouseDown={(e) => {
                e.preventDefault();
                handleInteract();
              }}
              onClick={() => {
                handleInteract();
                runPrimaryChain().undo().run();
              }}
              aria-label="Undo"
              className="inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Undo2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInteract();
            }}
            onClick={() => {
              handleInteract();
              runPrimaryChain().toggleBold().run();
            }}
            aria-label="Bold"
            aria-pressed={editor.isActive("bold")}
            className={cn(
              "inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-xl transition-colors cursor-pointer",
              editor.isActive("bold")
                ? "bg-brand-soft text-brand-text"
                : "text-foreground hover:bg-muted"
            )}
          >
            <Bold className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInteract();
            }}
            onClick={() => {
              handleInteract();
              runPrimaryChain().toggleItalic().run();
            }}
            aria-label="Italic"
            aria-pressed={editor.isActive("italic")}
            className={cn(
              "inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-xl transition-colors cursor-pointer",
              editor.isActive("italic")
                ? "bg-brand-soft text-brand-text"
                : "text-foreground hover:bg-muted"
            )}
          >
            <Italic className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInteract();
            }}
            onClick={() => {
              handleInteract();
              runPrimaryChain().toggleUnderline().run();
            }}
            aria-label="Underline"
            aria-pressed={editor.isActive("underline")}
            className={cn(
              "inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-xl transition-colors cursor-pointer",
              editor.isActive("underline")
                ? "bg-brand-soft text-brand-text"
                : "text-foreground hover:bg-muted"
            )}
          >
            <UnderlineIcon className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInteract();
            }}
            onClick={() => {
              handleInteract();
              runPrimaryChain()
                .toggleHighlight({ color: ctx.lastHighlightColor })
                .run();
            }}
            aria-label="Toggle highlight"
            aria-pressed={editor.isActive("highlight")}
            className={cn(
              "relative inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-xl transition-colors cursor-pointer",
              editor.isActive("highlight")
                ? "bg-brand-soft text-brand-text"
                : "text-foreground hover:bg-muted"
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
              className="relative inline-flex h-11 min-w-[40px] flex-1 items-center justify-center rounded-xl text-foreground hover:bg-muted disabled:opacity-40 transition-colors cursor-pointer"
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
                <span className="absolute right-1.5 top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-bold text-brand-foreground">
                  {activeEditor.imageCount}
                </span>
              ) : null}
            </button>
          ) : null}

          <button
            type="button"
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
              "inline-flex h-11 min-w-[42px] flex-1 items-center justify-center rounded-xl transition-colors cursor-pointer",
              effectiveMoreOpen
                ? "bg-brand text-brand-foreground"
                : "bg-surface-subtle text-foreground hover:bg-muted"
            )}
          >
            <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>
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
}: DesktopInlineToolbarProps) {
  const [popover, setPopover] = React.useState<
    null | "highlight" | "textColor" | "more"
  >(null);

  const activeHighlight = String(editor.getAttributes("highlight")?.color ?? "");
  const highlightColor = activeHighlight || lastHighlightColor;
  const effectivePopover = visible ? popover : null;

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
        className="flex flex-wrap items-center justify-between gap-1 rounded-t-2xl border-b border-border bg-surface-subtle/90 px-2 py-1.5"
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
                ? "bg-brand-soft text-brand-text"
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
                ? "bg-brand-soft text-brand-text"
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
                ? "bg-brand-soft text-brand-text"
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
                  ? "bg-brand-soft text-brand-text"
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
              type="button"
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
                  ? "bg-brand-soft text-brand-text"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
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
                ? "bg-brand-soft text-brand-text"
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
              <span className="text-[11px] tabular-nums">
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
                  : "bg-brand-soft/75 text-brand-text hover:bg-brand-soft"
              )}
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cloze</span>
            </button>
          ) : null}
        </div>

        {/* More Formatting Popover Trigger */}
        <button
          type="button"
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

      {/* Compact Desktop Popovers */}
      {effectivePopover === "highlight" ? (
        <div className="folio-popover absolute left-2 top-full z-30 mt-1.5 w-64 rounded-2xl border border-border-strong bg-popover p-3 shadow-lg">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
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

      {effectivePopover === "textColor" ? (
        <div className="folio-popover absolute left-10 top-full z-30 mt-1.5 w-64 rounded-2xl border border-border-strong bg-popover p-3 shadow-lg">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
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

      {effectivePopover === "more" ? (
        <div className="folio-popover absolute right-0 top-full z-30 mt-1.5">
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
