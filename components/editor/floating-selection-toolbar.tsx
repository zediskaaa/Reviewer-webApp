"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import {
  ClipboardCopyIcon,
  ClipboardCutIcon,
  ClipboardPasteIcon,
  ClozeEyeOffIcon,
  FormatBoldIcon,
  FormatClearIcon,
  FormatCodeIcon,
  FormatHighlightIcon,
  FormatItalicIcon,
  FormatLinkIcon,
  FormatStrikeIcon,
  FormatSubscriptIcon,
  FormatSuperscriptIcon,
  FormatTextColorIcon,
  FormatUnderlineIcon,
  MoreIcon,
} from "@/components/icons/folion-icons";
import { EditorColorPicker } from "@/components/editor/editor-color-picker";
import {
  MAX_CLOZE_GROUP,
  applyInstantCloze,
  computeFloatingToolbarPosition,
  computeNextClozeGroup,
  inspectClozeSelection,
  removeClozeFromSelection,
  resolveContextualToolbarConfig,
  updateClozeSelectionGroup,
  type ContextualFormatActionId,
  type FloatingToolbarPositionResult,
  type RectLike,
} from "@/lib/editor/contextual-selection";
import type { ImageContextKind } from "@/lib/images/config";
import { sanitizeRichTextDoc } from "@/lib/rich-text/schema";
import { notifyInfo } from "@/lib/ui/toast";
import { cn } from "@/lib/utils";

export interface FloatingSelectionToolbarProps {
  editor: Editor;
  context?: ImageContextKind;
  containerRef: React.RefObject<HTMLDivElement | null>;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  disabled?: boolean;
  lastHighlightColor: string;
  onHighlightColorUsed: (color: string) => void;
  onTextColorUsed?: (color: string | null) => void;
  enableCloze?: boolean;
  onOpenLinkBar: () => void;
  onOpenClozeBar: () => void;
  onBeforeInteract?: () => void;
  onEnsureCursorVisible?: () => void;
}

type ExpandedPanel = null | "more" | "clozeGroup";
type MoreColorSubPanel = null | "highlight" | "text";

interface FloatingToolbarSnapshot extends FloatingToolbarPositionResult {
  toolbarWidth: number;
  viewportWidth: number;
  selectionRange: { from: number; to: number };
}

function measureSelectionRect(editor: Editor): RectLike | null {
  if (editor.isDestroyed) return null;
  const { from, to } = editor.state.selection;
  if (from === to) return null;

  // Prefer native DOM Range union bounding rect for accurate multi-line / multi-paragraph boxes
  if (typeof window !== "undefined") {
    try {
      const domSel = window.getSelection();
      if (domSel && domSel.rangeCount > 0 && !domSel.isCollapsed) {
        const range = domSel.getRangeAt(0);
        if (editor.view.dom.contains(range.commonAncestorContainer)) {
          const clientRects = Array.from(range.getClientRects()).filter(
            (r) => r.width > 0 && r.height > 0
          );
          if (clientRects.length > 0) {
            let top = Infinity;
            let bottom = -Infinity;
            let left = Infinity;
            let right = -Infinity;
            for (const r of clientRects) {
              if (r.top < top) top = r.top;
              if (r.bottom > bottom) bottom = r.bottom;
              if (r.left < left) left = r.left;
              if (r.right > right) right = r.right;
            }
            if (bottom > top && Number.isFinite(top)) {
              return { top, bottom, left, right };
            }
          }
          const bounding = range.getBoundingClientRect();
          if (bounding.height > 0 && bounding.width > 0) {
            return {
              top: bounding.top,
              bottom: bounding.bottom,
              left: bounding.left,
              right: bounding.right,
            };
          }
        }
      }
    } catch {
      // Fall back to ProseMirror coordsAtPos below
    }
  }

  try {
    const maxPos = editor.state.doc.content.size;
    const start = editor.view.coordsAtPos(Math.max(0, Math.min(from, maxPos)));
    const end = editor.view.coordsAtPos(Math.max(0, Math.min(to, maxPos)));
    const top = Math.min(start.top, end.top);
    const bottom = Math.max(start.bottom, end.bottom);
    const left = Math.min(start.left, end.left);
    const right = Math.max(start.right, end.right);
    if (bottom > top) {
      return { top, bottom, left, right };
    }
  } catch {
    return null;
  }
  return null;
}

function detectTouchPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

/**
 * Collects every scrollable ancestor container (including Radix DialogContent in desktop
 * and Focus mode modals) so the floating toolbar repositions smoothly on ANY scroll
 * and clips accurately to the true visible scroll viewport.
 */
function getScrollableAncestors(start: HTMLElement | null): HTMLElement[] {
  if (!start || typeof window === "undefined") return [];
  const results: HTMLElement[] = [];
  let node: HTMLElement | null = start;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    const isScrollable =
      overflowY === "auto" ||
      overflowY === "scroll" ||
      overflowY === "overlay" ||
      node.getAttribute("role") === "dialog";
    if (isScrollable) {
      results.push(node);
    }
    node = node.parentElement;
  }
  return results;
}

function computeVisibleClipRect(
  anchorEl: HTMLElement,
  ancestors: HTMLElement[],
  viewportWidth: number,
  viewportHeight: number,
  viewportOffsetTop: number
): RectLike {
  let top = viewportOffsetTop;
  let bottom = viewportOffsetTop + viewportHeight;
  let left = 0;
  let right = viewportWidth;

  const elements = [anchorEl, ...ancestors];
  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) continue;
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
    left = Math.max(left, rect.left);
    right = Math.min(right, rect.right);
  }

  return { top, bottom, left, right };
}

export function FloatingSelectionToolbar({
  editor,
  context = "reviewer",
  containerRef,
  scrollContainerRef,
  disabled = false,
  lastHighlightColor,
  onHighlightColorUsed,
  onTextColorUsed,
  enableCloze = false,
  onOpenLinkBar,
  onOpenClozeBar,
  onBeforeInteract,
  onEnsureCursorVisible,
}: FloatingSelectionToolbarProps) {
  const [layout, setLayout] = React.useState<FloatingToolbarSnapshot | null>(
    null
  );
  const [expandedPanel, setExpandedPanel] =
    React.useState<ExpandedPanel>(null);
  const [moreColorSub, setMoreColorSub] =
    React.useState<MoreColorSubPanel>(null);
  const [copiedFeedback, setCopiedFeedback] = React.useState(false);
  const [isTouchMode, setIsTouchMode] = React.useState<boolean>(
    detectTouchPreference
  );

  const pillRef = React.useRef<HTMLDivElement | null>(null);
  const savedRangeRef = React.useRef<{ from: number; to: number } | null>(null);
  const isMouseDraggingRef = React.useRef(false);
  const interactingUntilRef = React.useRef(0);
  const isTouchInteractionRef = React.useRef(isTouchMode);
  const expandedPanelRef = React.useRef<ExpandedPanel>(null);
  const moreColorSubRef = React.useRef<MoreColorSubPanel>(null);
  const rafRef = React.useRef<number | null>(null);
  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    expandedPanelRef.current = expandedPanel;
    moreColorSubRef.current = moreColorSub;
  }, [expandedPanel, moreColorSub]);

  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const markToolbarInteraction = React.useCallback(
    (durationMs = 450) => {
      interactingUntilRef.current = Date.now() + durationMs;
      onBeforeInteract?.();
    },
    [onBeforeInteract]
  );

  const computeAndCommitLayout = React.useCallback(() => {
    if (disabled || editor.isDestroyed) {
      setLayout(null);
      return;
    }

    if (isMouseDraggingRef.current) {
      return;
    }

    const { selection } = editor.state;
    const isInteracting = Date.now() < interactingUntilRef.current;

    if (
      selection instanceof NodeSelection ||
      selection.empty ||
      selection.from === selection.to ||
      (!editor.isFocused && !isInteracting)
    ) {
      setLayout(null);
      setExpandedPanel(null);
      setMoreColorSub(null);
      return;
    }

    savedRangeRef.current = { from: selection.from, to: selection.to };

    const selectionRect = measureSelectionRect(editor);
    const scrollEl = scrollContainerRef?.current ?? containerRef.current;
    if (!selectionRect || !scrollEl) {
      setLayout(null);
      return;
    }

    const vv = window.visualViewport;
    const viewportWidth = vv?.width ?? window.innerWidth;
    const viewportHeight = vv?.height ?? window.innerHeight;
    const viewportOffsetTop = vv?.offsetTop ?? 0;

    const scrollableAncestors = getScrollableAncestors(scrollEl);
    const clipRect = computeVisibleClipRect(
      scrollEl,
      scrollableAncestors,
      viewportWidth,
      viewportHeight,
      viewportOffsetTop
    );

    const measuredWidth =
      pillRef.current?.offsetWidth ||
      (enableCloze ? 264 : context === "reviewer" ? 268 : 236);
    const measuredHeight =
      pillRef.current?.offsetHeight || (isTouchInteractionRef.current ? 46 : 40);

    const extraPanelHeight =
      expandedPanelRef.current === "more"
        ? moreColorSubRef.current
          ? 248
          : 196
        : expandedPanelRef.current === "clozeGroup"
          ? 104
          : 0;

    const next = computeFloatingToolbarPosition({
      selectionRect,
      scrollContainerRect: clipRect,
      viewportWidth,
      viewportHeight,
      viewportOffsetTop,
      toolbarWidth: measuredWidth,
      toolbarHeight: measuredHeight,
      expandedHeight: extraPanelHeight,
      isTouch: isTouchInteractionRef.current,
    });

    const snapshot: FloatingToolbarSnapshot = {
      ...next,
      toolbarWidth: measuredWidth,
      viewportWidth: Math.round(viewportWidth),
      selectionRange: { from: selection.from, to: selection.to },
    };

    setLayout((prev) => {
      if (!snapshot.visible) return null;
      if (
        prev &&
        prev.visible === snapshot.visible &&
        prev.top === snapshot.top &&
        prev.left === snapshot.left &&
        prev.placement === snapshot.placement &&
        prev.caretLeftPx === snapshot.caretLeftPx &&
        prev.toolbarWidth === snapshot.toolbarWidth &&
        prev.viewportWidth === snapshot.viewportWidth &&
        prev.selectionRange.from === snapshot.selectionRange.from &&
        prev.selectionRange.to === snapshot.selectionRange.to
      ) {
        return prev;
      }
      return snapshot;
    });
  }, [disabled, editor, containerRef, scrollContainerRef, enableCloze, context]);

  const scheduleUpdate = React.useCallback(() => {
    if (typeof window === "undefined") return;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      computeAndCommitLayout();
    });
  }, [computeAndCommitLayout]);

  // Reposition smoothly when expanded sub-panels open or close
  React.useEffect(() => {
    if (disabled) return;
    scheduleUpdate();
  }, [disabled, expandedPanel, moreColorSub, scheduleUpdate]);

  // Subscribe to Tiptap selection, DOM selectionchange (mobile handles!), scroll, viewport & pointer type
  React.useEffect(() => {
    if (disabled || typeof window === "undefined") return;

    const editorDom = editor.view?.dom;
    const scrollEl = scrollContainerRef?.current ?? containerRef.current;

    const handlePointerDownOnEditor = (event: PointerEvent) => {
      const coarse = event.pointerType === "touch";
      if (isTouchInteractionRef.current !== coarse) {
        isTouchInteractionRef.current = coarse;
        setIsTouchMode(coarse);
      }
      if (event.pointerType === "mouse" && event.button === 0) {
        isMouseDraggingRef.current = true;
      }
    };

    const handlePointerUpGlobal = () => {
      if (isMouseDraggingRef.current) {
        isMouseDraggingRef.current = false;
        scheduleUpdate();
      }
    };

    const handleSelectionChange = () => {
      if (!editor.isFocused && Date.now() >= interactingUntilRef.current) return;
      scheduleUpdate();
    };

    const handleBlur = () => {
      window.setTimeout(() => {
        if (
          !editor.isFocused &&
          Date.now() >= interactingUntilRef.current
        ) {
          setLayout(null);
          setExpandedPanel(null);
          setMoreColorSub(null);
        }
      }, 170);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && expandedPanelRef.current) {
        event.stopPropagation();
        setExpandedPanel(null);
        setMoreColorSub(null);
      }
    };

    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-editor-chrome='true']")) return;
      if (editorDom?.contains(target)) return;
      setLayout(null);
      setExpandedPanel(null);
      setMoreColorSub(null);
    };

    editor.on("selectionUpdate", scheduleUpdate);
    editor.on("transaction", scheduleUpdate);
    editor.on("focus", scheduleUpdate);
    editor.on("blur", handleBlur);

    editorDom?.addEventListener("pointerdown", handlePointerDownOnEditor, {
      passive: true,
    });
    window.addEventListener("pointerup", handlePointerUpGlobal, {
      passive: true,
    });
    document.addEventListener("selectionchange", handleSelectionChange);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handleOutsidePointerDown, {
      passive: true,
    });

    const scrollTargets = Array.from(
      new Set([
        ...(scrollEl ? [scrollEl] : []),
        ...getScrollableAncestors(scrollEl),
      ])
    );

    for (const target of scrollTargets) {
      target.addEventListener("scroll", scheduleUpdate, { passive: true });
    }
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    window.addEventListener("orientationchange", scheduleUpdate, {
      passive: true,
    });
    const vv = window.visualViewport;
    vv?.addEventListener("resize", scheduleUpdate, { passive: true });
    vv?.addEventListener("scroll", scheduleUpdate, { passive: true });

    scheduleUpdate();

    return () => {
      editor.off("selectionUpdate", scheduleUpdate);
      editor.off("transaction", scheduleUpdate);
      editor.off("focus", scheduleUpdate);
      editor.off("blur", handleBlur);

      editorDom?.removeEventListener("pointerdown", handlePointerDownOnEditor);
      window.removeEventListener("pointerup", handlePointerUpGlobal);
      document.removeEventListener("selectionchange", handleSelectionChange);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handleOutsidePointerDown);

      for (const target of scrollTargets) {
        target.removeEventListener("scroll", scheduleUpdate);
      }
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("orientationchange", scheduleUpdate);
      vv?.removeEventListener("resize", scheduleUpdate);
      vv?.removeEventListener("scroll", scheduleUpdate);
    };
  }, [disabled, editor, containerRef, scrollContainerRef, scheduleUpdate]);

  const effectiveLayout = disabled ? null : layout;
  const effectiveExpandedPanel = disabled ? null : expandedPanel;
  const effectiveMoreColorSub = disabled ? null : moreColorSub;

  if (
    typeof document === "undefined" ||
    !effectiveLayout ||
    !effectiveLayout.visible ||
    editor.isDestroyed
  ) {
    return null;
  }

  // Safely resolve active selection range (falling back to snapshot if touch tap nudged DOM focus)
  const docMaxPos = editor.state.doc.content.size;
  const currentSel = editor.state.selection;
  const fallbackRange = effectiveLayout.selectionRange;
  const activeRange =
    !currentSel.empty && currentSel.from !== currentSel.to
      ? { from: currentSel.from, to: currentSel.to }
      : fallbackRange.from !== fallbackRange.to &&
          fallbackRange.to <= docMaxPos
        ? fallbackRange
        : null;

  if (!activeRange) return null;

  const supportedMarks = new Set(Object.keys(editor.schema.marks));
  const toolbarConfig = resolveContextualToolbarConfig({
    context,
    enableCloze,
    supportedMarks,
  });

  const clozeState = toolbarConfig.showCloze
    ? inspectClozeSelection(editor.state.doc, activeRange.from, activeRange.to)
    : null;

  const preserveAndRun = (
    apply: (chain: ReturnType<Editor["chain"]>) => void
  ) => {
    markToolbarInteraction(500);
    const range = {
      from: Math.max(0, Math.min(activeRange.from, editor.state.doc.content.size)),
      to: Math.max(0, Math.min(activeRange.to, editor.state.doc.content.size)),
    };
    const chain = editor.chain().focus().setTextSelection(range);
    apply(chain);
    const updatedMax = editor.state.doc.content.size;
    if (range.to <= updatedMax && range.from < range.to) {
      editor.commands.setTextSelection(range);
    }
    onEnsureCursorVisible?.();
    scheduleUpdate();
  };

  const handleInstantCloze = () => {
    markToolbarInteraction(550);
    const result = applyInstantCloze(editor, activeRange);
    if (result.range) {
      savedRangeRef.current = result.range;
    }
    setExpandedPanel(null);
    setMoreColorSub(null);
    onEnsureCursorVisible?.();
    scheduleUpdate();
  };

  const handleUpdateClozeGroup = (group: number) => {
    markToolbarInteraction(550);
    updateClozeSelectionGroup(editor, group, activeRange, true);
    setExpandedPanel(null);
    onEnsureCursorVisible?.();
    scheduleUpdate();
  };

  const handleRemoveCloze = () => {
    markToolbarInteraction(550);
    removeClozeFromSelection(editor, activeRange);
    setExpandedPanel(null);
    onEnsureCursorVisible?.();
    scheduleUpdate();
  };

  const handleCopy = async () => {
    markToolbarInteraction(500);
    const selectedText = editor.state.doc.textBetween(
      activeRange.from,
      activeRange.to,
      "\n"
    );
    if (!selectedText) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(selectedText);
      } else {
        document.execCommand("copy");
      }
      setCopiedFeedback(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedFeedback(false);
      }, 1200);
    } catch {
      try {
        document.execCommand("copy");
      } catch {
        notifyInfo("Use your device's Copy shortcut to copy selected text.");
      }
    }
  };

  const handleCut = async () => {
    markToolbarInteraction(500);
    const selectedText = editor.state.doc.textBetween(
      activeRange.from,
      activeRange.to,
      "\n"
    );
    if (selectedText) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(selectedText);
        }
      } catch {
        // Proceed with cut even if clipboard API is restricted
      }
    }
    editor
      .chain()
      .focus()
      .setTextSelection(activeRange)
      .deleteSelection()
      .run();
    setExpandedPanel(null);
    setMoreColorSub(null);
    setLayout(null);
  };

  const canReadClipboard =
    typeof navigator !== "undefined" && Boolean(navigator.clipboard?.readText);

  const handlePaste = async () => {
    markToolbarInteraction(600);
    if (!navigator.clipboard?.readText) {
      notifyInfo("Use your device's Paste shortcut or menu to paste here.");
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      editor
        .chain()
        .focus()
        .setTextSelection(activeRange)
        .insertContent(text)
        .run();
      setExpandedPanel(null);
      setMoreColorSub(null);
      onEnsureCursorVisible?.();
    } catch {
      notifyInfo(
        "Clipboard paste permission was declined. Use your device's Paste shortcut instead."
      );
    }
  };

  const activeHighlightColor = String(
    editor.getAttributes("highlight")?.color ?? ""
  );
  const nextAvailableClozeGroup = enableCloze
    ? computeNextClozeGroup(sanitizeRichTextDoc(editor.getJSON()))
    : 1;
  const quickClozeGroups = Array.from(
    new Set([
      1,
      2,
      3,
      4,
      5,
      ...(clozeState?.primaryGroup ? [clozeState.primaryGroup] : []),
      ...(nextAvailableClozeGroup <= MAX_CLOZE_GROUP
        ? [nextAvailableClozeGroup]
        : []),
    ])
  )
    .filter((g) => g >= 1 && g <= MAX_CLOZE_GROUP)
    .sort((a, b) => a - b)
    .slice(0, 6);

  const buttonSizeClass = isTouchMode
    ? "h-10 min-w-[40px] px-2"
    : "h-8 min-w-[34px] px-1.5";
  const iconSizeClass = isTouchMode ? "h-[18px] w-[18px]" : "h-4 w-4";

  const pillWidth = effectiveLayout.toolbarWidth;
  const currentViewportWidth = effectiveLayout.viewportWidth;
  const drawerWidth = Math.min(
    effectiveExpandedPanel === "clozeGroup" ? 272 : 284,
    Math.max(200, currentViewportWidth - 20)
  );
  const pillCenterX = effectiveLayout.left + pillWidth / 2;
  const clampedDrawerLeft = Math.max(
    10,
    Math.min(
      currentViewportWidth - drawerWidth - 10,
      pillCenterX - drawerWidth / 2
    )
  );
  const drawerRelativeLeft = Math.round(
    clampedDrawerLeft - effectiveLayout.left
  );

  const openPanelAbovePill = effectiveLayout.placement === "above";

  const preventFocusLoss = (event: React.MouseEvent | React.PointerEvent) => {
    event.preventDefault();
    markToolbarInteraction(550);
  };

  const renderMoreActionTile = (action: ContextualFormatActionId) => {
    switch (action) {
      case "strike":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => preserveAndRun((c) => c.toggleStrike().run())}
            aria-pressed={editor.isActive("strike")}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              editor.isActive("strike")
                ? "bg-brand-soft/90 text-brand-text"
                : "text-foreground/90 hover:bg-foreground/[0.06]"
            )}
          >
            <FormatStrikeIcon className="h-4 w-4" />
            <span className="leading-none">Strike</span>
          </button>
        );
      case "highlight":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() =>
              setMoreColorSub((prev) =>
                prev === "highlight" ? null : "highlight"
              )
            }
            aria-expanded={effectiveMoreColorSub === "highlight"}
            aria-pressed={editor.isActive("highlight")}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              editor.isActive("highlight") ||
                effectiveMoreColorSub === "highlight"
                ? "bg-brand-soft/90 text-brand-text"
                : "text-foreground/90 hover:bg-foreground/[0.06]"
            )}
          >
            <FormatHighlightIcon className="h-4 w-4" />
            <span className="leading-none">Highlight</span>
          </button>
        );
      case "textColor":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() =>
              setMoreColorSub((prev) => (prev === "text" ? null : "text"))
            }
            aria-expanded={effectiveMoreColorSub === "text"}
            aria-pressed={Boolean(editor.getAttributes("textStyle")?.color)}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              Boolean(editor.getAttributes("textStyle")?.color) ||
                effectiveMoreColorSub === "text"
                ? "bg-brand-soft/90 text-brand-text"
                : "text-foreground/90 hover:bg-foreground/[0.06]"
            )}
          >
            <FormatTextColorIcon className="h-4 w-4" />
            <span className="leading-none">Color</span>
          </button>
        );
      case "subscript":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => preserveAndRun((c) => c.toggleSubscript().run())}
            aria-pressed={editor.isActive("subscript")}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              editor.isActive("subscript")
                ? "bg-brand-soft/90 text-brand-text"
                : "text-foreground/90 hover:bg-foreground/[0.06]"
            )}
          >
            <FormatSubscriptIcon className="h-4 w-4" />
            <span className="leading-none">Sub</span>
          </button>
        );
      case "superscript":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => preserveAndRun((c) => c.toggleSuperscript().run())}
            aria-pressed={editor.isActive("superscript")}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              editor.isActive("superscript")
                ? "bg-brand-soft/90 text-brand-text"
                : "text-foreground/90 hover:bg-foreground/[0.06]"
            )}
          >
            <FormatSuperscriptIcon className="h-4 w-4" />
            <span className="leading-none">Super</span>
          </button>
        );
      case "code":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => preserveAndRun((c) => c.toggleCode().run())}
            aria-pressed={editor.isActive("code")}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              editor.isActive("code")
                ? "bg-brand-soft/90 text-brand-text"
                : "text-foreground/90 hover:bg-foreground/[0.06]"
            )}
          >
            <FormatCodeIcon className="h-4 w-4" />
            <span className="leading-none">Code</span>
          </button>
        );
      case "link":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => {
              markToolbarInteraction(600);
              setExpandedPanel(null);
              setMoreColorSub(null);
              onOpenLinkBar();
            }}
            aria-pressed={editor.isActive("link")}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer",
              editor.isActive("link")
                ? "bg-brand-soft/90 text-brand-text"
                : "text-foreground/90 hover:bg-foreground/[0.06]"
            )}
          >
            <FormatLinkIcon className="h-4 w-4" />
            <span className="leading-none">Link</span>
          </button>
        );
      case "clear":
        return (
          <button
            key={action}
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => preserveAndRun((c) => c.unsetAllMarks().run())}
            className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10.5px] font-medium text-foreground/90 hover:bg-foreground/[0.06] transition-all duration-150 active:scale-95 cursor-pointer"
          >
            <FormatClearIcon className="h-4 w-4" />
            <span className="leading-none">Clear</span>
          </button>
        );
      default:
        return null;
    }
  };

  const expandedDrawer =
    effectiveExpandedPanel === "clozeGroup" && toolbarConfig.showCloze && clozeState ? (
      <div
        role="region"
        aria-label="Edit Cloze group"
        style={{
          left: `${drawerRelativeLeft}px`,
          width: `${drawerWidth}px`,
        }}
        className={cn(
          "folio-selection-pill absolute rounded-[18px] border border-border-strong/85 p-2.5 text-popover-foreground",
          openPanelAbovePill
            ? "bottom-full mb-2 folio-selection-enter-above"
            : "top-full mt-2 folio-selection-enter-below"
        )}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-foreground">
            Cloze group
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onPointerDown={preventFocusLoss}
              onMouseDown={preventFocusLoss}
              onClick={() => {
                markToolbarInteraction(600);
                setExpandedPanel(null);
                onOpenClozeBar();
              }}
              className="inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium text-brand-text hover:bg-brand-soft/80 transition-colors cursor-pointer"
            >
              {clozeState.primaryHint ? "Edit hint" : "+ Hint"}
            </button>
            <button
              type="button"
              onPointerDown={preventFocusLoss}
              onMouseDown={preventFocusLoss}
              onClick={handleRemoveCloze}
              className="inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium text-destructive-text hover:bg-destructive-soft/80 transition-colors cursor-pointer"
            >
              Remove
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {quickClozeGroups.map((g) => {
            const isCurrent = clozeState.primaryGroup === g;
            return (
              <button
                key={g}
                type="button"
                onPointerDown={preventFocusLoss}
                onMouseDown={preventFocusLoss}
                onClick={() => handleUpdateClozeGroup(g)}
                aria-pressed={isCurrent}
                className={cn(
                  "inline-flex h-8 min-w-[36px] flex-1 items-center justify-center rounded-full px-2 text-xs font-semibold transition-all duration-150 active:scale-95 cursor-pointer",
                  isCurrent
                    ? "bg-brand text-brand-foreground"
                    : "text-foreground/85 hover:bg-foreground/[0.06]"
                )}
              >
                c{g}
              </button>
            );
          })}
          {!quickClozeGroups.includes(nextAvailableClozeGroup) &&
          nextAvailableClozeGroup <= MAX_CLOZE_GROUP ? (
            <button
              type="button"
              onPointerDown={preventFocusLoss}
              onMouseDown={preventFocusLoss}
              onClick={() => handleUpdateClozeGroup(nextAvailableClozeGroup)}
              aria-label={`Assign new Cloze group c${nextAvailableClozeGroup}`}
              title={`New group c${nextAvailableClozeGroup}`}
              className="inline-flex h-8 items-center justify-center gap-0.5 rounded-full px-2 text-xs font-semibold text-brand-text hover:bg-brand-soft/80 transition-colors cursor-pointer"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />c
              {nextAvailableClozeGroup}
            </button>
          ) : null}
        </div>
      </div>
    ) : effectiveExpandedPanel === "more" ? (
      <div
        role="region"
        aria-label="More selection formatting options"
        style={{
          left: `${drawerRelativeLeft}px`,
          width: `${drawerWidth}px`,
        }}
        className={cn(
          "folio-selection-pill absolute rounded-[18px] border border-border-strong/85 p-2.5 text-popover-foreground",
          openPanelAbovePill
            ? "bottom-full mb-2 folio-selection-enter-above"
            : "top-full mt-2 folio-selection-enter-below"
        )}
      >
        {/* Supported inline formatting actions (adapter-driven borderless duotone grid) */}
        <div className="grid grid-cols-4 gap-1">
          {toolbarConfig.moreActions.map(renderMoreActionTile)}
        </div>

        {/* Inline Highlight / Text Color Swatch Strip */}
        {effectiveMoreColorSub ? (
          <div className="mt-2 border-t border-border/70 pt-2">
            <EditorColorPicker
              editor={editor}
              mode={effectiveMoreColorSub}
              size="sm"
              focusEditorOnCommand={true}
              getSavedSelection={() => savedRangeRef.current}
              onBeforeInteract={() => markToolbarInteraction(550)}
              onAfterCommand={() => {
                onEnsureCursorVisible?.();
                scheduleUpdate();
              }}
              onApplied={(color) => {
                if (effectiveMoreColorSub === "highlight" && color) {
                  onHighlightColorUsed(color);
                }
                if (effectiveMoreColorSub === "text") {
                  onTextColorUsed?.(color);
                }
              }}
            />
          </div>
        ) : null}

        {/* Compact Clipboard Actions Strip */}
        <div className="mt-2 flex items-center justify-between gap-1 border-t border-border/70 pt-2">
          <button
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => void handleCopy()}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-medium text-foreground/90 hover:bg-foreground/[0.06] transition-all duration-150 active:scale-95 cursor-pointer"
          >
            {copiedFeedback ? (
              <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
            ) : (
              <ClipboardCopyIcon className="h-3.5 w-3.5" />
            )}
            <span>{copiedFeedback ? "Copied" : "Copy"}</span>
          </button>

          <button
            type="button"
            onPointerDown={preventFocusLoss}
            onMouseDown={preventFocusLoss}
            onClick={() => void handleCut()}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-medium text-foreground/90 hover:bg-foreground/[0.06] transition-all duration-150 active:scale-95 cursor-pointer"
          >
            <ClipboardCutIcon className="h-3.5 w-3.5" />
            <span>Cut</span>
          </button>

          {canReadClipboard ? (
            <button
              type="button"
              onPointerDown={preventFocusLoss}
              onMouseDown={preventFocusLoss}
              onClick={() => void handlePaste()}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-medium text-foreground/90 hover:bg-foreground/[0.06] transition-all duration-150 active:scale-95 cursor-pointer"
            >
              <ClipboardPasteIcon className="h-3.5 w-3.5" />
              <span>Paste</span>
            </button>
          ) : null}
        </div>
      </div>
    ) : null;

  const pillBar = (
    <div
      ref={pillRef}
      role="toolbar"
      aria-label="Selection formatting toolbar"
      className={cn(
        "folio-selection-pill relative flex items-center gap-0.5 rounded-full border border-border-strong/85 px-1.5 py-1 text-popover-foreground",
        effectiveLayout.placement === "above"
          ? "folio-selection-enter-above"
          : "folio-selection-enter-below"
      )}
    >
      {/* CLOZE CONTEXT SLOT (Prioritized strictly on Cloze Flashcards) */}
      {toolbarConfig.showCloze && clozeState ? (
        <>
          {clozeState.hasAnyCloze ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onPointerDown={preventFocusLoss}
                onMouseDown={preventFocusLoss}
                onClick={() => {
                  setMoreColorSub(null);
                  setExpandedPanel((prev) =>
                    prev === "clozeGroup" ? null : "clozeGroup"
                  );
                }}
                aria-label={`Edit Cloze group c${clozeState.primaryGroup ?? 1}`}
                aria-expanded={effectiveExpandedPanel === "clozeGroup"}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition-all duration-150 active:scale-95 cursor-pointer",
                  isTouchMode ? "h-10" : "h-8",
                  "bg-brand-soft/90 text-brand-text hover:bg-brand-soft"
                )}
              >
                <ClozeEyeOffIcon className="h-4 w-4" />
                <span>c{clozeState.primaryGroup ?? 1}</span>
                <ChevronDown
                  className={cn(
                    "h-3 w-3 opacity-80 transition-transform duration-150",
                    effectiveExpandedPanel === "clozeGroup" && "rotate-180"
                  )}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onPointerDown={preventFocusLoss}
                onMouseDown={preventFocusLoss}
                onClick={handleRemoveCloze}
                aria-label="Remove Cloze formatting"
                title="Remove Cloze"
                className={cn(
                  "inline-flex items-center justify-center rounded-full text-muted-foreground hover:bg-destructive-soft/80 hover:text-destructive-text transition-all duration-150 active:scale-95 cursor-pointer",
                  isTouchMode ? "h-10 w-9" : "h-8 w-8"
                )}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!clozeState.hasNonWhitespaceText}
              onPointerDown={preventFocusLoss}
              onMouseDown={preventFocusLoss}
              onClick={handleInstantCloze}
              aria-label={`Create Cloze c${nextAvailableClozeGroup}`}
              title={`Hide selection as Cloze c${nextAvailableClozeGroup}`}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-brand-text hover:bg-brand-soft/85 transition-all duration-150 active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer",
                isTouchMode ? "h-10" : "h-8"
              )}
            >
              <ClozeEyeOffIcon className="h-4 w-4" />
              <span>Cloze</span>
            </button>
          )}

          <span
            className="mx-0.5 h-4 w-px shrink-0 bg-border/80"
            aria-hidden="true"
          />
        </>
      ) : null}

      {/* CORE FORMATTING ACTIONS: Bold, Italic, Underline */}
      <button
        type="button"
        onPointerDown={preventFocusLoss}
        onMouseDown={preventFocusLoss}
        onClick={() => preserveAndRun((c) => c.toggleBold().run())}
        aria-label="Bold"
        title="Bold"
        aria-pressed={editor.isActive("bold")}
        className={cn(
          "inline-flex items-center justify-center rounded-full transition-all duration-150 active:scale-95 cursor-pointer",
          buttonSizeClass,
          editor.isActive("bold")
            ? "bg-brand-soft/90 text-brand-text"
            : "text-foreground/90 hover:bg-foreground/[0.06]"
        )}
      >
        <FormatBoldIcon className={iconSizeClass} />
      </button>

      <button
        type="button"
        onPointerDown={preventFocusLoss}
        onMouseDown={preventFocusLoss}
        onClick={() => preserveAndRun((c) => c.toggleItalic().run())}
        aria-label="Italic"
        title="Italic"
        aria-pressed={editor.isActive("italic")}
        className={cn(
          "inline-flex items-center justify-center rounded-full transition-all duration-150 active:scale-95 cursor-pointer",
          buttonSizeClass,
          editor.isActive("italic")
            ? "bg-brand-soft/90 text-brand-text"
            : "text-foreground/90 hover:bg-foreground/[0.06]"
        )}
      >
        <FormatItalicIcon className={iconSizeClass} />
      </button>

      <button
        type="button"
        onPointerDown={preventFocusLoss}
        onMouseDown={preventFocusLoss}
        onClick={() => preserveAndRun((c) => c.toggleUnderline().run())}
        aria-label="Underline"
        title="Underline"
        aria-pressed={editor.isActive("underline")}
        className={cn(
          "inline-flex items-center justify-center rounded-full transition-all duration-150 active:scale-95 cursor-pointer",
          buttonSizeClass,
          editor.isActive("underline")
            ? "bg-brand-soft/90 text-brand-text"
            : "text-foreground/90 hover:bg-foreground/[0.06]"
        )}
      >
        <FormatUnderlineIcon className={iconSizeClass} />
      </button>

      {/* QUICK HIGHLIGHT & LINK ON NON-CLOZE EDITORS (Adapted per profile) */}
      {!toolbarConfig.showCloze &&
      (toolbarConfig.primaryActions.includes("highlight") ||
        toolbarConfig.primaryActions.includes("link")) ? (
        <>
          <span
            className="mx-0.5 h-4 w-px shrink-0 bg-border/80"
            aria-hidden="true"
          />

          {toolbarConfig.primaryActions.includes("highlight") ? (
            <button
              type="button"
              onPointerDown={preventFocusLoss}
              onMouseDown={preventFocusLoss}
              onClick={() =>
                preserveAndRun((c) =>
                  c.toggleHighlight({ color: lastHighlightColor }).run()
                )
              }
              aria-label="Toggle highlight"
              title="Highlight"
              aria-pressed={editor.isActive("highlight")}
              className={cn(
                "relative inline-flex items-center justify-center rounded-full transition-all duration-150 active:scale-95 cursor-pointer",
                buttonSizeClass,
                editor.isActive("highlight")
                  ? "bg-brand-soft/90 text-brand-text"
                  : "text-foreground/90 hover:bg-foreground/[0.06]"
              )}
            >
              <FormatHighlightIcon className={iconSizeClass} />
              <span
                aria-hidden="true"
                className="absolute bottom-1 h-[3px] w-3.5 rounded-full border border-black/15"
                style={{
                  backgroundColor: activeHighlightColor || lastHighlightColor,
                }}
              />
            </button>
          ) : null}

          {toolbarConfig.primaryActions.includes("link") ? (
            <button
              type="button"
              onPointerDown={preventFocusLoss}
              onMouseDown={preventFocusLoss}
              onClick={() => {
                markToolbarInteraction(600);
                setExpandedPanel(null);
                setMoreColorSub(null);
                onOpenLinkBar();
              }}
              aria-label="Add or edit link"
              title="Link"
              aria-pressed={editor.isActive("link")}
              className={cn(
                "inline-flex items-center justify-center rounded-full transition-all duration-150 active:scale-95 cursor-pointer",
                buttonSizeClass,
                editor.isActive("link")
                  ? "bg-brand-soft/90 text-brand-text"
                  : "text-foreground/90 hover:bg-foreground/[0.06]"
              )}
            >
              <FormatLinkIcon className={iconSizeClass} />
            </button>
          ) : null}
        </>
      ) : null}

      {/* SEAMLESS MORE MENU TRIGGER */}
      <button
        type="button"
        onPointerDown={preventFocusLoss}
        onMouseDown={preventFocusLoss}
        onClick={() => {
          setExpandedPanel((prev) => {
            const next = prev === "more" ? null : "more";
            if (!next) setMoreColorSub(null);
            return next;
          });
        }}
        aria-label="More formatting options"
        title="More"
        aria-expanded={effectiveExpandedPanel === "more"}
        className={cn(
          "inline-flex items-center justify-center rounded-full transition-all duration-150 active:scale-95 cursor-pointer",
          buttonSizeClass,
          effectiveExpandedPanel === "more"
            ? "bg-brand-soft/90 text-brand-text"
            : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
        )}
      >
        <MoreIcon className={iconSizeClass} />
      </button>

      {/* Subtle Pointer Caret */}
      {effectiveLayout.caretLeftPx !== null &&
      effectiveLayout.placement !== "top-docked" ? (
        <span
          aria-hidden="true"
          style={{ left: `${effectiveLayout.caretLeftPx}px` }}
          className={cn(
            "pointer-events-none absolute -ml-1.5 h-3 w-3 rotate-45 border-border-strong/85 bg-popover/95",
            effectiveLayout.placement === "above"
              ? "-bottom-[6px] border-b border-r"
              : "-top-[6px] border-l border-t"
          )}
        />
      ) : null}
    </div>
  );

  return createPortal(
    <div
      data-editor-chrome="true"
      onClick={(e) => e.stopPropagation()}
      style={{
        transform: `translate3d(${effectiveLayout.left}px, ${effectiveLayout.top}px, 0)`,
      }}
      className={cn(
        "pointer-events-auto fixed left-0 top-0 z-[80] outline-none will-change-transform",
        "transition-transform duration-150 ease-out motion-reduce:transition-none"
      )}
    >
      <div className="relative">
        {expandedDrawer}
        {pillBar}
      </div>
    </div>,
    document.body
  );
}
