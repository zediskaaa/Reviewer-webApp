import type { Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { ImageContextKind } from "@/lib/images/config";
import {
  extractClozeGroupsFromDoc,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import type { RichTextDoc } from "@/types/database";

export const MAX_CLOZE_GROUP = 20;

export type ContextualEditorProfile =
  | "cloze"
  | "reviewer"
  | "flashcard"
  | "question";

export type ContextualFormatActionId =
  | "bold"
  | "italic"
  | "underline"
  | "highlight"
  | "textColor"
  | "strike"
  | "subscript"
  | "superscript"
  | "code"
  | "link"
  | "clear";

export interface ContextualToolbarConfig {
  profile: ContextualEditorProfile;
  showCloze: boolean;
  /** Actions rendered directly on the floating horizontal pill */
  primaryActions: ContextualFormatActionId[];
  /** Actions rendered inside the expandable More menu */
  moreActions: ContextualFormatActionId[];
}

const ACTION_REQUIRED_MARK: Record<ContextualFormatActionId, string | null> = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  highlight: "highlight",
  textColor: "textStyle",
  strike: "strike",
  subscript: "subscript",
  superscript: "superscript",
  code: "code",
  link: "link",
  clear: null,
};

/**
 * Centralized editor-capability adapter that maps each Folion editing context
 * (Reviewer notes, Basic/Cloze/Occlusion flashcards, Quiz questions & explanations)
 * to the exact set of supported floating toolbar actions.
 * Filters strictly against active ProseMirror schema marks so unsupported actions
 * are never rendered.
 */
export function resolveContextualToolbarConfig(options: {
  context: ImageContextKind;
  enableCloze?: boolean;
  supportedMarks?: ReadonlySet<string> | null;
}): ContextualToolbarConfig {
  const { context, enableCloze = false, supportedMarks = null } = options;

  const isSupported = (action: ContextualFormatActionId): boolean => {
    const mark = ACTION_REQUIRED_MARK[action];
    if (!mark || !supportedMarks) return true;
    return supportedMarks.has(mark);
  };

  const canUseCloze =
    Boolean(enableCloze) &&
    (!supportedMarks || supportedMarks.has("cloze"));

  if (canUseCloze) {
    return {
      profile: "cloze",
      showCloze: true,
      primaryActions: (
        ["bold", "italic", "underline"] as ContextualFormatActionId[]
      ).filter(isSupported),
      moreActions: (
        [
          "strike",
          "highlight",
          "textColor",
          "subscript",
          "superscript",
          "code",
          "link",
          "clear",
        ] as ContextualFormatActionId[]
      ).filter(isSupported),
    };
  }

  if (context === "reviewer") {
    return {
      profile: "reviewer",
      showCloze: false,
      primaryActions: (
        [
          "bold",
          "italic",
          "underline",
          "highlight",
          "link",
        ] as ContextualFormatActionId[]
      ).filter(isSupported),
      moreActions: (
        [
          "strike",
          "highlight",
          "textColor",
          "subscript",
          "superscript",
          "code",
          "clear",
        ] as ContextualFormatActionId[]
      ).filter(isSupported),
    };
  }

  const profile: ContextualEditorProfile =
    context === "flashcard_front" || context === "flashcard_back"
      ? "flashcard"
      : "question";

  return {
    profile,
    showCloze: false,
    primaryActions: (
      ["bold", "italic", "underline", "highlight"] as ContextualFormatActionId[]
    ).filter(isSupported),
    moreActions: (
      [
        "strike",
        "highlight",
        "textColor",
        "subscript",
        "superscript",
        "code",
        "link",
        "clear",
      ] as ContextualFormatActionId[]
    ).filter(isSupported),
  };
}

export interface ClozeSelectionState {
  /** True when the selection contains at least one non-whitespace character */
  hasNonWhitespaceText: boolean;
  /** Trimmed range excluding accidental leading/trailing whitespace */
  trimmedRange: { from: number; to: number } | null;
  /** True if any text inside the selection already carries a `cloze` mark */
  hasAnyCloze: boolean;
  /** True if all non-whitespace text in the selection belongs to a `cloze` mark */
  isEntirelyCloze: boolean;
  /** Sorted unique Cloze group numbers found inside the selection */
  groups: number[];
  /** Uniform or primary Cloze group number inside the selection, if any */
  primaryGroup: number | null;
  /** Hint attached to the primary Cloze mark, if any */
  primaryHint: string | null;
  /**
   * Contiguous range covering the touched Cloze mark(s) so editing a group number
   * or removing Cloze cleans the full Cloze unit without leaving half-marked fragments.
   */
  expandedClozeRange: { from: number; to: number } | null;
}

/**
 * Computes the next appropriate Cloze group number (1..20) for a rich-text document
 * using Folion's existing `extractClozeGroupsFromDoc` parser.
 * Assigns the smallest unused group number (c1 -> c2 -> c3...), filling gaps cleanly
 * if an earlier Cloze group was removed.
 */
export function computeNextClozeGroup(
  doc: RichTextDoc | null | undefined,
  maxGroup = MAX_CLOZE_GROUP
): number {
  const existing = extractClozeGroupsFromDoc(doc);
  if (existing.length === 0) return 1;

  const used = new Set(existing.map((entry) => entry.group));
  for (let candidate = 1; candidate <= maxGroup; candidate += 1) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return maxGroup;
}

/**
 * Trims leading and trailing whitespace from a ProseMirror selection range so double-click
 * or drag selections with stray outer spaces never produce malformed Cloze blanks.
 * Returns `null` when the selection contains only whitespace or non-text nodes.
 */
export function trimSelectionWhitespace(
  doc: ProseMirrorNode,
  from: number,
  to: number
): { from: number; to: number } | null {
  const safeFrom = Math.max(0, Math.min(from, doc.content.size));
  const safeTo = Math.max(safeFrom, Math.min(to, doc.content.size));
  if (safeFrom >= safeTo) return null;

  let firstNonWs: number | null = null;
  let lastNonWsEnd: number | null = null;

  doc.nodesBetween(safeFrom, safeTo, (node, pos) => {
    if (!node.isText || !node.text) return;
    const sliceStart = Math.max(safeFrom, pos) - pos;
    const sliceEnd = Math.min(safeTo, pos + node.nodeSize) - pos;
    if (sliceEnd <= sliceStart) return;

    const slice = node.text.slice(sliceStart, sliceEnd);
    const leadingMatch = slice.match(/\S/);
    if (!leadingMatch || leadingMatch.index === undefined) return;

    const absFirst = pos + sliceStart + leadingMatch.index;
    if (firstNonWs === null) {
      firstNonWs = absFirst;
    }

    let trailingIdx = slice.length - 1;
    while (trailingIdx >= 0 && /\s/.test(slice[trailingIdx]!)) {
      trailingIdx -= 1;
    }
    if (trailingIdx >= 0) {
      lastNonWsEnd = pos + sliceStart + trailingIdx + 1;
    }
  });

  if (firstNonWs === null || lastNonWsEnd === null || firstNonWs >= lastNonWsEnd) {
    return null;
  }

  return { from: firstNonWs, to: lastNonWsEnd };
}

/**
 * Expands a position inside a block to cover the full contiguous span of text nodes
 * carrying the same `cloze` mark group, preventing partial/fragmented Cloze edits.
 */
function findContiguousClozeSpan(
  doc: ProseMirrorNode,
  anchorPos: number,
  targetGroup: number
): { from: number; to: number } | null {
  const safePos = Math.max(0, Math.min(anchorPos, doc.content.size));
  const $pos = doc.resolve(safePos);
  const parent = $pos.parent;
  const parentStart = $pos.start();

  const runs: Array<{ from: number; to: number; group: number }> = [];
  let offset = 0;

  parent.forEach((child) => {
    const childFrom = parentStart + offset;
    const childTo = childFrom + child.nodeSize;
    offset += child.nodeSize;

    if (!child.isText) return;
    const clozeMark = child.marks.find((m) => m.type.name === "cloze");
    if (!clozeMark) return;
    const group = Number(clozeMark.attrs.group ?? 1);
    const prev = runs[runs.length - 1];
    if (prev && prev.group === group && prev.to === childFrom) {
      prev.to = childTo;
    } else {
      runs.push({ from: childFrom, to: childTo, group });
    }
  });

  for (const run of runs) {
    if (run.group === targetGroup && safePos >= run.from && safePos <= run.to) {
      return { from: run.from, to: run.to };
    }
  }
  return null;
}

/**
 * Inspects a ProseMirror selection range to report whether it contains valid text,
 * whether any or all of it already belongs to a Cloze group, and the exact Cloze span.
 */
export function inspectClozeSelection(
  doc: ProseMirrorNode,
  from: number,
  to: number
): ClozeSelectionState {
  const trimmedRange = trimSelectionWhitespace(doc, from, to);
  if (!trimmedRange) {
    return {
      hasNonWhitespaceText: false,
      trimmedRange: null,
      hasAnyCloze: false,
      isEntirelyCloze: false,
      groups: [],
      primaryGroup: null,
      primaryHint: null,
      expandedClozeRange: null,
    };
  }

  const groupSet = new Set<number>();
  let primaryHint: string | null = null;
  let totalNonWsChars = 0;
  let clozedNonWsChars = 0;
  let firstClozePos: number | null = null;
  let lastClozeEndPos: number | null = null;
  let firstClozeGroup: number | null = null;
  let lastClozeGroup: number | null = null;

  doc.nodesBetween(trimmedRange.from, trimmedRange.to, (node, pos) => {
    if (!node.isText || !node.text) return;
    const sliceStart = Math.max(trimmedRange.from, pos) - pos;
    const sliceEnd = Math.min(trimmedRange.to, pos + node.nodeSize) - pos;
    if (sliceEnd <= sliceStart) return;

    const slice = node.text.slice(sliceStart, sliceEnd);
    const nonWsCount = slice.replace(/\s+/g, "").length;
    if (nonWsCount === 0) return;

    totalNonWsChars += nonWsCount;
    const clozeMark = node.marks.find((m) => m.type.name === "cloze");
    if (clozeMark) {
      const group = Number(clozeMark.attrs.group ?? 1);
      groupSet.add(group);
      clozedNonWsChars += nonWsCount;
      if (!primaryHint && typeof clozeMark.attrs.hint === "string" && clozeMark.attrs.hint.trim()) {
        primaryHint = clozeMark.attrs.hint.trim();
      }
      if (firstClozePos === null) {
        firstClozePos = pos + sliceStart;
        firstClozeGroup = group;
      }
      lastClozeEndPos = pos + sliceEnd;
      lastClozeGroup = group;
    }
  });

  const groups = Array.from(groupSet).sort((a, b) => a - b);
  const hasAnyCloze = groups.length > 0;
  const isEntirelyCloze =
    hasAnyCloze && totalNonWsChars > 0 && clozedNonWsChars === totalNonWsChars;

  let expandedClozeRange: { from: number; to: number } | null = null;
  if (hasAnyCloze && firstClozePos !== null && firstClozeGroup !== null) {
    const startSpan = findContiguousClozeSpan(doc, firstClozePos, firstClozeGroup);
    const endSpan =
      lastClozeEndPos !== null && lastClozeGroup !== null
        ? findContiguousClozeSpan(
            doc,
            Math.max(firstClozePos, lastClozeEndPos - 1),
            lastClozeGroup
          )
        : startSpan;
    expandedClozeRange = {
      from: Math.min(trimmedRange.from, startSpan?.from ?? trimmedRange.from),
      to: Math.max(trimmedRange.to, endSpan?.to ?? trimmedRange.to),
    };
  }

  return {
    hasNonWhitespaceText: totalNonWsChars > 0,
    trimmedRange,
    hasAnyCloze,
    isEntirelyCloze,
    groups,
    primaryGroup: groups[0] ?? null,
    primaryHint,
    expandedClozeRange,
  };
}

/**
 * Instantly converts the current text selection into a valid Cloze deletion with an
 * automatically assigned next group number (`c1`, `c2`, ...) in a single undoable
 * ProseMirror transaction, preserving surrounding formatting and selection.
 */
export function applyInstantCloze(
  editor: Editor,
  overrideRange?: { from: number; to: number } | null
): { applied: boolean; group: number | null; range: { from: number; to: number } | null } {
  const from = overrideRange?.from ?? editor.state.selection.from;
  const to = overrideRange?.to ?? editor.state.selection.to;
  const inspected = inspectClozeSelection(editor.state.doc, from, to);

  if (!inspected.hasNonWhitespaceText || !inspected.trimmedRange) {
    return { applied: false, group: null, range: null };
  }

  // Prevent duplicate/no-op transformation if the exact selection is already a single Cloze group
  if (inspected.isEntirelyCloze && inspected.groups.length === 1) {
    return {
      applied: false,
      group: inspected.primaryGroup,
      range: inspected.expandedClozeRange ?? inspected.trimmedRange,
    };
  }

  const sanitized = sanitizeRichTextDoc(editor.getJSON());
  const nextGroup = computeNextClozeGroup(sanitized);
  const targetRange = inspected.trimmedRange;

  const ok = editor
    .chain()
    .focus()
    .setTextSelection(targetRange)
    .unsetCloze()
    .setCloze({ group: nextGroup, hint: null })
    .setTextSelection(targetRange)
    .run();

  return {
    applied: ok,
    group: ok ? nextGroup : null,
    range: ok ? targetRange : null,
  };
}

/**
 * Updates the Cloze group number (and optional hint) across the selected Cloze span
 * atomically while keeping selection and Undo/Redo intact.
 */
export function updateClozeSelectionGroup(
  editor: Editor,
  group: number,
  overrideRange?: { from: number; to: number } | null,
  preserveHint = true
): boolean {
  const from = overrideRange?.from ?? editor.state.selection.from;
  const to = overrideRange?.to ?? editor.state.selection.to;
  const inspected = inspectClozeSelection(editor.state.doc, from, to);
  const targetRange = inspected.expandedClozeRange ?? inspected.trimmedRange;
  if (!targetRange) return false;

  const clampedGroup = Math.min(MAX_CLOZE_GROUP, Math.max(1, Math.round(group)));
  const hint = preserveHint ? inspected.primaryHint : null;

  return editor
    .chain()
    .focus()
    .setTextSelection(targetRange)
    .setCloze({ group: clampedGroup, hint })
    .setTextSelection(targetRange)
    .run();
}

/**
 * Removes Cloze formatting cleanly from the selected Cloze span without affecting
 * surrounding text or inline formatting (bold, italic, underline, highlight, etc.).
 */
export function removeClozeFromSelection(
  editor: Editor,
  overrideRange?: { from: number; to: number } | null
): boolean {
  const from = overrideRange?.from ?? editor.state.selection.from;
  const to = overrideRange?.to ?? editor.state.selection.to;
  const inspected = inspectClozeSelection(editor.state.doc, from, to);
  const targetRange = inspected.expandedClozeRange ?? inspected.trimmedRange;
  if (!targetRange) return false;

  return editor
    .chain()
    .focus()
    .setTextSelection(targetRange)
    .unsetCloze()
    .setTextSelection(targetRange)
    .run();
}

// ============================================================================
// VIEWPORT-AWARE & NATIVE-SELECTION-SAFE FLOATING POSITIONING ENGINE
// ============================================================================

export interface RectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface FloatingToolbarPositionInput {
  selectionRect: RectLike;
  /** Visible bounding box of the editor scroll container (for clipping & out-of-view detection) */
  scrollContainerRect: RectLike;
  viewportWidth: number;
  viewportHeight: number;
  viewportOffsetTop: number;
  toolbarWidth: number;
  toolbarHeight: number;
  /** Extra height needed below/above when the More menu or sub-panel is expanded */
  expandedHeight?: number;
  /** True when interaction uses touch / coarse pointer (Android Chrome, iOS Safari, iPadOS) */
  isTouch: boolean;
}

export interface FloatingToolbarPositionResult {
  visible: boolean;
  top: number;
  left: number;
  placement: "above" | "below" | "top-docked";
  /** Horizontal offset of the pointer caret relative to the toolbar's left edge, or null when docked */
  caretLeftPx: number | null;
}

const EDGE_PADDING = 10;
const DESKTOP_GAP = 10;
const TOUCH_HANDLE_CLEARANCE = 34;
const TOUCH_NATIVE_MENU_CLEARANCE = 60;

/**
 * Pure positioning solver for the contextual floating selection toolbar.
 * - On desktop/fine-pointer: places centered above the selection by default, flipping below
 *   when tight at top, always clamped inside the live Visual Viewport.
 * - On touch devices (Android Chrome, iPhone/iPad Safari, in-app browsers): avoids colliding
 *   with native OS Cut/Copy/Paste bubbles above the selection AND drag teardrops below by
 *   preferring clear space below handles, then clear space above the native callout, with a
 *   clean top-docked fallback on tight viewports (e.g., phone landscape + virtual keyboard).
 */
export function computeFloatingToolbarPosition(
  input: FloatingToolbarPositionInput
): FloatingToolbarPositionResult {
  const {
    selectionRect,
    scrollContainerRect,
    viewportWidth,
    viewportHeight,
    viewportOffsetTop,
    toolbarWidth,
    toolbarHeight,
    expandedHeight = 0,
    isTouch,
  } = input;

  // Hide automatically if selection has scrolled completely outside its visible editor container
  const visibleTop = Math.max(selectionRect.top, scrollContainerRect.top);
  const visibleBottom = Math.min(selectionRect.bottom, scrollContainerRect.bottom);
  if (visibleBottom <= scrollContainerRect.top + 2 || visibleTop >= scrollContainerRect.bottom - 2) {
    return {
      visible: false,
      top: 0,
      left: 0,
      placement: "above",
      caretLeftPx: null,
    };
  }

  const safeWidth = Math.max(120, Math.min(toolbarWidth, viewportWidth - EDGE_PADDING * 2));
  const totalHeight = toolbarHeight + expandedHeight;
  const vpTop = viewportOffsetTop + EDGE_PADDING;
  const vpBottom = viewportOffsetTop + viewportHeight - EDGE_PADDING;

  const selectionCenterX = (selectionRect.left + selectionRect.right) / 2;
  const minLeft = EDGE_PADDING;
  const maxLeft = Math.max(EDGE_PADDING, viewportWidth - safeWidth - EDGE_PADDING);
  const left = Math.round(
    Math.max(minLeft, Math.min(maxLeft, selectionCenterX - safeWidth / 2))
  );
  const caretLeftPx = Math.round(
    Math.max(18, Math.min(safeWidth - 18, selectionCenterX - left))
  );

  if (!isTouch) {
    const aboveTop = visibleTop - toolbarHeight - DESKTOP_GAP;
    const belowTop = visibleBottom + DESKTOP_GAP;

    // Prefer above selection whenever both pill and any expanded panel fit cleanly
    const fitsAbove = aboveTop - expandedHeight >= vpTop;
    const fitsBelow = belowTop + totalHeight <= vpBottom;

    if (fitsAbove) {
      return {
        visible: true,
        top: Math.round(aboveTop),
        left,
        placement: "above",
        caretLeftPx,
      };
    }

    if (fitsBelow) {
      return {
        visible: true,
        top: Math.round(belowTop),
        left,
        placement: "below",
        caretLeftPx,
      };
    }

    // Tight desktop container fallback: pick whichever side gives more vertical clearance
    const spaceAbove = visibleTop - vpTop;
    const spaceBelow = vpBottom - visibleBottom;
    if (spaceAbove >= spaceBelow) {
      return {
        visible: true,
        top: Math.round(Math.max(vpTop, aboveTop)),
        left,
        placement: "above",
        caretLeftPx,
      };
    }
    return {
      visible: true,
      top: Math.round(Math.min(vpBottom - toolbarHeight, belowTop)),
      left,
      placement: "below",
      caretLeftPx,
    };
  }

  // Touch / Mobile / Tablet / iPad strategy:
  // Native Android & iOS callouts appear immediately above the selected text (~8..56px above),
  // while selection drag teardrops sit ~0..28px below the selected text.
  // 1) Prefer placing cleanly below the drag handles when space permits.
  const touchBelowTop = visibleBottom + TOUCH_HANDLE_CLEARANCE;
  if (touchBelowTop + totalHeight <= vpBottom) {
    return {
      visible: true,
      top: Math.round(touchBelowTop),
      left,
      placement: "below",
      caretLeftPx,
    };
  }

  // 2) Otherwise prefer placing clearly ABOVE the native OS selection menu.
  const touchAboveTop = visibleTop - toolbarHeight - TOUCH_NATIVE_MENU_CLEARANCE;
  if (touchAboveTop - expandedHeight >= vpTop) {
    return {
      visible: true,
      top: Math.round(touchAboveTop),
      left,
      placement: "above",
      caretLeftPx,
    };
  }

  // 3) Tight viewport fallback (e.g., short landscape phone with soft keyboard open):
  // Anchor cleanly at the top edge of the visible editor area (or bottom if selection is at very top)
  // so the toolbar NEVER covers the selected text or clashes with native handles.
  const editorSafeTop = Math.max(vpTop, scrollContainerRect.top + 6);
  const topDockedClearsSelection = editorSafeTop + toolbarHeight + 6 <= visibleTop;

  if (topDockedClearsSelection) {
    return {
      visible: true,
      top: Math.round(editorSafeTop),
      left: Math.round((viewportWidth - safeWidth) / 2),
      placement: "top-docked",
      caretLeftPx: null,
    };
  }

  const fallbackBelow = Math.min(
    vpBottom - toolbarHeight,
    visibleBottom + 14
  );
  return {
    visible: true,
    top: Math.round(Math.max(vpTop, fallbackBelow)),
    left: Math.round((viewportWidth - safeWidth) / 2),
    placement: "top-docked",
    caretLeftPx: null,
  };
}
