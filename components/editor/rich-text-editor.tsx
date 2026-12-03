"use client";

import * as React from "react";
import {
  EditorContent,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
} from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ChevronUp,
  Code,
  Eraser,
  EyeOff,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Loader2,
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
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  X,
} from "lucide-react";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { StudyImageNodeView } from "@/components/editor/study-image-node-view";
import { ImagePickerDialog } from "@/components/editor/image-picker-dialog";
import {
  createFolioExtensions,
  type FindReplaceStorage,
} from "@/lib/editor/extensions";
import {
  CALLOUT_TONES,
  EMPTY_RICH_TEXT_DOC,
  FONT_SIZE_PRESETS,
  HIGHLIGHT_PRESETS,
  TEXT_COLOR_PRESETS,
  countImagesInDoc,
  isSafeUrl,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import {
  IMAGE_CONTEXT_LIMITS,
  type ImageContextKind,
} from "@/lib/images/config";
import { uploadStudyImage } from "@/lib/images/storage";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifyError, notifyInfo, notifyWarning } from "@/lib/ui/toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type {
  CalloutTone,
  HighlightPresetId,
  RichTextDoc,
} from "@/types/database";

export interface RichTextEditorProps {
  value: RichTextDoc | null;
  onChange: (doc: RichTextDoc) => void;
  context?: ImageContextKind;
  variant?: "full" | "compact";
  placeholder?: string;
  enableCloze?: boolean;
  enableTables?: boolean;
  enableImages?: boolean;
  enableFindReplace?: boolean;
  minHeightClassName?: string;
  ariaLabel?: string;
  className?: string;
}

function ToolbarButton({
  active = false,
  disabled = false,
  onClick,
  label,
  children,
  className,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-xs font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none",
        active
          ? "bg-brand-soft text-brand-text"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
        className
      )}
    >
      {children}
    </button>
  );
}

export function RichTextEditor({
  value,
  onChange,
  context = "reviewer",
  variant = "full",
  placeholder = "Start writing...",
  enableCloze = false,
  enableTables = variant === "full",
  enableImages = true,
  enableFindReplace = variant === "full",
  minHeightClassName = variant === "full" ? "min-h-[300px]" : "min-h-[140px]",
  ariaLabel = "Rich text editor",
  className,
}: RichTextEditorProps) {
  const { userId } = useWorkspaceAuth();
  const maxImages = IMAGE_CONTEXT_LIMITS[context];

  const [imagePickerOpen, setImagePickerOpen] = React.useState(false);
  const [linkBarOpen, setLinkBarOpen] = React.useState(false);
  const [linkUrl, setLinkUrl] = React.useState("");
  const [clozeBarOpen, setClozeBarOpen] = React.useState(false);
  const [clozeGroup, setClozeGroup] = React.useState(1);
  const [clozeHint, setClozeHint] = React.useState("");
  const [findOpen, setFindOpen] = React.useState(false);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [replaceTerm, setReplaceTerm] = React.useState("");
  const [caseSensitive, setCaseSensitive] = React.useState(false);
  const [uploadingInline, setUploadingInline] = React.useState(false);
  const [inlineProgress, setInlineProgress] = React.useState(0);

  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const [floatingPos, setFloatingPos] = React.useState<{
    top: number;
    left: number;
  } | null>(null);

  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const lastEmittedJsonRef = React.useRef<string>("");

  const imageNodeView = React.useMemo(
    () => ReactNodeViewRenderer(StudyImageNodeView),
    []
  );

  const extensions = React.useMemo(
    () =>
      createFolioExtensions({
        placeholder,
        enableCloze,
        enableTables,
        enableImages,
        imageNodeView,
      }),
    [placeholder, enableCloze, enableTables, enableImages, imageNodeView]
  );

  const handleDirectImageFiles = React.useCallback(
    async (editorInstance: Editor, files: File[]) => {
      if (!enableImages || files.length === 0) return;

      const currentDoc = sanitizeRichTextDoc(editorInstance.getJSON());
      let currentCount = countImagesInDoc(currentDoc);

      for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        if (currentCount >= maxImages) {
          notifyWarning(
            `Maximum ${maxImages} image${maxImages === 1 ? "" : "s"} allowed here.`
          );
          break;
        }

        setUploadingInline(true);
        setInlineProgress(10);
        try {
          const uploaded = await uploadStudyImage(userId, file, {
            onProgress: setInlineProgress,
          });
          editorInstance
            .chain()
            .focus()
            .insertStudyImage({
              imageId: uploaded.imageId,
              widthPercent: 100,
              align: "center",
              caption: "",
              alt: "",
            })
            .run();
          currentCount += 1;
        } catch (err) {
          notifyError(
            "Image upload failed",
            getFriendlyErrorMessage(err, "Unable to upload pasted/dropped image.")
          );
        } finally {
          setUploadingInline(false);
          setInlineProgress(0);
        }
      }
    },
    [enableImages, maxImages, userId]
  );

  const editorRef = React.useRef<Editor | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions,
    content: value ?? EMPTY_RICH_TEXT_DOC,
    editorProps: {
      attributes: {
        "aria-label": ariaLabel,
        role: "textbox",
        "aria-multiline": "true",
        class: cn(
          "reviewer-prose px-4 py-3.5 text-sm sm:text-[15px] focus:outline-none",
          minHeightClassName
        ),
      },
      handlePaste: (_view, event) => {
        if (!enableImages) return false;
        const items = Array.from(event.clipboardData?.items ?? []);
        const imageFiles = items
          .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
          .map((item) => item.getAsFile())
          .filter((f): f is File => Boolean(f));
        if (imageFiles.length === 0) return false;
        event.preventDefault();
        if (editorRef.current) {
          void handleDirectImageFiles(editorRef.current, imageFiles);
        }
        return true;
      },
      handleDrop: (_view, event) => {
        if (!enableImages) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          f.type.startsWith("image/")
        );
        if (files.length === 0) return false;
        event.preventDefault();
        if (editorRef.current) {
          void handleDirectImageFiles(editorRef.current, files);
        }
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const sanitized = sanitizeRichTextDoc(ed.getJSON()) ?? EMPTY_RICH_TEXT_DOC;
      const serialized = JSON.stringify(sanitized);
      lastEmittedJsonRef.current = serialized;
      onChangeRef.current(sanitized);
    },
  });

  React.useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Sync external value updates (e.g. draft restore or opening another item) without clobbering cursor
  React.useEffect(() => {
    if (!editor || !value) return;
    const incoming = JSON.stringify(value);
    if (incoming === lastEmittedJsonRef.current) return;
    const current = JSON.stringify(
      sanitizeRichTextDoc(editor.getJSON()) ?? EMPTY_RICH_TEXT_DOC
    );
    if (incoming !== current) {
      lastEmittedJsonRef.current = incoming;
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  // Compute accessible floating selection toolbar coordinates on selection changes
  React.useEffect(() => {
    if (!editor) return;

    const updateFloating = () => {
      const { from, to, empty } = editor.state.selection;
      if (empty || from === to || !editor.isFocused) {
        setFloatingPos(null);
        return;
      }

      const wrapper = wrapperRef.current;
      if (!wrapper) {
        setFloatingPos(null);
        return;
      }

      try {
        const start = editor.view.coordsAtPos(from);
        const end = editor.view.coordsAtPos(to);
        const rect = wrapper.getBoundingClientRect();
        const midX = (start.left + end.right) / 2 - rect.left;
        const clampedLeft = Math.max(
          140,
          Math.min(rect.width - 140, midX)
        );
        const top = Math.max(8, start.top - rect.top - 48);
        setFloatingPos({ top, left: clampedLeft });
      } catch {
        setFloatingPos(null);
      }
    };

    const handleBlur = () => {
      // Short delay so clicks on the floating toolbar execute before hiding
      window.setTimeout(() => {
        if (!editor.isFocused) setFloatingPos(null);
      }, 150);
    };

    editor.on("selectionUpdate", updateFloating);
    editor.on("focus", updateFloating);
    editor.on("blur", handleBlur);
    return () => {
      editor.off("selectionUpdate", updateFloating);
      editor.off("focus", updateFloating);
      editor.off("blur", handleBlur);
    };
  }, [editor]);

  // Ctrl+F / Cmd+F opens inline Find & Replace when focus is inside the editor
  React.useEffect(() => {
    if (!enableFindReplace || !wrapperRef.current) return;
    const el = wrapperRef.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
      }
    };
    el.addEventListener("keydown", onKeyDown);
    return () => el.removeEventListener("keydown", onKeyDown);
  }, [enableFindReplace]);

  const currentImageCount = editor
    ? countImagesInDoc(sanitizeRichTextDoc(editor.getJSON()))
    : countImagesInDoc(value);

  const openLinkPrompt = () => {
    if (!editor) return;
    const prev = String(editor.getAttributes("link").href ?? "");
    setLinkUrl(prev);
    setLinkBarOpen(true);
  };

  const applyLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkBarOpen(false);
      return;
    }
    const candidate =
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://") ||
      trimmed.startsWith("mailto:")
        ? trimmed
        : `https://${trimmed}`;

    if (!isSafeUrl(candidate)) {
      notifyError("Invalid link", "Enter a valid https://, http://, or mailto: link.");
      return;
    }

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: candidate })
      .run();
    setLinkBarOpen(false);
    setLinkUrl("");
  };

  const openClozePrompt = () => {
    if (!editor) return;
    const current = editor.getAttributes("cloze");
    if (current?.group) {
      setClozeGroup(Number(current.group));
      setClozeHint(String(current.hint ?? ""));
    } else {
      // Suggest next group or reuse group 1
      setClozeGroup(1);
      setClozeHint("");
    }
    setClozeBarOpen(true);
  };

  const applyCloze = () => {
    if (!editor) return;
    const { empty } = editor.state.selection;
    if (empty && !editor.isActive("cloze")) {
      notifyInfo("Select the text you want to hide as a cloze deletion first.");
      return;
    }
    editor
      .chain()
      .focus()
      .setCloze({
        group: Math.min(20, Math.max(1, clozeGroup)),
        hint: clozeHint.trim() || null,
      })
      .run();
    setClozeBarOpen(false);
    setClozeHint("");
  };

  const findStorage = (
    editor?.storage as unknown as { findReplace?: FindReplaceStorage } | undefined
  )?.findReplace;

  const activeHeadingLabel = editor?.isActive("heading", { level: 1 })
    ? "H1"
    : editor?.isActive("heading", { level: 2 })
      ? "H2"
      : editor?.isActive("heading", { level: 3 })
        ? "H3"
        : "Text";

  const activeFontSize = String(
    editor?.getAttributes("textStyle")?.fontSize ?? "1rem"
  );
  const activeFontLabel =
    FONT_SIZE_PRESETS.find((f) => f.value === activeFontSize)?.label ?? "Normal";

  return (
    <div
      ref={wrapperRef}
      className={cn(
        "folio-tiptap-surface relative rounded-2xl border border-border bg-card transition-colors focus-within:border-brand/70",
        className
      )}
    >
      {/* Sticky Main Toolbar */}
      <div
        role="toolbar"
        aria-label="Formatting toolbar"
        className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-t-2xl border-b border-border bg-surface-subtle/95 px-2 py-1.5 backdrop-blur-sm"
      >
        {/* Undo / Redo */}
        <ToolbarButton
          label="Undo (Ctrl+Z)"
          disabled={!editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Redo (Ctrl+Y)"
          disabled={!editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

        {/* Heading / Block Type */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              aria-label="Text style and headings"
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <span>{activeHeadingLabel}</span>
              <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-40">
            <DropdownMenuItem
              onSelect={() => editor?.chain().focus().setParagraph().run()}
            >
              Paragraph
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                editor?.chain().focus().toggleHeading({ level: 1 }).run()
              }
              className="text-base font-semibold"
            >
              Heading 1
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                editor?.chain().focus().toggleHeading({ level: 2 }).run()
              }
              className="text-sm font-semibold"
            >
              Heading 2
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                editor?.chain().focus().toggleHeading({ level: 3 }).run()
              }
              className="text-xs font-semibold"
            >
              Heading 3
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Font size presets */}
        {variant === "full" ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                aria-label="Font size"
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <Type className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{activeFontLabel}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-36">
              {FONT_SIZE_PRESETS.map((preset) => (
                <DropdownMenuItem
                  key={preset.id}
                  onSelect={() => {
                    if (preset.value === "1rem") {
                      editor?.chain().focus().unsetFontSize().run();
                    } else {
                      editor?.chain().focus().setFontSize(preset.value).run();
                    }
                  }}
                >
                  <span style={{ fontSize: preset.value }}>{preset.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

        {/* Core Inline Formatting */}
        <ToolbarButton
          label="Bold (Ctrl+B)"
          active={editor?.isActive("bold")}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Italic (Ctrl+I)"
          active={editor?.isActive("italic")}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Underline (Ctrl+U)"
          active={editor?.isActive("underline")}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          active={editor?.isActive("strike")}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Subscript"
          active={editor?.isActive("subscript")}
          onClick={() => editor?.chain().focus().toggleSubscript().run()}
        >
          <SubscriptIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Superscript"
          active={editor?.isActive("superscript")}
          onClick={() => editor?.chain().focus().toggleSuperscript().run()}
        >
          <SuperscriptIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Inline code"
          active={editor?.isActive("code")}
          onClick={() => editor?.chain().focus().toggleCode().run()}
        >
          <Code className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>

        {/* Text Color */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              aria-label="Text color"
              title="Text color"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44 p-2">
            <p className="px-1.5 pb-1.5 text-[11px] font-medium text-muted-foreground">
              Text color
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {TEXT_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (!preset.color) {
                      editor?.chain().focus().unsetColor().run();
                    } else {
                      editor?.chain().focus().setColor(preset.color).run();
                    }
                  }}
                  title={preset.label}
                  aria-label={`Text color: ${preset.label}`}
                  className="flex h-8 items-center justify-center rounded-lg border border-border hover:border-brand transition-colors"
                >
                  <span
                    className="h-4 w-4 rounded-full border border-border"
                    style={{
                      backgroundColor: preset.color ?? "var(--foreground)",
                    }}
                  />
                </button>
              ))}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* 6 Highlight Presets + Remove Highlight */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              aria-label="Highlight color"
              title="Highlight color"
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                editor?.isActive("highlight")
                  ? "bg-brand-soft text-brand-text"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48 p-2">
            <p className="px-1.5 pb-1.5 text-[11px] font-medium text-muted-foreground">
              Highlight presets
            </p>
            <div className="grid grid-cols-6 gap-1.5 mb-2">
              {(Object.keys(HIGHLIGHT_PRESETS) as HighlightPresetId[]).map(
                (id) => {
                  const preset = HIGHLIGHT_PRESETS[id];
                  const active = editor?.isActive("highlight", {
                    color: preset.color,
                  });
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        editor
                          ?.chain()
                          .focus()
                          .toggleHighlight({ color: preset.color })
                          .run()
                      }
                      title={preset.label}
                      aria-label={`Highlight ${preset.label}`}
                      className={cn(
                        "h-6 w-6 rounded-full border transition-transform hover:scale-110",
                        preset.swatchClass,
                        active && "ring-2 ring-brand ring-offset-1"
                      )}
                    />
                  );
                }
              )}
            </div>
            <DropdownMenuItem
              onSelect={() => editor?.chain().focus().unsetHighlight().run()}
              className="text-xs"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Remove highlight
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

        {/* Alignment */}
        <ToolbarButton
          label="Align left"
          active={editor?.isActive({ textAlign: "left" })}
          onClick={() => editor?.chain().focus().setTextAlign("left").run()}
        >
          <AlignLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Align center"
          active={editor?.isActive({ textAlign: "center" })}
          onClick={() => editor?.chain().focus().setTextAlign("center").run()}
        >
          <AlignCenter className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Align right"
          active={editor?.isActive({ textAlign: "right" })}
          onClick={() => editor?.chain().focus().setTextAlign("right").run()}
        >
          <AlignRight className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

        {/* Lists & Indentation */}
        <ToolbarButton
          label="Bullet list"
          active={editor?.isActive("bulletList")}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          active={editor?.isActive("orderedList")}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Checklist"
          active={editor?.isActive("taskList")}
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
        >
          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Decrease indent (Ctrl+[)"
          onClick={() => editor?.chain().focus().outdent().run()}
        >
          <IndentDecrease className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Increase indent (Ctrl+])"
          onClick={() => editor?.chain().focus().indent().run()}
        >
          <IndentIncrease className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>

        {variant === "full" ? (
          <>
            <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

            {/* Blockquote, Callout, Divider */}
            <ToolbarButton
              label="Blockquote"
              active={editor?.isActive("blockquote")}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            >
              <Quote className="h-3.5 w-3.5" aria-hidden="true" />
            </ToolbarButton>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  aria-label="Callout block"
                  title="Callout block"
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                    editor?.isActive("callout")
                      ? "bg-brand-soft text-brand-text"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                {(Object.keys(CALLOUT_TONES) as CalloutTone[]).map((tone) => (
                  <DropdownMenuItem
                    key={tone}
                    onSelect={() => {
                      if (editor?.isActive("callout")) {
                        editor.chain().focus().setCalloutTone(tone).run();
                      } else {
                        editor?.chain().focus().toggleCallout({ tone }).run();
                      }
                    }}
                  >
                    <div>
                      <p className="text-xs font-medium">
                        {CALLOUT_TONES[tone].label} callout
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {CALLOUT_TONES[tone].description}
                      </p>
                    </div>
                  </DropdownMenuItem>
                ))}
                {editor?.isActive("callout") ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => editor?.chain().focus().toggleCallout().run()}
                    >
                      Remove callout wrapper
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>

            <ToolbarButton
              label="Horizontal divider"
              onClick={() => editor?.chain().focus().setHorizontalRule().run()}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </ToolbarButton>
          </>
        ) : null}

        {/* Table Menu */}
        {enableTables ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                aria-label="Table options"
                title="Table options"
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                  editor?.isActive("table")
                    ? "bg-brand-soft text-brand-text"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              <DropdownMenuItem
                onSelect={() =>
                  editor
                    ?.chain()
                    .focus()
                    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                    .run()
                }
              >
                Insert 3×3 table
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!editor?.isActive("table")}
                onSelect={() => editor?.chain().focus().addRowAfter().run()}
              >
                Add row below
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!editor?.isActive("table")}
                onSelect={() => editor?.chain().focus().addColumnAfter().run()}
              >
                Add column right
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!editor?.isActive("table")}
                onSelect={() => editor?.chain().focus().deleteRow().run()}
              >
                Delete row
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!editor?.isActive("table")}
                onSelect={() => editor?.chain().focus().deleteColumn().run()}
              >
                Delete column
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!editor?.isActive("table")}
                onSelect={() => editor?.chain().focus().deleteTable().run()}
                className="text-destructive-text"
              >
                Delete table
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        {/* Link */}
        <ToolbarButton
          label="Insert or edit hyperlink"
          active={editor?.isActive("link")}
          onClick={openLinkPrompt}
        >
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>

        {/* Image Upload / Library */}
        {enableImages ? (
          <ToolbarButton
            label={`Insert image (${currentImageCount}/${maxImages})`}
            disabled={currentImageCount >= maxImages || uploadingInline}
            onClick={() => setImagePickerOpen(true)}
            className="gap-1 px-2"
          >
            {uploadingInline ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-text" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="text-[11px] tabular-nums">
              {currentImageCount}/{maxImages}
            </span>
          </ToolbarButton>
        ) : null}

        {/* Cloze Deletion Action (when enabled) */}
        {enableCloze ? (
          <ToolbarButton
            label="Mark selected text as Cloze deletion (Ctrl+Shift+C)"
            active={editor?.isActive("cloze")}
            onClick={openClozePrompt}
            className="gap-1 px-2 bg-brand-soft/60 text-brand-text hover:bg-brand-soft"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cloze</span>
          </ToolbarButton>
        ) : null}

        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

        {/* Clear Formatting */}
        <ToolbarButton
          label="Clear formatting"
          onClick={() =>
            editor?.chain().focus().clearNodes().unsetAllMarks().run()
          }
        >
          <RemoveFormatting className="h-3.5 w-3.5" aria-hidden="true" />
        </ToolbarButton>

        {/* Find & Replace */}
        {enableFindReplace ? (
          <ToolbarButton
            label="Find and replace (Ctrl+F)"
            active={findOpen}
            onClick={() => setFindOpen((prev) => !prev)}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
        ) : null}
      </div>

      {/* Inline upload progress banner (clipboard paste / drag-drop) */}
      {uploadingInline ? (
        <div className="flex items-center gap-3 border-b border-border bg-brand-soft/40 px-3 py-1.5 text-xs text-brand-text">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>Optimizing & uploading image ({inlineProgress}%)...</span>
        </div>
      ) : null}

      {/* Inline Hyperlink Bar */}
      {linkBarOpen ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-subtle px-3 py-2">
          <Input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            className="h-8 max-w-xs text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") {
                setLinkBarOpen(false);
              }
            }}
            autoFocus
          />
          <Button type="button" size="sm" className="h-8 text-xs" onClick={applyLink}>
            Apply link
          </Button>
          {editor?.isActive("link") ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                setLinkBarOpen(false);
              }}
            >
              <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
              Remove
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 ml-auto"
            onClick={() => setLinkBarOpen(false)}
            aria-label="Close link bar"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {/* Inline Cloze Deletion Config Bar */}
      {clozeBarOpen && enableCloze ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-brand-soft/30 px-3 py-2">
          <span className="text-xs font-medium text-foreground">Group:</span>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setClozeGroup(g)}
                className={cn(
                  "h-7 rounded-lg px-2 text-xs font-semibold transition-colors",
                  clozeGroup === g
                    ? "bg-brand text-brand-foreground"
                    : "bg-card border border-border text-muted-foreground hover:text-foreground"
                )}
              >
                c{g}
              </button>
            ))}
          </div>
          <Input
            value={clozeHint}
            onChange={(e) => setClozeHint(e.target.value)}
            placeholder="Optional hint (e.g., organelle)"
            maxLength={120}
            className="h-8 max-w-[200px] text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyCloze();
              }
            }}
          />
          <Button type="button" size="sm" className="h-8 text-xs" onClick={applyCloze}>
            Hide selection
          </Button>
          {editor?.isActive("cloze") ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                editor.chain().focus().unsetCloze().run();
                setClozeBarOpen(false);
              }}
            >
              Unhide
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 ml-auto"
            onClick={() => setClozeBarOpen(false)}
            aria-label="Close cloze toolbar"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {/* Inline Find & Replace Bar */}
      {findOpen && enableFindReplace ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-subtle px-3 py-2">
          <Input
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              editor?.commands.setSearchTerm(e.target.value);
            }}
            placeholder="Find in notes..."
            className="h-8 w-40 sm:w-48 text-xs"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (e.shiftKey) editor?.commands.prevSearchMatch();
                else editor?.commands.nextSearchMatch();
              } else if (e.key === "Escape") {
                setFindOpen(false);
                setSearchTerm("");
                editor?.commands.clearSearch();
              }
            }}
          />
          <span className="text-[11px] tabular-nums text-muted-foreground min-w-[44px] text-center">
            {findStorage && findStorage.results.length > 0
              ? `${findStorage.currentIndex + 1}/${findStorage.results.length}`
              : "0/0"}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => editor?.commands.prevSearchMatch()}
            aria-label="Previous match"
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => editor?.commands.nextSearchMatch()}
            aria-label="Next match"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant={caseSensitive ? "secondary" : "outline"}
            size="sm"
            className="h-8 px-2 text-xs font-mono"
            onClick={() => {
              const next = !caseSensitive;
              setCaseSensitive(next);
              editor?.commands.setSearchCaseSensitive(next);
            }}
            aria-pressed={caseSensitive}
            title="Match case"
          >
            Aa
          </Button>

          <Input
            value={replaceTerm}
            onChange={(e) => {
              setReplaceTerm(e.target.value);
              editor?.commands.setReplaceTerm(e.target.value);
            }}
            placeholder="Replace with..."
            className="h-8 w-36 sm:w-44 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={!findStorage || findStorage.results.length === 0}
            onClick={() => editor?.commands.replaceCurrentMatch()}
          >
            Replace
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={!findStorage || findStorage.results.length === 0}
            onClick={() => editor?.commands.replaceAllMatches()}
          >
            All
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 ml-auto"
            onClick={() => {
              setFindOpen(false);
              setSearchTerm("");
              setReplaceTerm("");
              editor?.commands.clearSearch();
            }}
            aria-label="Close find and replace"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {/* Accessible Floating Selection Toolbar */}
      {floatingPos && editor ? (
        <div
          role="toolbar"
          aria-label="Text selection formatting"
          style={{
            top: floatingPos.top,
            left: floatingPos.left,
            transform: "translateX(-50%)",
          }}
          className="folio-popover absolute z-20 flex items-center gap-0.5 rounded-full border border-border-strong bg-popover px-2 py-1 shadow-md"
        >
          <ToolbarButton
            label="Bold"
            active={editor.isActive("bold")}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Italic"
            active={editor.isActive("italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Underline"
            active={editor.isActive("underline")}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <UnderlineIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Strikethrough"
            active={editor.isActive("strike")}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>

          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          {(Object.keys(HIGHLIGHT_PRESETS) as HighlightPresetId[]).map((id) => {
            const preset = HIGHLIGHT_PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  editor.chain().focus().toggleHighlight({ color: preset.color }).run()
                }
                aria-label={`Highlight ${preset.label}`}
                title={`Highlight ${preset.label}`}
                className={cn(
                  "h-4 w-4 rounded-full border mx-0.5 transition-transform hover:scale-110",
                  preset.swatchClass
                )}
              />
            );
          })}

          {editor.isActive("highlight") ? (
            <ToolbarButton
              label="Remove highlight"
              onClick={() => editor.chain().focus().unsetHighlight().run()}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            </ToolbarButton>
          ) : null}

          <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />

          <ToolbarButton
            label="Add link"
            active={editor.isActive("link")}
            onClick={openLinkPrompt}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>

          {enableCloze ? (
            <ToolbarButton
              label="Hide as Cloze"
              active={editor.isActive("cloze")}
              onClick={openClozePrompt}
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            </ToolbarButton>
          ) : null}
        </div>
      ) : null}

      {/* Editable Content Surface */}
      <EditorContent editor={editor} />

      {/* Image Picker / Upload Modal */}
      {enableImages ? (
        <ImagePickerDialog
          open={imagePickerOpen}
          onOpenChange={setImagePickerOpen}
          userId={userId}
          onSelectImage={(sel) => {
            editor
              ?.chain()
              .focus()
              .insertStudyImage({
                imageId: sel.imageId,
                widthPercent: 100,
                align: "center",
                caption: "",
                alt: sel.alt ?? "",
              })
              .run();
          }}
        />
      ) : null}
    </div>
  );
}
