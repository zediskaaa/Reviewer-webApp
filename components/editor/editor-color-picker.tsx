"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { Ban } from "lucide-react";
import type { SavedEditorSelection } from "@/components/editor/active-editor-context";
import {
  HIGHLIGHT_PRESETS,
  TEXT_COLOR_PRESETS,
} from "@/lib/rich-text/schema";
import { cn } from "@/lib/utils";
import type { HighlightPresetId } from "@/types/database";

export interface EditorColorPickerProps {
  editor: Editor;
  mode: "highlight" | "text";
  onApplied?: (color: string | null) => void;
  onBeforeInteract?: () => void;
  onAfterCommand?: () => void;
  getSavedSelection?: () => SavedEditorSelection | null;
  /** Set false inside mobile/tablet sheets so picking a color doesn't re-open the virtual keyboard */
  focusEditorOnCommand?: boolean;
  size?: "sm" | "compact" | "md";
  className?: string;
}

export function EditorColorPicker({
  editor,
  mode,
  onApplied,
  onBeforeInteract,
  onAfterCommand,
  getSavedSelection,
  focusEditorOnCommand = true,
  size = "md",
  className,
}: EditorColorPickerProps) {
  const swatchSize =
    size === "sm" ? "h-6 w-6" : size === "compact" ? "h-7 w-7" : "h-8 w-8";

  const runChain = () => {
    const chain = focusEditorOnCommand
      ? editor.chain().focus()
      : editor.chain();
    if (!focusEditorOnCommand && editor.state.selection.empty) {
      const saved = getSavedSelection?.();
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

  if (mode === "highlight") {
    const activeColor = String(
      editor.getAttributes("highlight")?.color ?? ""
    ).toLowerCase();

    return (
      <div
        data-editor-chrome="true"
        role="group"
        aria-label="Highlight colors"
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          className
        )}
      >
        {(Object.keys(HIGHLIGHT_PRESETS) as HighlightPresetId[]).map((id) => {
          const preset = HIGHLIGHT_PRESETS[id];
          const isActive =
            editor.isActive("highlight") &&
            activeColor === preset.color.toLowerCase();

          return (
            <button
              key={id}
              type="button"
              onPointerDown={() => onBeforeInteract?.()}
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() => {
                onBeforeInteract?.();
                runChain()
                  .toggleHighlight({ color: preset.color })
                  .run();
                onApplied?.(preset.color);
                onAfterCommand?.();
              }}
              aria-label={`Highlight ${preset.label}`}
              aria-pressed={isActive}
              title={preset.label}
              className={cn(
                "rounded-full border transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                swatchSize,
                preset.swatchClass,
                isActive && "ring-2 ring-brand ring-offset-2 ring-offset-popover"
              )}
            />
          );
        })}

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => {
            onBeforeInteract?.();
            runChain().unsetHighlight().run();
            onApplied?.(null);
            onAfterCommand?.();
          }}
          aria-label="Remove highlight"
          title="Remove highlight"
          className={cn(
            "inline-flex items-center justify-center rounded-full border border-border-strong bg-surface-subtle text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
            swatchSize
          )}
        >
          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const activeTextColor = String(
    editor.getAttributes("textStyle")?.color ?? ""
  ).toLowerCase();

  return (
    <div
      data-editor-chrome="true"
      role="group"
      aria-label="Text colors"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2",
        className
      )}
    >
      {TEXT_COLOR_PRESETS.filter(
        (preset): preset is typeof preset & { color: string } =>
          preset.color !== null
      ).map((preset) => {
        const isActive = activeTextColor === preset.color.toLowerCase();
        return (
          <button
            key={preset.id}
            type="button"
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              runChain().setColor(preset.color).run();
              onApplied?.(preset.color);
              onAfterCommand?.();
            }}
            aria-label={`Text color ${preset.label}`}
            aria-pressed={isActive}
            title={preset.label}
            className={cn(
              "inline-flex items-center justify-center rounded-full border border-border-strong transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
              swatchSize,
              isActive && "ring-2 ring-brand ring-offset-2 ring-offset-popover"
            )}
            style={{ backgroundColor: preset.color }}
          />
        );
      })}

      <button
        type="button"
        onPointerDown={() => onBeforeInteract?.()}
        onMouseDown={(e) => {
          e.preventDefault();
          onBeforeInteract?.();
        }}
        onClick={() => {
          onBeforeInteract?.();
          runChain().unsetColor().run();
          onApplied?.(null);
          onAfterCommand?.();
        }}
        aria-label="Reset text color"
        title="Default text color"
        className={cn(
          "inline-flex items-center justify-center rounded-full border border-border-strong bg-surface-subtle text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          swatchSize
        )}
      >
        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
