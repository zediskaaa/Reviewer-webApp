"use client";

import * as React from "react";
import {
  EditorContent,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
} from "@tiptap/react";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Unlink,
  X,
} from "lucide-react";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { useOptionalActiveEditor } from "@/components/editor/active-editor-context";
import { DesktopInlineToolbar } from "@/components/editor/adaptive-editor-toolbar";
import { FloatingSelectionToolbar } from "@/components/editor/floating-selection-toolbar";
import { StudyImageNodeView } from "@/components/editor/study-image-node-view";
import { ImagePickerDialog } from "@/components/editor/image-picker-dialog";
import { useMobileViewport } from "@/hooks/use-mobile-viewport";
import {
  useAnimatedPresence,
  useFloatingDismiss,
} from "@/hooks/use-floating-dismiss";
import { MOTION_DURATIONS } from "@/lib/ui/motion";
import {
  createFolioExtensions,
  type FindReplaceStorage,
} from "@/lib/editor/extensions";
import {
  computeNextClozeGroup,
  inspectClozeSelection,
} from "@/lib/editor/contextual-selection";
import {
  EMPTY_RICH_TEXT_DOC,
  HIGHLIGHT_PRESETS,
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { RichTextDoc } from "@/types/database";

export interface RichTextEditorProps {
  value: RichTextDoc | null;
  onChange: (doc: RichTextDoc) => void;
  context?: ImageContextKind;
  variant?: "full" | "compact";
  /** Human-readable name displayed in the shared mobile toolbar (e.g. "Front", "Back") */
  editorLabel?: string;
  /** Desktop toolbar visibility: "contextual" reveals on focus; "always" keeps the compact bar visible */
  toolbarMode?: "contextual" | "always";
  placeholder?: string;
  enableCloze?: boolean;
  enableTables?: boolean;
  enableImages?: boolean;
  enableFindReplace?: boolean;
  minHeightClassName?: string;
  /** When true (compact adaptive writing mode), fills available flex space with controlled internal scrolling */
  fillHeight?: boolean;
  /** Subtle status caption anchored inside the bottom of the editor surface while actively editing */
  activeStatusLabel?: string;
  /** Optional callback fired when this editor receives focus (used to snapshot nested field sessions) */
  onFocusEditor?: () => void;
  /** Optional contextual Memorize callback fired from the floating selection toolbar */
  onMemorizeSelection?: (selectedText: string) => void;
  /**
   * When true (mobile/tablet full-screen field editor), prevents accidental blur from
   * silently closing the nested editor so explicit Done / Back / Cancel controls govern exit.
   */
  stayActiveOnBlur?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function RichTextEditor({
  value,
  onChange,
  context = "reviewer",
  variant = "full",
  editorLabel = "Notes",
  toolbarMode = variant === "full" ? "always" : "contextual",
  placeholder = "Start writing...",
  enableCloze = false,
  enableTables = variant === "full",
  enableImages = true,
  enableFindReplace = variant === "full",
  minHeightClassName = variant === "full" ? "min-h-[260px]" : "min-h-[112px]",
  fillHeight = false,
  activeStatusLabel,
  onFocusEditor,
  onMemorizeSelection,
  stayActiveOnBlur = false,
  ariaLabel = "Rich text editor",
  className,
}: RichTextEditorProps) {
  const { userId } = useWorkspaceAuth();
  const activeCtx = useOptionalActiveEditor();
  const { isCompactViewport } = useMobileViewport();
  const editorId = React.useId();
  const maxImages = IMAGE_CONTEXT_LIMITS[context];

  // Referentially stable callbacks extracted from ActiveEditorContext
  const activateEditor = activeCtx?.activateEditor;
  const syncEditorRegistration = activeCtx?.syncEditorRegistration;
  const unregisterEditor = activeCtx?.unregisterEditor;
  const deactivateEditor = activeCtx?.deactivateEditor;
  const isChromeInteracting = activeCtx?.isChromeInteracting;
  const markChromeInteraction = activeCtx?.markChromeInteraction;
  const setChromeModalOpen = activeCtx?.setChromeModalOpen;
  const setLastHighlightColor = activeCtx?.setLastHighlightColor;
  const setLastTextColor = activeCtx?.setLastTextColor;
  const activeEditorId = activeCtx?.activeEditorId ?? null;

  const [localFocused, setLocalFocused] = React.useState(false);
  const [localHighlightColor, setLocalHighlightColor] = React.useState<string>(
    HIGHLIGHT_PRESETS.yellow.color
  );
  const [imagePickerOpen, setImagePickerOpen] = React.useState(false);
  const [linkBarOpen, setLinkBarOpen] = React.useState(false);
  const [linkUrl, setLinkUrl] = React.useState("");
  const [clozeBarOpen, setClozeBarOpen] = React.useState(false);
  const [clozeGroup, setClozeGroup] = React.useState(1);
  const [clozeHint, setClozeHint] = React.useState("");
  const [findOpen, setFindOpen] = React.useState(false);
  const [desktopPopoverOpen, setDesktopPopoverOpen] = React.useState(false);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [replaceTerm, setReplaceTerm] = React.useState("");
  const [caseSensitive, setCaseSensitive] = React.useState(false);
  const [uploadingInline, setUploadingInline] = React.useState(false);
  const [inlineProgress, setInlineProgress] = React.useState(0);

  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const linkBarRef = React.useRef<HTMLDivElement | null>(null);
  const clozeBarRef = React.useRef<HTMLDivElement | null>(null);
  const editorRef = React.useRef<Editor | null>(null);
  const cursorScrollRafRef = React.useRef<number | null>(null);
  const focusTimerRef = React.useRef<number | null>(null);
  const blurTimerRef = React.useRef<number | null>(null);
  const pickerFocusTimerRef = React.useRef<number | null>(null);
  const lastEmittedJsonRef = React.useRef<string>("");
  const onChangeRef = React.useRef(onChange);
  const onFocusEditorRef = React.useRef(onFocusEditor);
  const stayActiveOnBlurRef = React.useRef(stayActiveOnBlur);

  const ensureCursorVisible = React.useCallback((force = false) => {
    if (typeof window === "undefined") return;
    if (cursorScrollRafRef.current !== null) {
      window.cancelAnimationFrame(cursorScrollRafRef.current);
    }
    cursorScrollRafRef.current = window.requestAnimationFrame(() => {
      cursorScrollRafRef.current = null;
      const ed = editorRef.current;
      const container = scrollContainerRef.current;
      if (!ed || ed.isDestroyed || !container) return;
      if (container.scrollHeight <= container.clientHeight + 2 && !force) return;

      try {
        const { head } = ed.state.selection;
        const clampedPos = Math.max(
          0,
          Math.min(head, ed.state.doc.content.size)
        );
        const caretCoords = ed.view.coordsAtPos(clampedPos);
        const containerRect = container.getBoundingClientRect();
        if (containerRect.height <= 0) return;

        const topComfort = 24;
        const bottomComfort = 36;
        const relativeTop = caretCoords.top - containerRect.top;
        const relativeBottom = caretCoords.bottom - containerRect.top;

        if (relativeBottom > containerRect.height - bottomComfort) {
          container.scrollTop +=
            relativeBottom - (containerRect.height - bottomComfort);
        } else if (relativeTop < topComfort) {
          container.scrollTop = Math.max(
            0,
            container.scrollTop - (topComfort - relativeTop)
          );
        }
      } catch {
        // Ignore transient coordsAtPos measurement errors during mount/reconcile
      }
    });
  }, []);

  React.useEffect(() => {
    return () => {
      if (cursorScrollRafRef.current !== null) {
        window.cancelAnimationFrame(cursorScrollRafRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  React.useEffect(() => {
    onFocusEditorRef.current = onFocusEditor;
    stayActiveOnBlurRef.current = stayActiveOnBlur;
  }, [onFocusEditor, stayActiveOnBlur]);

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
        hideStudyMeta: context === "reviewer",
        imageNodeView,
      }),
    [
      placeholder,
      enableCloze,
      enableTables,
      enableImages,
      context,
      imageNodeView,
    ]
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

  const openImagePicker = React.useCallback(() => {
    setChromeModalOpen?.(true);
    setImagePickerOpen(true);
  }, [setChromeModalOpen]);

  const openLinkPrompt = React.useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    markChromeInteraction?.(500);
    setClozeBarOpen(false);
    const prev = String(ed.getAttributes("link").href ?? "");
    setLinkUrl(prev);
    setLinkBarOpen(true);
  }, [markChromeInteraction]);

  const openClozePrompt = React.useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    markChromeInteraction?.(500);
    setLinkBarOpen(false);
    const { from, to } = ed.state.selection;
    const inspected = inspectClozeSelection(ed.state.doc, from, to);
    const current = ed.getAttributes("cloze");
    if (inspected.primaryGroup) {
      setClozeGroup(inspected.primaryGroup);
      setClozeHint(inspected.primaryHint ?? "");
    } else if (current?.group) {
      setClozeGroup(Number(current.group));
      setClozeHint(String(current.hint ?? ""));
    } else {
      const nextGroup = computeNextClozeGroup(sanitizeRichTextDoc(ed.getJSON()));
      setClozeGroup(nextGroup);
      setClozeHint("");
    }
    setClozeBarOpen(true);
  }, [markChromeInteraction]);

  const toggleFindBar = React.useCallback(() => {
    markChromeInteraction?.(500);
    setFindOpen((prev) => !prev);
  }, [markChromeInteraction]);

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
          "reviewer-prose min-w-0 break-words px-3.5 py-3 text-sm sm:text-[15px] focus:outline-none",
          minHeightClassName
        ),
      },
      handlePaste: (_view, event) => {
        if (!enableImages) return false;
        const items = Array.from(event.clipboardData?.items ?? []);
        const imageFiles = items
          .filter(
            (item) => item.kind === "file" && item.type.startsWith("image/")
          )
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
      const sanitized =
        sanitizeRichTextDoc(ed.getJSON()) ?? EMPTY_RICH_TEXT_DOC;
      const serialized = JSON.stringify(sanitized);
      lastEmittedJsonRef.current = serialized;
      onChangeRef.current(sanitized);
    },
  });

  React.useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const currentImageCount = editor
    ? countImagesInDoc(sanitizeRichTextDoc(editor.getJSON()))
    : countImagesInDoc(value);

  const buildRegistration = React.useCallback(
    (ed: Editor) => ({
      id: editorId,
      label: editorLabel,
      editor: ed,
      context,
      maxImages,
      imageCount: countImagesInDoc(sanitizeRichTextDoc(ed.getJSON())),
      enableCloze,
      enableTables,
      enableImages,
      enableFindReplace,
      uploadingInline,
      openImagePicker,
      openLinkBar: openLinkPrompt,
      openClozeBar: openClozePrompt,
      toggleFindBar,
      ensureCursorVisible,
    }),
    [
      editorId,
      editorLabel,
      context,
      maxImages,
      enableCloze,
      enableTables,
      enableImages,
      enableFindReplace,
      uploadingInline,
      openImagePicker,
      openLinkPrompt,
      openClozePrompt,
      toggleFindBar,
      ensureCursorVisible,
    ]
  );

  const buildRegistrationRef = React.useRef(buildRegistration);
  React.useEffect(() => {
    buildRegistrationRef.current = buildRegistration;
  }, [buildRegistration]);

  // Register focus/blur with ActiveEditorContext so ONE editor is active at a time
  const activeBarOpenRef = React.useRef(false);
  React.useEffect(() => {
    activeBarOpenRef.current =
      imagePickerOpen ||
      linkBarOpen ||
      clozeBarOpen ||
      findOpen ||
      desktopPopoverOpen;
  }, [imagePickerOpen, linkBarOpen, clozeBarOpen, findOpen, desktopPopoverOpen]);

  React.useEffect(() => {
    if (!editor) return;

    const handleFocus = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      setLocalFocused(true);
      onFocusEditorRef.current?.();
      activateEditor?.(buildRegistrationRef.current(editor));

      if (isCompactViewport) {
        // Keep the active line and cursor in view after the dialog resizes for the soft keyboard
        ensureCursorVisible(true);
        if (focusTimerRef.current !== null) {
          window.clearTimeout(focusTimerRef.current);
        }
        focusTimerRef.current = window.setTimeout(() => {
          focusTimerRef.current = null;
          ensureCursorVisible(true);
        }, 160);
      }
    };

    const handleCursorFollow = () => {
      if (!isCompactViewport) return;
      ensureCursorVisible(false);
    };

    const handleBlur = ({ event }: { event: FocusEvent }) => {
      const related = event.relatedTarget as HTMLElement | null;
      const insideEditorChrome = Boolean(
        related?.closest("[data-editor-chrome='true']") ||
          (related && wrapperRef.current?.contains(related))
      );

      if (
        stayActiveOnBlurRef.current ||
        insideEditorChrome ||
        activeBarOpenRef.current ||
        isChromeInteracting?.()
      ) {
        return;
      }

      setLocalFocused(false);
      // Small grace window lets a tap on another editor or toolbar register first without flicker
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        if (
          !editor.isDestroyed &&
          !editor.isFocused &&
          !stayActiveOnBlurRef.current &&
          !activeBarOpenRef.current &&
          !isChromeInteracting?.()
        ) {
          deactivateEditor?.(editorId);
        }
      }, 150);
    };

    editor.on("focus", handleFocus);
    editor.on("blur", handleBlur);
    editor.on("selectionUpdate", handleCursorFollow);
    editor.on("update", handleCursorFollow);
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      editor.off("focus", handleFocus);
      editor.off("blur", handleBlur);
      editor.off("selectionUpdate", handleCursorFollow);
      editor.off("update", handleCursorFollow);
    };
  }, [
    editor,
    activateEditor,
    deactivateEditor,
    isChromeInteracting,
    editorId,
    isCompactViewport,
    ensureCursorVisible,
  ]);

  // Observe internal scroll viewport resizes (virtual keyboard, More Formatting panel,
  // orientation changes, inline bars) so the active cursor never slips beneath the fold.
  React.useEffect(() => {
    if (!isCompactViewport || !fillHeight) return;
    const container = scrollContainerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      ensureCursorVisible(true);
    });
    observer.observe(container);
    ensureCursorVisible(true);

    return () => {
      observer.disconnect();
    };
  }, [isCompactViewport, fillHeight, ensureCursorVisible]);

  // Keep active registration metadata (image count, uploading state, callbacks) synced
  React.useEffect(() => {
    if (!editor || !syncEditorRegistration || activeEditorId !== editorId) return;
    syncEditorRegistration(buildRegistration(editor));
  }, [
    editor,
    syncEditorRegistration,
    activeEditorId,
    editorId,
    buildRegistration,
    currentImageCount,
  ]);

  // Unregister cleanly ONLY on actual unmount (uses stable unregisterEditor callback)
  React.useEffect(() => {
    return () => {
      if (pickerFocusTimerRef.current !== null) {
        window.clearTimeout(pickerFocusTimerRef.current);
        pickerFocusTimerRef.current = null;
      }
      unregisterEditor?.(editorId);
    };
  }, [unregisterEditor, editorId]);

  // Sync external value updates (e.g. draft restore, nested cancel snapshot restore, or opening another item)
  React.useEffect(() => {
    if (!editor || !value) return;
    const incoming = JSON.stringify(
      sanitizeRichTextDoc(value) ?? EMPTY_RICH_TEXT_DOC
    );
    const current = JSON.stringify(
      sanitizeRichTextDoc(editor.getJSON()) ?? EMPTY_RICH_TEXT_DOC
    );
    if (incoming === current) {
      lastEmittedJsonRef.current = incoming;
      return;
    }
    lastEmittedJsonRef.current = incoming;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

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

  const isActive = activeCtx ? activeEditorId === editorId : localFocused;

  const lastHighlightColor =
    activeCtx?.lastHighlightColor ?? localHighlightColor;

  const handleHighlightColorUsed = React.useCallback(
    (color: string) => {
      if (setLastHighlightColor) setLastHighlightColor(color);
      else setLocalHighlightColor(color);
    },
    [setLastHighlightColor]
  );

  const handleBeforeChromeInteract = React.useCallback(() => {
    markChromeInteraction?.(450);
  }, [markChromeInteraction]);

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
      notifyError(
        "Invalid link",
        "Enter a valid https://, http://, or mailto: link."
      );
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

  const applyCloze = () => {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    if (empty && !editor.isActive("cloze")) {
      notifyInfo("Select the text you want to hide as a cloze deletion first.");
      return;
    }
    const inspected = inspectClozeSelection(editor.state.doc, from, to);
    const targetRange = inspected.expandedClozeRange ?? inspected.trimmedRange;
    const chain = editor.chain().focus();
    if (targetRange) {
      chain.setTextSelection(targetRange);
    }
    chain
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

  // Centralized dismissal for inline Link and Cloze contextual bars
  useFloatingDismiss({
    open: linkBarOpen,
    refs: [linkBarRef],
    onDismiss: (reason) => {
      setLinkBarOpen(false);
      if (reason === "escape") {
        editor?.commands.focus();
      }
    },
  });

  useFloatingDismiss({
    open: clozeBarOpen && enableCloze,
    refs: [clozeBarRef],
    onDismiss: (reason) => {
      setClozeBarOpen(false);
      if (reason === "escape") {
        editor?.commands.focus();
      }
    },
  });

  const linkBarPresence = useAnimatedPresence(
    linkBarOpen,
    MOTION_DURATIONS.dismissMs
  );
  const clozeBarPresence = useAnimatedPresence(
    clozeBarOpen && enableCloze,
    MOTION_DURATIONS.dismissMs
  );

  // On mobile, tablets, and iPads (when inside ActiveEditorProvider), hide per-editor toolbars
  // and delegate to the single shared docked AdaptiveEditorToolbar.
  const useSharedMobileBar = Boolean(isCompactViewport && activeCtx);
  const showDesktopToolbar =
    !useSharedMobileBar &&
    Boolean(editor) &&
    (toolbarMode === "always" || isActive);

  return (
    <div
      ref={wrapperRef}
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest("[data-editor-chrome='true']")) {
          return;
        }
        if (
          editor &&
          !activeBarOpenRef.current &&
          (!target ||
            target === wrapperRef.current ||
            Boolean(scrollContainerRef.current?.contains(target)))
        ) {
          if (!editor.isFocused) {
            editor.commands.focus();
          }
          if (!isActive) {
            setLocalFocused(true);
            onFocusEditorRef.current?.();
            activateEditor?.(buildRegistrationRef.current(editor));
          }
        }
      }}
      className={cn(
        "folio-tiptap-surface relative rounded-[12px] border bg-card transition-[border-color,box-shadow] duration-150",
        fillHeight && "flex min-h-0 flex-1 flex-col overflow-hidden",
        isActive
          ? "border-brand ring-2 ring-brand/15"
          : "border-border hover:border-border-strong",
        className
      )}
    >
      {/* Desktop Compact Inline / Contextual Toolbar (Hidden on mobile when shared adaptive bar is active) */}
      {!useSharedMobileBar && editor ? (
        <DesktopInlineToolbar
          editor={editor}
          visible={showDesktopToolbar}
          lastHighlightColor={lastHighlightColor}
          onHighlightColorPicked={handleHighlightColorUsed}
          onTextColorPicked={(color) => setLastTextColor?.(color)}
          enableCloze={enableCloze}
          enableTables={enableTables}
          enableImages={enableImages}
          enableFindReplace={enableFindReplace}
          imageCount={currentImageCount}
          maxImages={maxImages}
          uploadingInline={uploadingInline}
          onOpenImagePicker={openImagePicker}
          onOpenLinkBar={openLinkPrompt}
          onOpenClozeBar={openClozePrompt}
          onToggleFindBar={toggleFindBar}
          onBeforeInteract={handleBeforeChromeInteract}
          onPopoverOpenChange={setDesktopPopoverOpen}
        />
      ) : null}

      {/* Inline Upload Progress Banner (clipboard paste / drag-drop) */}
      {uploadingInline ? (
        <div
          data-editor-chrome="true"
          className="flex items-center gap-2.5 border-b border-border px-3 py-1.5 text-xs text-brand-text"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>Optimizing &amp; uploading image ({inlineProgress}%)...</span>
        </div>
      ) : null}

      {/* Inline Hyperlink Bar */}
      {linkBarPresence.mounted ? (
        <div
          ref={linkBarRef}
          data-editor-chrome="true"
          data-state={linkBarPresence.state}
          onClick={(e) => e.stopPropagation()}
          className="folio-popover flex flex-wrap items-center gap-2 border-b border-border bg-surface-subtle px-3 py-2"
        >
          <Input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            className="h-9 max-w-xs flex-1 text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") {
                setLinkBarOpen(false);
                editor?.commands.focus();
              }
            }}
            autoFocus
          />
          <Button
            type="button"
            size="sm"
            className="h-9 text-xs"
            onClick={applyLink}
          >
            Apply link
          </Button>
          {editor?.isActive("link") ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => {
                editor
                  .chain()
                  .focus()
                  .extendMarkRange("link")
                  .unsetLink()
                  .run();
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
            className="h-9 w-9 ml-auto"
            onClick={() => {
              setLinkBarOpen(false);
              editor?.commands.focus();
            }}
            aria-label="Close link bar"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {/* Inline Cloze Deletion Config Bar */}
      {clozeBarPresence.mounted && enableCloze ? (
        <div
          ref={clozeBarRef}
          data-editor-chrome="true"
          data-state={clozeBarPresence.state}
          onClick={(e) => e.stopPropagation()}
          className="folio-popover flex flex-wrap items-center gap-2 border-b border-border px-3 py-2"
        >
          <span className="text-xs font-medium text-foreground">Group:</span>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setClozeGroup(g)}
                className={cn(
                  "h-8 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer",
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
            placeholder="Optional hint"
            maxLength={120}
            className="h-8 max-w-[180px] text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyCloze();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setClozeBarOpen(false);
                editor?.commands.focus();
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs"
            onClick={applyCloze}
          >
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
            onClick={() => {
              setClozeBarOpen(false);
              editor?.commands.focus();
            }}
            aria-label="Close cloze toolbar"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {/* Inline Find & Replace Bar */}
      {findOpen && enableFindReplace ? (
        <div
          data-editor-chrome="true"
          onClick={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-subtle px-3 py-2"
        >
          <Input
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              editor?.commands.setSearchTerm(e.target.value);
            }}
            placeholder="Find in notes..."
            className="h-8 w-36 sm:w-44 text-xs"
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
                editor?.commands.focus();
              }
            }}
          />
          <span className="text-xs tabular-nums text-muted-foreground min-w-[40px] text-center">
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
            className="h-8 w-32 sm:w-40 text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                editor?.commands.replaceCurrentMatch();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setFindOpen(false);
                setSearchTerm("");
                setReplaceTerm("");
                editor?.commands.clearSearch();
                editor?.commands.focus();
              }
            }}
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
              editor?.commands.focus();
            }}
            aria-label="Close find and replace"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {/* Selection-Aware Contextual Floating Toolbar (Desktop, Mobile, Tablet & iPad) */}
      {editor ? (
        <FloatingSelectionToolbar
          editor={editor}
          context={context}
          containerRef={wrapperRef}
          scrollContainerRef={scrollContainerRef}
          disabled={Boolean(
            activeCtx?.overflowSheetOpen ||
              desktopPopoverOpen ||
              imagePickerOpen ||
              linkBarOpen ||
              clozeBarOpen ||
              findOpen
          )}
          lastHighlightColor={lastHighlightColor}
          onHighlightColorUsed={handleHighlightColorUsed}
          onTextColorUsed={(color) => setLastTextColor?.(color)}
          enableCloze={enableCloze}
          onOpenLinkBar={openLinkPrompt}
          onOpenClozeBar={openClozePrompt}
          onMemorizeSelection={onMemorizeSelection}
          onBeforeInteract={handleBeforeChromeInteract}
          onEnsureCursorVisible={() => ensureCursorVisible(false)}
        />
      ) : null}

      {/* Editable Content Surface (controlled internal scroll when fillHeight is active) */}
      <div
        ref={scrollContainerRef}
        className={cn(
          "min-w-0 overflow-x-hidden",
          fillHeight
            ? "min-h-0 flex-1 overflow-y-auto overscroll-contain [&>div]:min-h-full [&_.ProseMirror]:min-h-full"
            : cn("rounded-b-[12px]", minHeightClassName)
        )}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Subtle Bottom Status Caption (shown inside the writing surface during compact active writing) */}
      {activeStatusLabel ? (
        <div
          aria-live="polite"
          className="shrink-0 select-none border-t border-border/40 bg-card px-3.5 py-2 text-xs text-muted-foreground/85"
        >
          {activeStatusLabel}
        </div>
      ) : null}

      {/* Compact Image Upload / Library Modal */}
      {enableImages ? (
        <ImagePickerDialog
          open={imagePickerOpen}
          onOpenChange={(next) => {
            setImagePickerOpen(next);
            setChromeModalOpen?.(next);
            if (!next) {
              if (pickerFocusTimerRef.current !== null) {
                window.clearTimeout(pickerFocusTimerRef.current);
              }
              pickerFocusTimerRef.current = window.setTimeout(() => {
                pickerFocusTimerRef.current = null;
                if (!editor?.isDestroyed) {
                  editor?.commands.focus();
                }
              }, 60);
            }
          }}
          userId={userId}
          maxSelectable={Math.max(1, maxImages - currentImageCount)}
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
          onSelectImages={(selections) => {
            if (!editor || selections.length === 0) return;
            const allowed = selections.slice(
              0,
              Math.max(1, maxImages - currentImageCount)
            );
            const chain = editor.chain().focus();
            for (const sel of allowed) {
              chain.insertStudyImage({
                imageId: sel.imageId,
                widthPercent: 100,
                align: "center",
                caption: "",
                alt: sel.alt ?? "",
              });
            }
            chain.run();
          }}
        />
      ) : null}
    </div>
  );
}
