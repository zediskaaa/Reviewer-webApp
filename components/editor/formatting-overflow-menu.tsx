"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Code,
  EyeOff,
  Heading,
  IndentDecrease,
  IndentIncrease,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Palette,
  Quote,
  Redo2,
  RemoveFormatting,
  Search,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { EditorColorPicker } from "@/components/editor/editor-color-picker";
import { CALLOUT_TONES, FONT_SIZE_PRESETS } from "@/lib/rich-text/schema";
import { cn } from "@/lib/utils";
import type { CalloutTone } from "@/types/database";

type SubPanel =
  | null
  | "heading"
  | "textColor"
  | "alignment"
  | "fontSize"
  | "callout"
  | "table";

export interface FormattingOverflowMenuProps {
  editor: Editor;
  enableCloze?: boolean;
  enableTables?: boolean;
  enableFindReplace?: boolean;
  /** When true (e.g. very narrow <360px phones), includes Undo in the overflow grid */
  includeUndo?: boolean;
  presentation: "sheet" | "popover";
  onClose: () => void;
  onHighlightColorPicked?: (color: string) => void;
  onTextColorPicked?: (color: string | null) => void;
  onOpenLinkBar?: () => void;
  onOpenClozeBar?: () => void;
  onToggleFindBar?: () => void;
  onBeforeInteract?: () => void;
  className?: string;
}

function OverflowTile({
  label,
  active = false,
  disabled = false,
  onClick,
  onBeforeInteract,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onBeforeInteract?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(e) => {
        e.preventDefault();
        onBeforeInteract?.();
      }}
      onClick={() => {
        onBeforeInteract?.();
        onClick();
      }}
      aria-pressed={active}
      className={cn(
        "flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:pointer-events-none cursor-pointer",
        active
          ? "border-brand bg-brand-soft text-brand-text"
          : "border-border bg-surface-subtle/80 text-foreground hover:bg-muted"
      )}
    >
      {children}
      <span className="truncate max-w-full leading-none">{label}</span>
    </button>
  );
}

export function FormattingOverflowMenu({
  editor,
  enableCloze = false,
  enableTables = false,
  enableFindReplace = false,
  includeUndo = false,
  presentation,
  onClose,
  onHighlightColorPicked,
  onTextColorPicked,
  onOpenLinkBar,
  onOpenClozeBar,
  onToggleFindBar,
  onBeforeInteract,
  className,
}: FormattingOverflowMenuProps) {
  const [subPanel, setSubPanel] = React.useState<SubPanel>(null);

  const toggleSub = (target: Exclude<SubPanel, null>) => {
    setSubPanel((prev) => (prev === target ? null : target));
  };

  const activeFontSize = String(
    editor.getAttributes("textStyle")?.fontSize ?? "1rem"
  );

  return (
    <div
      data-editor-chrome="true"
      role="dialog"
      aria-label="More formatting options"
      className={cn(
        "border border-border-strong bg-popover text-popover-foreground shadow-lg",
        presentation === "sheet"
          ? "w-full rounded-t-[20px] border-b-0 px-3.5 pb-3.5 pt-3 max-h-[54vh] overflow-y-auto"
          : "w-[min(360px,calc(100vw-2rem))] rounded-[18px] p-3.5 max-h-[68vh] overflow-y-auto",
        className
      )}
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          More formatting
        </span>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => {
            onBeforeInteract?.();
            onClose();
          }}
          aria-label="Close more formatting menu"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Expandable Inline Sub-Panels (keeps editor focused & selection preserved) */}
      {subPanel === "heading" ? (
        <div className="mb-3 grid grid-cols-4 gap-1.5 rounded-xl border border-border bg-surface-subtle p-1.5">
          {[
            { label: "Text", level: 0 as const },
            { label: "H1", level: 1 as const },
            { label: "H2", level: 2 as const },
            { label: "H3", level: 3 as const },
          ].map((item) => {
            const active =
              item.level === 0
                ? !editor.isActive("heading")
                : editor.isActive("heading", { level: item.level });
            return (
              <button
                key={item.label}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onBeforeInteract?.();
                }}
                onClick={() => {
                  onBeforeInteract?.();
                  if (item.level === 0) {
                    editor.chain().focus().setParagraph().run();
                  } else {
                    editor
                      .chain()
                      .focus()
                      .toggleHeading({ level: item.level })
                      .run();
                  }
                }}
                className={cn(
                  "h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                  active
                    ? "bg-brand text-brand-foreground"
                    : "text-foreground hover:bg-muted"
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {subPanel === "textColor" ? (
        <div className="mb-3 rounded-xl border border-border bg-surface-subtle p-2.5">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Text color
          </p>
          <EditorColorPicker
            editor={editor}
            mode="text"
            size="sm"
            onBeforeInteract={onBeforeInteract}
            onApplied={(c) => onTextColorPicked?.(c)}
          />
        </div>
      ) : null}

      {subPanel === "alignment" ? (
        <div className="mb-3 grid grid-cols-4 gap-1.5 rounded-xl border border-border bg-surface-subtle p-1.5">
          {(
            [
              { align: "left", label: "Left", Icon: AlignLeft },
              { align: "center", label: "Center", Icon: AlignCenter },
              { align: "right", label: "Right", Icon: AlignRight },
              { align: "justify", label: "Justify", Icon: AlignJustify },
            ] as const
          ).map(({ align, label, Icon }) => {
            const active = editor.isActive({ textAlign: align });
            return (
              <button
                key={align}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onBeforeInteract?.();
                }}
                onClick={() => {
                  onBeforeInteract?.();
                  editor.chain().focus().setTextAlign(align).run();
                }}
                aria-label={`Align ${label}`}
                className={cn(
                  "flex h-9 items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer",
                  active
                    ? "bg-brand text-brand-foreground"
                    : "text-foreground hover:bg-muted"
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : null}

      {subPanel === "fontSize" ? (
        <div className="mb-3 flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface-subtle p-1.5">
          {FONT_SIZE_PRESETS.map((preset) => {
            const active = activeFontSize === preset.value;
            return (
              <button
                key={preset.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onBeforeInteract?.();
                }}
                onClick={() => {
                  onBeforeInteract?.();
                  if (preset.value === "1rem") {
                    editor.chain().focus().unsetFontSize().run();
                  } else {
                    editor.chain().focus().setFontSize(preset.value).run();
                  }
                }}
                className={cn(
                  "flex-1 min-w-[54px] h-8 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "bg-brand text-brand-foreground"
                    : "text-foreground hover:bg-muted"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {subPanel === "callout" ? (
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-surface-subtle p-1.5">
          {(Object.keys(CALLOUT_TONES) as CalloutTone[]).map((tone) => (
            <button
              key={tone}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() => {
                onBeforeInteract?.();
                if (editor.isActive("callout")) {
                  editor.chain().focus().setCalloutTone(tone).run();
                } else {
                  editor.chain().focus().toggleCallout({ tone }).run();
                }
              }}
              className="rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              {CALLOUT_TONES[tone].label} callout
            </button>
          ))}
          {editor.isActive("callout") ? (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() => {
                onBeforeInteract?.();
                editor.chain().focus().toggleCallout().run();
              }}
              className="col-span-2 rounded-lg px-2.5 py-1.5 text-center text-xs text-destructive-text hover:bg-destructive-soft transition-colors cursor-pointer"
            >
              Remove callout
            </button>
          ) : null}
        </div>
      ) : null}

      {subPanel === "table" && enableTables ? (
        <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-subtle p-1.5">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run();
            }}
            className="rounded-lg px-2 py-2 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            Insert 3×3
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              editor.chain().focus().addRowAfter().run();
            }}
            className="rounded-lg px-2 py-2 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            + Row
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              editor.chain().focus().addColumnAfter().run();
            }}
            className="rounded-lg px-2 py-2 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            + Column
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              editor.chain().focus().deleteRow().run();
            }}
            className="rounded-lg px-2 py-2 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            − Row
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              editor.chain().focus().deleteColumn().run();
            }}
            className="rounded-lg px-2 py-2 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            − Column
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              editor.chain().focus().deleteTable().run();
            }}
            className="rounded-lg px-2 py-2 text-[11px] font-medium text-destructive-text hover:bg-destructive-soft disabled:opacity-40 cursor-pointer"
          >
            Delete
          </button>
        </div>
      ) : null}

      {/* Primary Overflow Tile Grid (Matches Reference Image 2) */}
      <div className="grid grid-cols-3 min-[380px]:grid-cols-4 gap-2">
        {includeUndo ? (
          <OverflowTile
            label="Undo"
            disabled={!editor.can().undo()}
            onBeforeInteract={onBeforeInteract}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          </OverflowTile>
        ) : null}

        <OverflowTile
          label="Heading"
          active={editor.isActive("heading") || subPanel === "heading"}
          onBeforeInteract={onBeforeInteract}
          onClick={() => toggleSub("heading")}
        >
          <Heading className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Text color"
          active={
            Boolean(editor.getAttributes("textStyle")?.color) ||
            subPanel === "textColor"
          }
          onBeforeInteract={onBeforeInteract}
          onClick={() => toggleSub("textColor")}
        >
          <Palette className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Strike"
          active={editor.isActive("strike")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Subscript"
          active={editor.isActive("subscript")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => editor.chain().focus().toggleSubscript().run()}
        >
          <SubscriptIcon className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Superscript"
          active={editor.isActive("superscript")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
        >
          <SuperscriptIcon className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Bullet list"
          active={editor.isActive("bulletList")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Numbered"
          active={editor.isActive("orderedList")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Checklist"
          active={editor.isActive("taskList")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <ListChecks className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Alignment"
          active={subPanel === "alignment"}
          onBeforeInteract={onBeforeInteract}
          onClick={() => toggleSub("alignment")}
        >
          <AlignLeft className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Link"
          active={editor.isActive("link")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => {
            onOpenLinkBar?.();
            onClose();
          }}
        >
          <Link2 className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Redo"
          disabled={!editor.can().redo()}
          onBeforeInteract={onBeforeInteract}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo2 className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Clear"
          onBeforeInteract={onBeforeInteract}
          onClick={() =>
            editor.chain().focus().clearNodes().unsetAllMarks().run()
          }
        >
          <RemoveFormatting className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>
      </div>

      {/* Compact Secondary Document & Structure Controls */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => toggleSub("fontSize")}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium transition-colors cursor-pointer",
            subPanel === "fontSize"
              ? "border-brand bg-brand-soft text-brand-text"
              : "bg-surface-subtle/70 text-muted-foreground hover:text-foreground"
          )}
        >
          <Type className="h-3.5 w-3.5" aria-hidden="true" />
          Size
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => editor.chain().focus().outdent().run()}
          aria-label="Decrease indent"
          title="Decrease indent"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-subtle/70 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <IndentDecrease className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => editor.chain().focus().indent().run()}
          aria-label="Increase indent"
          title="Increase indent"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-subtle/70 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <IndentIncrease className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => editor.chain().focus().toggleCode().run()}
          aria-label="Inline code"
          title="Inline code"
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border transition-colors cursor-pointer",
            editor.isActive("code")
              ? "border-brand bg-brand-soft text-brand-text"
              : "bg-surface-subtle/70 text-muted-foreground hover:text-foreground"
          )}
        >
          <Code className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          aria-label="Blockquote"
          title="Blockquote"
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border transition-colors cursor-pointer",
            editor.isActive("blockquote")
              ? "border-brand bg-brand-soft text-brand-text"
              : "bg-surface-subtle/70 text-muted-foreground hover:text-foreground"
          )}
        >
          <Quote className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => toggleSub("callout")}
          aria-label="Callout block"
          title="Callout block"
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium transition-colors cursor-pointer",
            editor.isActive("callout") || subPanel === "callout"
              ? "border-brand bg-brand-soft text-brand-text"
              : "bg-surface-subtle/70 text-muted-foreground hover:text-foreground"
          )}
        >
          <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />
          Callout
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          aria-label="Horizontal divider"
          title="Horizontal divider"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-subtle/70 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {enableTables ? (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => toggleSub("table")}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium transition-colors cursor-pointer",
              editor.isActive("table") || subPanel === "table"
                ? "border-brand bg-brand-soft text-brand-text"
                : "bg-surface-subtle/70 text-muted-foreground hover:text-foreground"
            )}
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            Table
          </button>
        ) : null}

        {enableFindReplace ? (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onToggleFindBar?.();
              onClose();
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface-subtle/70 px-2.5 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Find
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
              onOpenClozeBar?.();
              onClose();
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-brand/40 bg-brand-soft px-2.5 text-[11px] font-semibold text-brand-text transition-colors cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            Cloze
          </button>
        ) : null}
      </div>

      {/* Dedicated Highlight Colors Row (Matches Reference Image 2) */}
      <div className="mt-3 border-t border-border pt-3">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          Highlight colors
        </p>
        <EditorColorPicker
          editor={editor}
          mode="highlight"
          size="md"
          onBeforeInteract={onBeforeInteract}
          onApplied={(color) => {
            if (color) onHighlightColorPicked?.(color);
          }}
        />
      </div>
    </div>
  );
}
