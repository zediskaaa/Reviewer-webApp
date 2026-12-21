"use client";

import * as React from "react";
import { useImageExtent } from "@/hooks/use-image-extent";
import { NodeViewWrapper, type Editor, type NodeViewProps } from "@tiptap/react";
import { Selection } from "@tiptap/pm/state";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Captions,
  Expand,
  ImageOff,
  RefreshCw,
  Replace,
  Trash2,
} from "lucide-react";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { ImagePickerDialog } from "@/components/editor/image-picker-dialog";
import { StudyImageLightbox } from "@/components/editor/study-image-lightbox";
import { ImageToolButton, StudyImageToolbar } from "@/components/editor/study-image-toolbar";
import { StudyImageWidthControl } from "@/components/editor/study-image-width-control";
import { useImageDrag } from "@/hooks/use-image-drag";
import { useImageResize } from "@/hooks/use-image-resize";
import { useFloatingDismiss } from "@/hooks/use-floating-dismiss";
import { getAdjacentMoveTarget, moveBlock } from "@/lib/editor/block-move";
import {
  IMAGE_WIDTH_PRESETS,
  MAX_WRAPPED_WIDTH_PERCENT,
  clampImageWidth,
  imageFrameWidth,
  placeBesideText,
  placeOnOwnLine,
  type ImagePlacement,
} from "@/lib/images/layout";
import {
  getLoadedStudyImage,
  resolveStudyImageUrl,
  type ResolvedStudyImage,
} from "@/lib/images/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ImageAlignment } from "@/types/database";

const ALIGNMENTS = [
  { value: "left", label: "Align image left", Icon: AlignLeft },
  { value: "center", label: "Align image center", Icon: AlignCenter },
  { value: "right", label: "Align image right", Icon: AlignRight },
] as const;

/** An image with lines of text next to it. */
function TextBesideIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="13" y="6" width="8" height="12" rx="1.5" />
      <path d="M3 7h6M3 12h6M3 17h6" />
    </svg>
  );
}

/**
 * Editors where the user tapped an image. An editor can start with its first
 * image selected, and the tools should not show before anyone asked for them.
 */
const editorsWithImageTools = new WeakSet<Editor>();

export function StudyImageNodeView({
  editor,
  getPos,
  node,
  selected,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const { userId } = useWorkspaceAuth();
  const imageId = String(node.attrs.imageId ?? "");
  const align = (node.attrs.align as ImageAlignment) || "center";
  const caption = String(node.attrs.caption ?? "");
  const alt = String(node.attrs.alt ?? "");

  const [attempt, setAttempt] = React.useState(0);
  const [editingText, setEditingText] = React.useState<"caption" | "alt" | null>(null);
  const [replaceOpen, setReplaceOpen] = React.useState(false);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);
  const [, refresh] = React.useReducer((count: number) => count + 1, 0);
  const figureRef = React.useRef<HTMLElement | null>(null);
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const sizeIndicatorRef = React.useRef<HTMLSpanElement | null>(null);

  const width = clampImageWidth(Number(node.attrs.widthPercent ?? 100));
  const wrap = node.attrs.wrap === true && align !== "center";
  const placement: ImagePlacement = { align, wrap, widthPercent: width, breakBefore: node.attrs.breakBefore === true, offsetX: Number(node.attrs.offsetX ?? 0), offsetY: Number(node.attrs.offsetY ?? 0) };
  useImageExtent(figureRef, `${placement.offsetX}/${placement.offsetY}/${width}/${wrap}/${caption}`);
  const showTools = selected && (editor.isFocused || editorsWithImageTools.has(editor));

  const selectImage = () => {
    const pos = getPos();
    if (pos === undefined) return;
    editorsWithImageTools.add(editor);
    editor.commands.setNodeSelection(pos);
    refresh();
  };

  const deselectImage = () => {
    editorsWithImageTools.delete(editor);
    setEditingText(null);
    refresh();
    const pos = getPos();
    if (!selected || pos === undefined || editor.isDestroyed) return;
    const { doc, tr } = editor.state;
    // Back to a text cursor beside the image, so nothing can replace it.
    const next =
      Selection.findFrom(doc.resolve(pos + node.nodeSize), 1, true) ??
      Selection.findFrom(doc.resolve(pos), -1, true);
    if (next) editor.view.dispatch(tr.setSelection(next));
  };

  const requestKey = `${userId}:${imageId}:${attempt}`;
  const [fetchState, setFetchState] = React.useState<{
    key: string;
    resolved: ResolvedStudyImage | null;
    error: boolean;
  }>(() => {
    // Moving an image creates this again; it should not flash while loading.
    const loaded = getLoadedStudyImage(userId, imageId);
    return { key: loaded ? requestKey : "", resolved: loaded, error: false };
  });

  React.useEffect(() => {
    if (!userId || !imageId) return;
    let cancelled = false;

    void resolveStudyImageUrl(userId, imageId)
      .then((res) => {
        if (cancelled) return;
        setFetchState({ key: requestKey, resolved: res, error: !res });
      })
      .catch(() => {
        if (!cancelled) {
          setFetchState({ key: requestKey, resolved: null, error: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userId, imageId, requestKey]);

  const resolved = fetchState.key === requestKey ? fetchState.resolved : null;
  const error = fetchState.key === requestKey ? fetchState.error : false;
  const resize = useImageResize({
    width, wrap, align, size: resolved, figureRef, frameRef, indicatorRef: sizeIndicatorRef,
    commit: (widthPercent) => updateAttributes({ widthPercent, breakBefore: false }),
  });

  const { setSurface, dragging, onPointerDown, consumeDragClick } = useImageDrag({
    editor,
    getPos,
    placement,
    size: resolved,
    onMoved: () => editorsWithImageTools.add(editor),
  });

  const imageLayerId = useFloatingDismiss({
    open: showTools || editingText !== null,
    enabled: !replaceOpen && !lightboxOpen && !dragging,
    refs: [figureRef],
    ignoreSelectors: ["[data-editor-chrome='true']"],
    dismissOnConflict: false,
    onDismiss: (reason) => {
      // Selecting the image focuses the notes it is in; that is not leaving it.
      if (reason === "focus-outside" && document.activeElement === editor.view.dom) return;
      deselectImage();
    },
  });

  const findMoveTarget = (direction: -1 | 1) => {
    const pos = getPos();
    return pos === undefined ? null : getAdjacentMoveTarget(editor.state.doc, pos, direction);
  };
  const moveImage = (direction: -1 | 1) => {
    const pos = getPos();
    const target = findMoveTarget(direction);
    if (pos === undefined || target === null) return;
    const tr = moveBlock(editor.state, pos, target, { offsetX: 0, offsetY: 0 });
    if (!tr) return;
    editorsWithImageTools.add(editor);
    editor.view.dispatch(tr.scrollIntoView());
  };

  return (
    <NodeViewWrapper
      ref={figureRef}
      as="figure"
      contentEditable={false}
      data-image-dragging={dragging ? "" : undefined}
      data-image-wrap={wrap ? "" : undefined}
      data-image-align={align}
      data-image-break={wrap && placement.breakBefore ? "" : undefined}
      style={{ ...(wrap ? { width: imageFrameWidth(width, resolved, true) } : {}), left: `${(placement.offsetX ?? 0) * 100}%`, top: placement.offsetY ?? 0 }}
      className={cn(
        "relative w-full select-none",
        // Float the whole node: nested floats in full-width, zero-height
        // wrappers can paint later images underneath earlier paragraphs.
        wrap ? "my-0" : "my-4 clear-both"
      )}
    >
      <div
        data-image-box=""
        className="relative"
      >
        <div
          ref={frameRef}
          data-image-frame=""
          className={cn(
            "relative",
            !wrap && (align === "left" ? "mr-auto" : align === "right" ? "ml-auto" : "mx-auto")
          )}

          style={wrap ? undefined : { width: imageFrameWidth(width, resolved) }}
        >
          {resolved ? (
            <button
              ref={setSurface}
              type="button"
              // Keeps the cursor and the phone keyboard as they are.
              onMouseDown={(event) => event.preventDefault()}
              onPointerDown={onPointerDown}
              onClick={(event) => {
                if (consumeDragClick()) return;
                selectImage();
                // Lets Delete and the arrow keys work. Not on touch, where
                // focusing would open the phone keyboard.
                if ((event.nativeEvent as PointerEvent).pointerType !== "touch") {
                  editor.view.focus();
                }
              }}
              onDoubleClick={() => setLightboxOpen(true)}
              // A long press lifts the image instead of opening the browser menu.
              onContextMenu={(event) => event.preventDefault()}
              aria-label={`Image${caption || alt ? `: ${caption || alt}` : ""}. Select to edit, or hold and drag to move`}
              className={cn(
                "block w-full cursor-grab overflow-hidden rounded-[12px] [-webkit-touch-callout:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
                showTools && "ring-2 ring-brand"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolved.url}
                alt=""
                width={resolved.width}
                height={resolved.height}
                draggable={false}
                className="pointer-events-none block h-auto w-full"
              />
            </button>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-[12px] border border-border bg-surface-subtle px-4 py-8 text-center">
              <ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              <p className="text-xs text-muted-foreground">Could not load image preview.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setAttempt((a) => a + 1)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => deleteNode()}
                >
                  Remove
                </Button>
              </div>
            </div>
          ) : (
            <div className="folio-skeleton h-40 w-full rounded-[12px]" />
          )}

          <span
            ref={sizeIndicatorRef}
            hidden
            aria-hidden="true"
            className="folio-image-size-indicator pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-border-strong bg-popover px-3 py-1 text-xs font-medium tabular-nums text-popover-foreground shadow-sm"
          />

          {showTools && resolved && !dragging ? (
            <button
              type="button"
              data-editor-chrome="true"
              data-corner={align === "right" ? "left" : "right"}
              aria-label="Resize image"
              aria-keyshortcuts="ArrowLeft ArrowRight"
              onPointerDown={resize.onCornerPointerDown}
              onKeyDown={resize.onCornerKeyDown}
              onMouseDown={(event) => event.preventDefault()}
              className="folio-image-resize-handle"
            />
          ) : null}

          {showTools && !dragging && editingText === null ? (
            <StudyImageToolbar parentLayerId={imageLayerId}>
              <StudyImageWidthControl
                width={width}
                max={wrap ? MAX_WRAPPED_WIDTH_PERCENT : 100}
                onPreview={resize.preview}
                onCommit={resize.commit}
                onCancel={resize.cancel}
              />
              <div className="flex items-center gap-0.5">
                {IMAGE_WIDTH_PRESETS.map((preset) => (
                  <ImageToolButton
                    key={preset}
                    label={`Set image width to ${preset}%`}
                    active={width === preset}
                    // Wider than this leaves no room for text beside it.
                    disabled={wrap && preset > MAX_WRAPPED_WIDTH_PERCENT}
                    onClick={() => updateAttributes({ widthPercent: preset, breakBefore: false })}
                  >
                    {preset}%
                  </ImageToolButton>
                ))}
                <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
                <ImageToolButton
                  label="Move image up"
                  disabled={findMoveTarget(-1) === null}
                  onClick={() => moveImage(-1)}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </ImageToolButton>
                <ImageToolButton
                  label="Move image down"
                  disabled={findMoveTarget(1) === null}
                  onClick={() => moveImage(1)}
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </ImageToolButton>
              </div>
              <div className="flex items-center gap-0.5">
                {ALIGNMENTS.map(({ value, label, Icon }) => (
                  <ImageToolButton
                    key={value}
                    label={label}
                    active={align === value}
                    onClick={() =>
                      updateAttributes({ align: value, wrap: wrap && value !== "center", offsetX: 0 })
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </ImageToolButton>
                ))}
                <ImageToolButton
                  label="Text beside image"
                  active={wrap}
                  onClick={() =>
                    updateAttributes(
                      wrap
                        ? placeOnOwnLine(placement)
                        : placeBesideText(placement, align === "left" ? "left" : "right")
                    )
                  }
                >
                  <TextBesideIcon className="h-4 w-4" />
                </ImageToolButton>
                <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
                <ImageToolButton label="Edit caption" onClick={() => setEditingText("caption")}>
                  <Captions className="h-4 w-4" aria-hidden="true" />
                </ImageToolButton>
                <ImageToolButton
                  label="Zoom image preview"
                  disabled={!resolved}
                  onClick={() => setLightboxOpen(true)}
                >
                  <Expand className="h-4 w-4" aria-hidden="true" />
                </ImageToolButton>
                <ImageToolButton label="Replace image" onClick={() => setReplaceOpen(true)}>
                  <Replace className="h-4 w-4" aria-hidden="true" />
                </ImageToolButton>
                <ImageToolButton
                  label="Remove image"
                  onClick={() => deleteNode()}
                  className="text-destructive-text hover:text-destructive-text"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </ImageToolButton>
              </div>
            </StudyImageToolbar>
          ) : null}
        </div>

        {editingText ? (
          <div
            data-editor-chrome="true"
            className="mt-1.5 flex flex-col items-center"
          >
            <input
              key={editingText}
              autoFocus
              value={editingText === "caption" ? caption : alt}
              onChange={(event) => updateAttributes({ [editingText]: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                setEditingText(null);
              }}
              placeholder={
                editingText === "caption" ? "Write a caption" : "Describe the image for screen readers"
              }
              aria-label={editingText === "caption" ? "Image caption" : "Image description"}
              maxLength={300}
              enterKeyHint="done"
              className="h-11 w-full min-w-0 rounded-none border-0 border-b border-border-strong bg-transparent px-1 text-center text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-brand sm:h-9 sm:text-sm"
            />
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setEditingText(editingText === "caption" ? "alt" : "caption")}
              className="h-8 cursor-pointer rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
            >
              {editingText === "caption" ? "Add a description instead" : "Back to caption"}
            </button>
          </div>
        ) : caption ? (
          <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => {
                selectImage();
                setEditingText("caption");
              }}
              aria-label={`Edit caption: ${caption}`}
              className="max-w-full cursor-text break-words rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {caption}
            </button>
          </figcaption>
        ) : null}
      </div>

      <ImagePickerDialog
        open={replaceOpen}
        onOpenChange={setReplaceOpen}
        userId={userId}
        title="Replace image"
        onSelectImage={(sel) => {
          updateAttributes({
            imageId: sel.imageId,
            alt: sel.alt ?? alt,
          });
        }}
      />

      {resolved ? (
        <StudyImageLightbox
          open={lightboxOpen}
          onOpenChange={setLightboxOpen}
          src={resolved.url}
          alt={alt}
          caption={caption}
        />
      ) : null}
    </NodeViewWrapper>
  );
}
