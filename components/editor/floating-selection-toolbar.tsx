"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  EyeOff,
  Highlighter,
  Italic,
  Link2,
  Palette,
  Underline as UnderlineIcon,
} from "lucide-react";
import { EditorColorPicker } from "@/components/editor/editor-color-picker";
import { cn } from "@/lib/utils";

interface FloatingSelectionToolbarProps {
  editor: Editor;
  containerRef: React.RefObject<HTMLDivElement | null>;
  disabled?: boolean;
  lastHighlightColor: string;
  onHighlightColorUsed: (color: string) => void;
  enableCloze?: boolean;
  onOpenLinkBar: () => void;
  onOpenClozeBar: () => void;
  onBeforeInteract?: () => void;
}

export function FloatingSelectionToolbar({
  editor,
  containerRef,
  disabled = false,
  lastHighlightColor,
  onHighlightColorUsed,
  enableCloze = false,
  onOpenLinkBar,
  onOpenClozeBar,
  onBeforeInteract,
}: FloatingSelectionToolbarProps) {
  const [coords, setCoords] = React.useState<{
    top: number;
    left: number;
  } | null>(null);
  const [openPicker, setOpenPicker] = React.useState<
    null | "highlight" | "text"
  >(null);

  React.useEffect(() => {
    if (disabled) return;

    const update = () => {
      const { from, to, empty } = editor.state.selection;
      if (empty || from === to || !editor.isFocused) {
        setCoords(null);
        setOpenPicker(null);
        return;
      }

      const container = containerRef.current;
      if (!container) return;

      try {
        const start = editor.view.coordsAtPos(from);
        const end = editor.view.coordsAtPos(to);
        const rect = container.getBoundingClientRect();

        const midX = (start.left + end.right) / 2 - rect.left;
        const clampedLeft = Math.max(
          132,
          Math.min(rect.width - 132, midX)
        );

        // Place above selection by default; flip below if too close to container top
        const aboveTop = start.top - rect.top - 48;
        const belowTop = end.bottom - rect.top + 8;
        const top = aboveTop >= 8 ? aboveTop : belowTop;

        setCoords({ top, left: clampedLeft });
      } catch {
        setCoords(null);
      }
    };

    const handleBlur = () => {
      window.setTimeout(() => {
        if (!editor.isFocused) {
          setCoords(null);
          setOpenPicker(null);
        }
      }, 160);
    };

    editor.on("selectionUpdate", update);
    editor.on("focus", update);
    editor.on("blur", handleBlur);
    return () => {
      editor.off("selectionUpdate", update);
      editor.off("focus", update);
      editor.off("blur", handleBlur);
    };
  }, [editor, containerRef, disabled]);

  if (disabled || !coords) return null;

  const activeHighlightColor = String(
    editor.getAttributes("highlight")?.color ?? ""
  );

  return (
    <div
      data-editor-chrome="true"
      role="toolbar"
      aria-label="Selection formatting"
      style={{
        top: coords.top,
        left: coords.left,
        transform: "translateX(-50%)",
      }}
      className="folio-popover absolute z-30 flex flex-col items-center gap-1.5"
    >
      <div className="flex items-center gap-0.5 rounded-full border border-border-strong bg-popover px-1.5 py-1 shadow-md">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => editor.chain().focus().toggleBold().run()}
          aria-label="Bold"
          aria-pressed={editor.isActive("bold")}
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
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
          aria-label="Italic"
          aria-pressed={editor.isActive("italic")}
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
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
          aria-label="Underline"
          aria-pressed={editor.isActive("underline")}
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
            editor.isActive("underline")
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <UnderlineIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() =>
            setOpenPicker((p) => (p === "highlight" ? null : "highlight"))
          }
          aria-label="Highlight color"
          aria-expanded={openPicker === "highlight"}
          className={cn(
            "relative inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
            editor.isActive("highlight") || openPicker === "highlight"
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
          <span
            aria-hidden="true"
            className="absolute bottom-1 h-1 w-3.5 rounded-full border border-black/15"
            style={{
              backgroundColor: activeHighlightColor || lastHighlightColor,
            }}
          />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => setOpenPicker((p) => (p === "text" ? null : "text"))}
          aria-label="Text color"
          aria-expanded={openPicker === "text"}
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
            openPicker === "text"
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <Palette className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => {
            onBeforeInteract?.();
            onOpenLinkBar();
          }}
          aria-label="Add or edit link"
          aria-pressed={editor.isActive("link")}
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
            editor.isActive("link")
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {enableCloze ? (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              onOpenClozeBar();
            }}
            aria-label="Hide as Cloze"
            aria-pressed={editor.isActive("cloze")}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors cursor-pointer",
              editor.isActive("cloze")
                ? "bg-brand text-brand-foreground"
                : "bg-brand-soft/70 text-brand-text hover:bg-brand-soft"
            )}
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cloze</span>
          </button>
        ) : null}
      </div>

      {openPicker ? (
        <div className="rounded-2xl border border-border-strong bg-popover px-3 py-2 shadow-lg">
          <EditorColorPicker
            editor={editor}
            mode={openPicker}
            size="sm"
            onBeforeInteract={onBeforeInteract}
            onApplied={(color) => {
              if (openPicker === "highlight" && color) {
                onHighlightColorUsed(color);
              }
              setOpenPicker(null);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
