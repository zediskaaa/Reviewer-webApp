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
import type { SavedEditorSelection } from "@/components/editor/active-editor-context";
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
  /** When true (e.g. very narrow <360px phones), includes Undo in the overflow strip */
  includeUndo?: boolean;
  presentation: "sheet" | "popover";
  /** Dynamic max-height cap in pixels for compact sheet presentation */
  maxHeightPx?: number;
  /** Optional open/closed transition state for animated dismissal */
  dataState?: "open" | "closed";
  getSavedSelection?: () => SavedEditorSelection | null;
  onClose: () => void;
  onHighlightColorPicked?: (color: string) => void;
  onTextColorPicked?: (color: string | null) => void;
  onOpenLinkBar?: () => void;
  onOpenClozeBar?: () => void;
  onToggleFindBar?: () => void;
  onBeforeInteract?: () => void;
  onAfterCommand?: () => void;
  className?: string;
}

function OverflowTile({
  label,
  active = false,
  disabled = false,
  compact = false,
  onClick,
  onBeforeInteract,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onClick: () => void;
  onBeforeInteract?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={() => onBeforeInteract?.()}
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
        "flex flex-col items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35 disabled:pointer-events-none cursor-pointer",
        compact ? "min-h-[44px] py-1.5" : "min-h-[50px] py-2",
        active
          ? "bg-brand-soft text-brand-text"
          : "text-foreground/90 hover:bg-surface-subtle active:bg-muted"
      )}
    >
      {children}
      <span className="truncate max-w-full leading-none text-[10.5px]">
        {label}
      </span>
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
  maxHeightPx,
  dataState,
  getSavedSelection,
  onClose,
  onHighlightColorPicked,
  onTextColorPicked,
  onOpenLinkBar,
  onOpenClozeBar,
  onToggleFindBar,
  onBeforeInteract,
  onAfterCommand,
  className,
}: FormattingOverflowMenuProps) {
  const [subPanel, setSubPanel] = React.useState<SubPanel>(null);
  const isSheet = presentation === "sheet";
  // On mobile/tablet sheet, apply formatting without calling `.focus()` on contenteditable
  // so Android/iOS/iPadOS keeps the virtual keyboard dismissed while the user picks styles.
  const focusOnCommand = !isSheet;

  const runChain = () => {
    const chain = focusOnCommand ? editor.chain().focus() : editor.chain();
    if (!focusOnCommand && editor.state.selection.empty) {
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

  const runCommand = (apply: (chain: ReturnType<typeof runChain>) => void) => {
    apply(runChain());
    onAfterCommand?.();
  };

  const toggleSub = (target: Exclude<SubPanel, null>) => {
    setSubPanel((prev) => (prev === target ? null : target));
    onAfterCommand?.();
  };

  const activeFontSize = String(
    editor.getAttributes("textStyle")?.fontSize ?? "1rem"
  );

  return (
    <div
      data-editor-chrome="true"
      data-state={dataState}
      role="region"
      aria-label="More formatting options"
      style={
        isSheet
          ? { maxHeight: maxHeightPx ? `${maxHeightPx}px` : "42dvh" }
          : undefined
      }
      className={cn(
        "border border-border-strong/90 bg-popover text-popover-foreground",
        isSheet
          ? "folio-editor-panel w-full overflow-y-auto overscroll-contain rounded-[18px] px-3 py-2.5 shadow-sm"
          : "w-[min(360px,calc(100vw-2rem))] rounded-[18px] p-3.5 max-h-[68vh] overflow-y-auto shadow-lg",
        className
      )}
    >
      {/* Compact Header */}
      <div className={cn("flex items-center justify-between gap-2", isSheet ? "mb-1.5" : "mb-2.5")}>
        <span className="text-xs font-semibold tracking-tight text-foreground">
          More formatting
        </span>
        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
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

      {/* Expandable Inline Sub-Panels */}
      {subPanel === "heading" ? (
        <div className="mb-2 grid grid-cols-4 gap-1 rounded-xl border border-border bg-surface-subtle p-1">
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
                onPointerDown={() => onBeforeInteract?.()}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onBeforeInteract?.();
                }}
                onClick={() => {
                  onBeforeInteract?.();
                  runCommand((c) => {
                    if (item.level === 0) c.setParagraph().run();
                    else c.toggleHeading({ level: item.level }).run();
                  });
                }}
                className={cn(
                  "h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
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
        <div className="mb-2 rounded-xl border border-border bg-surface-subtle px-2.5 py-2">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Text color
          </p>
          <EditorColorPicker
            editor={editor}
            mode="text"
            size="sm"
            focusEditorOnCommand={focusOnCommand}
            getSavedSelection={getSavedSelection}
            onBeforeInteract={onBeforeInteract}
            onAfterCommand={onAfterCommand}
            onApplied={(c) => onTextColorPicked?.(c)}
          />
        </div>
      ) : null}

      {subPanel === "alignment" ? (
        <div className="mb-2 grid grid-cols-4 gap-1 rounded-xl border border-border bg-surface-subtle p-1">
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
                onPointerDown={() => onBeforeInteract?.()}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onBeforeInteract?.();
                }}
                onClick={() => {
                  onBeforeInteract?.();
                  runCommand((c) => c.setTextAlign(align).run());
                }}
                aria-label={`Align ${label}`}
                className={cn(
                  "flex h-8 items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer",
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
        <div className="mb-2 flex flex-wrap gap-1 rounded-xl border border-border bg-surface-subtle p-1">
          {FONT_SIZE_PRESETS.map((preset) => {
            const active = activeFontSize === preset.value;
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
                  runCommand((c) => {
                    if (preset.value === "1rem") c.unsetFontSize().run();
                    else c.setFontSize(preset.value).run();
                  });
                }}
                className={cn(
                  "flex-1 min-w-[50px] h-8 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer",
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
        <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface-subtle p-1">
          {(Object.keys(CALLOUT_TONES) as CalloutTone[]).map((tone) => (
            <button
              key={tone}
              type="button"
              onPointerDown={() => onBeforeInteract?.()}
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() => {
                onBeforeInteract?.();
                runCommand((c) => {
                  if (editor.isActive("callout")) c.setCalloutTone(tone).run();
                  else c.toggleCallout({ tone }).run();
                });
              }}
              className="rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              {CALLOUT_TONES[tone].label} callout
            </button>
          ))}
          {editor.isActive("callout") ? (
            <button
              type="button"
              onPointerDown={() => onBeforeInteract?.()}
              onMouseDown={(e) => {
                e.preventDefault();
                onBeforeInteract?.();
              }}
              onClick={() => {
                onBeforeInteract?.();
                runCommand((c) => c.toggleCallout().run());
              }}
              className="col-span-2 rounded-lg px-2.5 py-1.5 text-center text-xs text-destructive-text hover:bg-destructive-soft transition-colors cursor-pointer"
            >
              Remove callout
            </button>
          ) : null}
        </div>
      ) : null}

      {subPanel === "table" && enableTables ? (
        <div className="mb-2 grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface-subtle p-1">
          <button
            type="button"
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              runCommand((c) =>
                c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              );
            }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            Insert 3×3
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              runCommand((c) => c.addRowAfter().run());
            }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            + Row
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              runCommand((c) => c.addColumnAfter().run());
            }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            + Column
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              runCommand((c) => c.deleteRow().run());
            }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            − Row
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              runCommand((c) => c.deleteColumn().run());
            }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
          >
            − Column
          </button>
          <button
            type="button"
            disabled={!editor.isActive("table")}
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onBeforeInteract?.();
              runCommand((c) => c.deleteTable().run());
            }}
            className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-destructive-text hover:bg-destructive-soft disabled:opacity-40 cursor-pointer"
          >
            Delete
          </button>
        </div>
      ) : null}

      {/* Compact 4-Column Primary Tool Grid (borderless, balanced, scannable) */}
      <div className="grid grid-cols-4 gap-1">
        <OverflowTile
          label="Heading"
          compact={isSheet}
          active={editor.isActive("heading") || subPanel === "heading"}
          onBeforeInteract={onBeforeInteract}
          onClick={() => toggleSub("heading")}
        >
          <Heading className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Color"
          compact={isSheet}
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
          compact={isSheet}
          active={editor.isActive("strike")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => runCommand((c) => c.toggleStrike().run())}
        >
          <Strikethrough className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Subscript"
          compact={isSheet}
          active={editor.isActive("subscript")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => runCommand((c) => c.toggleSubscript().run())}
        >
          <SubscriptIcon className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Superscript"
          compact={isSheet}
          active={editor.isActive("superscript")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => runCommand((c) => c.toggleSuperscript().run())}
        >
          <SuperscriptIcon className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Bullet"
          compact={isSheet}
          active={editor.isActive("bulletList")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => runCommand((c) => c.toggleBulletList().run())}
        >
          <List className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Numbered"
          compact={isSheet}
          active={editor.isActive("orderedList")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => runCommand((c) => c.toggleOrderedList().run())}
        >
          <ListOrdered className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Checklist"
          compact={isSheet}
          active={editor.isActive("taskList")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => runCommand((c) => c.toggleTaskList().run())}
        >
          <ListChecks className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Align"
          compact={isSheet}
          active={subPanel === "alignment"}
          onBeforeInteract={onBeforeInteract}
          onClick={() => toggleSub("alignment")}
        >
          <AlignLeft className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        <OverflowTile
          label="Link"
          compact={isSheet}
          active={editor.isActive("link")}
          onBeforeInteract={onBeforeInteract}
          onClick={() => {
            onOpenLinkBar?.();
            onClose();
          }}
        >
          <Link2 className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>

        {enableTables ? (
          <OverflowTile
            label="Table"
            compact={isSheet}
            active={editor.isActive("table") || subPanel === "table"}
            onBeforeInteract={onBeforeInteract}
            onClick={() => toggleSub("table")}
          >
            <Table2 className="h-4 w-4" aria-hidden="true" />
          </OverflowTile>
        ) : (
          <OverflowTile
            label="Redo"
            compact={isSheet}
            disabled={!editor.can().redo()}
            onBeforeInteract={onBeforeInteract}
            onClick={() => runCommand((c) => c.redo().run())}
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
          </OverflowTile>
        )}

        <OverflowTile
          label="Clear"
          compact={isSheet}
          onBeforeInteract={onBeforeInteract}
          onClick={() =>
            runCommand((c) => c.clearNodes().unsetAllMarks().run())
          }
        >
          <RemoveFormatting className="h-4 w-4" aria-hidden="true" />
        </OverflowTile>
      </div>

      {/* Compact Single-Row Secondary Controls (keeps every tool accessible without vertical bloat) */}
      <div
        className={cn(
          "mt-2 flex items-center gap-1 border-t border-border/75 pt-2",
          isSheet
            ? "overflow-x-auto folio-no-scrollbar"
            : "flex-wrap"
        )}
      >
        {includeUndo ? (
          <button
            type="button"
            disabled={!editor.can().undo()}
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => runCommand((c) => c.undo().run())}
            aria-label="Undo"
            title="Undo"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:bg-surface-subtle hover:text-foreground disabled:opacity-35 transition-colors cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            Undo
          </button>
        ) : null}

        {enableTables ? (
          <button
            type="button"
            disabled={!editor.can().redo()}
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => runCommand((c) => c.redo().run())}
            aria-label="Redo"
            title="Redo"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-subtle hover:text-foreground disabled:opacity-35 transition-colors cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => toggleSub("fontSize")}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors cursor-pointer",
            subPanel === "fontSize"
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
          )}
        >
          <Type className="h-3.5 w-3.5" aria-hidden="true" />
          Size
        </button>

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => runCommand((c) => c.outdent().run())}
          aria-label="Decrease indent"
          title="Decrease indent"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
        >
          <IndentDecrease className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => runCommand((c) => c.indent().run())}
          aria-label="Increase indent"
          title="Increase indent"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
        >
          <IndentIncrease className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => runCommand((c) => c.toggleCode().run())}
          aria-label="Inline code"
          title="Inline code"
          className={cn(
            "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer",
            editor.isActive("code")
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
          )}
        >
          <Code className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => runCommand((c) => c.toggleBlockquote().run())}
          aria-label="Blockquote"
          title="Blockquote"
          className={cn(
            "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer",
            editor.isActive("blockquote")
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
          )}
        >
          <Quote className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => toggleSub("callout")}
          aria-label="Callout block"
          title="Callout block"
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors cursor-pointer",
            editor.isActive("callout") || subPanel === "callout"
              ? "bg-brand-soft text-brand-text"
              : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
          )}
        >
          <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />
          Callout
        </button>

        <button
          type="button"
          onPointerDown={() => onBeforeInteract?.()}
          onMouseDown={(e) => {
            e.preventDefault();
            onBeforeInteract?.();
          }}
          onClick={() => runCommand((c) => c.setHorizontalRule().run())}
          aria-label="Horizontal divider"
          title="Horizontal divider"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {enableFindReplace ? (
          <button
            type="button"
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onToggleFindBar?.();
              onClose();
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Find
          </button>
        ) : null}

        {enableCloze ? (
          <button
            type="button"
            onPointerDown={() => onBeforeInteract?.()}
            onMouseDown={(e) => {
              e.preventDefault();
              onBeforeInteract?.();
            }}
            onClick={() => {
              onOpenClozeBar?.();
              onClose();
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-brand-soft px-2.5 text-[11px] font-semibold text-brand-text transition-colors cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            Cloze
          </button>
        ) : null}
      </div>

      {/* Compact Highlight Swatches Row */}
      <div
        className={cn(
          "border-t border-border/75",
          isSheet ? "mt-2 pt-2" : "mt-2.5 pt-2.5"
        )}
      >
        {!isSheet ? (
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Highlight colors
          </p>
        ) : null}
        <EditorColorPicker
          editor={editor}
          mode="highlight"
          size={isSheet ? "compact" : "md"}
          focusEditorOnCommand={focusOnCommand}
          getSavedSelection={getSavedSelection}
          onBeforeInteract={onBeforeInteract}
          onAfterCommand={onAfterCommand}
          onApplied={(color) => {
            if (color) onHighlightColorPicked?.(color);
          }}
        />
      </div>
    </div>
  );
}
