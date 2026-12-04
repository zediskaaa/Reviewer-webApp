"use client";

import * as React from "react";
import {
  Eye,
  Replace,
  SquareDashedMousePointer,
  X,
} from "lucide-react";
import { DeleteIcon, EditIcon, UploadIcon } from "@/components/icons/folion-icons";
import { ImagePickerDialog } from "@/components/editor/image-picker-dialog";
import { ImageOcclusionViewer } from "@/components/flashcards/image-occlusion-viewer";
import { resolveStudyImageUrl, type ResolvedStudyImage } from "@/lib/images/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ImageOcclusionMask } from "@/types/database";

interface ImageOcclusionEditorProps {
  userId: string;
  imageId: string;
  masks: ImageOcclusionMask[];
  mode: "hide_all_guess_one" | "hide_all_reveal_all";
  onChangeImageId: (imageId: string) => void;
  onChangeMasks: (masks: ImageOcclusionMask[]) => void;
  onChangeMode: (mode: "hide_all_guess_one" | "hide_all_reveal_all") => void;
  /** Optional suggested image IDs from a reviewer note for 1-click reuse */
  suggestedImageIds?: string[];
}

type DragInteraction =
  | {
      kind: "draw";
      startX: number;
      startY: number;
      curX: number;
      curY: number;
    }
  | {
      kind: "move";
      maskId: string;
      offsetX: number;
      offsetY: number;
    }
  | {
      kind: "resize";
      maskId: string;
    };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundNorm(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function ImageOcclusionEditor({
  userId,
  imageId,
  masks,
  mode,
  onChangeImageId,
  onChangeMasks,
  onChangeMode,
  suggestedImageIds = [],
}: ImageOcclusionEditorProps) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [loadedImage, setLoadedImage] = React.useState<{
    key: string;
    resolved: ResolvedStudyImage | null;
  }>({ key: "", resolved: null });
  const [selectedMaskId, setSelectedMaskId] = React.useState<string | null>(
    masks[0]?.id ?? null
  );
  const [previewMode, setPreviewMode] = React.useState(false);
  const [previewRevealed, setPreviewRevealed] = React.useState<Set<string>>(
    () => new Set()
  );
  const [interaction, setInteraction] = React.useState<DragInteraction | null>(
    null
  );

  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const stageWrapperRef = React.useRef<HTMLDivElement | null>(null);
  const maskListRef = React.useRef<HTMLDivElement | null>(null);
  const maskRowRefs = React.useRef<Map<string, HTMLDivElement>>(new Map());
  const prevMaskCountRef = React.useRef<number>(masks.length);
  const lastScrolledImageKeyRef = React.useRef<string>("");
  const imageKey = `${userId}:${imageId}`;

  const getScrollBehavior = React.useCallback((): ScrollBehavior => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return "auto";
    }
    return "smooth";
  }, []);

  React.useEffect(() => {
    if (!userId || !imageId) return;
    let cancelled = false;
    void resolveStudyImageUrl(userId, imageId).then((res) => {
      if (!cancelled) {
        setLoadedImage({ key: imageKey, resolved: res });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, imageId, imageKey]);

  const resolved = loadedImage.key === imageKey ? loadedImage.resolved : null;

  // Auto-scroll smoothly to frame the occlusion canvas, mode options, and mask list
  // as soon as an image loads (keeps the editing workspace aligned cleanly in view).
  React.useEffect(() => {
    if (!resolved || !imageId) return;
    if (lastScrolledImageKeyRef.current === imageKey) return;
    lastScrolledImageKeyRef.current = imageKey;

    const rafId = window.requestAnimationFrame(() => {
      stageWrapperRef.current?.scrollIntoView({
        block: "start",
        behavior: getScrollBehavior(),
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [resolved, imageId, imageKey, getScrollBehavior]);

  // Auto-scroll the mask list smoothly to the bottom whenever a new mask is drawn,
  // and frame the stage + mask list together without scrolling the canvas out of view.
  React.useEffect(() => {
    const prevCount = prevMaskCountRef.current;
    prevMaskCountRef.current = masks.length;
    if (masks.length <= prevCount) return;

    const behavior = getScrollBehavior();
    const rafId = window.requestAnimationFrame(() => {
      const listEl = maskListRef.current;
      if (listEl) {
        listEl.scrollTo({
          top: listEl.scrollHeight,
          behavior,
        });
      }
      if (prevCount === 0) {
        stageWrapperRef.current?.scrollIntoView({
          block: "start",
          behavior,
        });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [masks.length, getScrollBehavior]);

  const scrollMaskRowIntoView = React.useCallback(
    (maskId: string) => {
      const row = maskRowRefs.current.get(maskId);
      if (!row) return;
      row.scrollIntoView({
        block: "nearest",
        behavior: getScrollBehavior(),
      });
    },
    [getScrollBehavior]
  );

  const getNormalizedPoint = (
    e: React.PointerEvent
  ): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((e.clientY - rect.top) / rect.height, 0, 1),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (previewMode || !resolved) return;
    if (e.button !== 0) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setInteraction({
      kind: "draw",
      startX: pt.x,
      startY: pt.y,
      curX: pt.x,
      curY: pt.y,
    });
  };

  const handleMaskPointerDown = (
    e: React.PointerEvent,
    mask: ImageOcclusionMask,
    kind: "move" | "resize"
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    setSelectedMaskId(mask.id);
    scrollMaskRowIntoView(mask.id);
    stageRef.current?.setPointerCapture(e.pointerId);

    if (kind === "move") {
      setInteraction({
        kind: "move",
        maskId: mask.id,
        offsetX: pt.x - mask.x,
        offsetY: pt.y - mask.y,
      });
    } else {
      setInteraction({
        kind: "resize",
        maskId: mask.id,
      });
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interaction) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;

    if (interaction.kind === "draw") {
      setInteraction({ ...interaction, curX: pt.x, curY: pt.y });
      return;
    }

    if (interaction.kind === "move") {
      onChangeMasks(
        masks.map((m) => {
          if (m.id !== interaction.maskId) return m;
          const nextX = clamp(pt.x - interaction.offsetX, 0, 1 - m.width);
          const nextY = clamp(pt.y - interaction.offsetY, 0, 1 - m.height);
          return { ...m, x: roundNorm(nextX), y: roundNorm(nextY) };
        })
      );
      return;
    }

    if (interaction.kind === "resize") {
      onChangeMasks(
        masks.map((m) => {
          if (m.id !== interaction.maskId) return m;
          const nextW = clamp(pt.x - m.x, 0.03, 1 - m.x);
          const nextH = clamp(pt.y - m.y, 0.03, 1 - m.y);
          return { ...m, width: roundNorm(nextW), height: roundNorm(nextH) };
        })
      );
    }
  };

  const handleStagePointerUp = () => {
    if (!interaction) return;
    if (interaction.kind === "draw") {
      const x = Math.min(interaction.startX, interaction.curX);
      const y = Math.min(interaction.startY, interaction.curY);
      const width = Math.abs(interaction.curX - interaction.startX);
      const height = Math.abs(interaction.curY - interaction.startY);

      if (width >= 0.03 && height >= 0.03 && masks.length < 30) {
        const newMask: ImageOcclusionMask = {
          id: `mask_${crypto.randomUUID().slice(0, 8)}`,
          x: roundNorm(x),
          y: roundNorm(y),
          width: roundNorm(clamp(width, 0.03, 1 - x)),
          height: roundNorm(clamp(height, 0.03, 1 - y)),
        };
        onChangeMasks([...masks, newMask]);
        setSelectedMaskId(newMask.id);
      }
    }
    setInteraction(null);
  };

  const updateMaskMeta = (
    maskId: string,
    patch: Partial<Pick<ImageOcclusionMask, "label" | "answer">>
  ) => {
    onChangeMasks(
      masks.map((m) => (m.id === maskId ? { ...m, ...patch } : m))
    );
  };

  const removeMask = (maskId: string) => {
    const remaining = masks.filter((m) => m.id !== maskId);
    onChangeMasks(remaining);
    if (selectedMaskId === maskId) {
      setSelectedMaskId(remaining[0]?.id ?? null);
    }
  };

  const draftRect =
    interaction?.kind === "draw"
      ? {
          x: Math.min(interaction.startX, interaction.curX),
          y: Math.min(interaction.startY, interaction.curY),
          width: Math.abs(interaction.curX - interaction.startX),
          height: Math.abs(interaction.curY - interaction.startY),
        }
      : null;

  return (
    <div className="space-y-4">
      {!imageId ? (
        <div className="rounded-2xl border-2 border-dashed border-border-strong bg-surface-subtle p-6 text-center space-y-3">
          <UploadIcon
            className="mx-auto h-9 w-9 text-brand-text"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-foreground">
            Choose a diagram or image to mask
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <Button type="button" onClick={() => setPickerOpen(true)}>
              <UploadIcon className="h-4 w-4" aria-hidden="true" />
              Select or upload image
            </Button>
            {suggestedImageIds.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => onChangeImageId(suggestedImageIds[0]!)}
              >
                Use reviewer diagram
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <SquareDashedMousePointer
                className="h-4 w-4 text-brand-text shrink-0"
                aria-hidden="true"
              />
              <span>
                {previewMode
                  ? "Tap any mask to test reveal behavior."
                  : "Drag on the image to draw boxes, drag to move, use the corner dot to resize, or tap × to remove."}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setPreviewRevealed(new Set());
                  setPreviewMode((p) => !p);
                }}
              >
                {previewMode ? (
                  <>
                    <EditIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit masks
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Preview ({masks.length})
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setPickerOpen(true)}
              >
                <Replace className="h-3.5 w-3.5" aria-hidden="true" />
                Change image
              </Button>
            </div>
          </div>

          {previewMode ? (
            <ImageOcclusionViewer
              userId={userId}
              imageId={imageId}
              masks={masks}
              revealedMaskIds={previewRevealed}
              activeMaskId={
                mode === "hide_all_guess_one" ? masks[0]?.id ?? null : null
              }
              onToggleMask={(id) => {
                setPreviewRevealed((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
            />
          ) : (
            <div
              ref={stageWrapperRef}
              className="scroll-mt-2 rounded-2xl border border-border bg-surface-subtle p-3 flex justify-center"
            >
              {resolved ? (
                <div
                  ref={stageRef}
                  onPointerDown={handleStagePointerDown}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={handleStagePointerUp}
                  onPointerCancel={() => setInteraction(null)}
                  className="relative inline-block max-w-full cursor-crosshair touch-none select-none overflow-hidden rounded-xl border border-border"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolved.url}
                    alt="Occlusion editing stage"
                    width={resolved.width}
                    height={resolved.height}
                    draggable={false}
                    className="block max-h-[380px] w-auto max-w-full object-contain pointer-events-none"
                  />

                  {/* Existing masks */}
                  {masks.map((mask, index) => {
                    const isSelected = mask.id === selectedMaskId;
                    const nearTopEdge = mask.y < 0.08;
                    const nearRightEdge = mask.x + mask.width > 0.92;
                    const nearLeftEdge = mask.x < 0.08;
                    const nearBottomEdge = mask.y + mask.height > 0.92;
                    const isThinStrip = mask.height < 0.14;
                    return (
                      <div
                        key={mask.id}
                        onPointerDown={(e) =>
                          handleMaskPointerDown(e, mask, "move")
                        }
                        style={{
                          left: `${mask.x * 100}%`,
                          top: `${mask.y * 100}%`,
                          width: `${mask.width * 100}%`,
                          height: `${mask.height * 100}%`,
                        }}
                        className={cn(
                          "absolute flex items-center justify-center rounded-md border-2 cursor-move transition-colors",
                          isSelected
                            ? "border-white bg-brand/85 shadow-sm ring-2 ring-brand"
                            : "border-white/75 bg-[#26262E]/80 hover:bg-brand/75"
                        )}
                      >
                        <span className="pointer-events-none rounded-full bg-black/50 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          #{index + 1}
                        </span>

                        {/* Quick-remove × button on every mask box */}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeMask(mask.id);
                          }}
                          aria-label={`Remove mask ${index + 1}`}
                          title={`Remove mask ${index + 1}`}
                          className={cn(
                            "absolute z-10 inline-flex h-5 w-5 items-center justify-center rounded-full border border-white/90 bg-destructive text-white shadow-sm transition-transform hover:scale-110 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring before:absolute before:-inset-1 before:content-['']",
                            nearTopEdge ? "top-0.5" : "-top-2.5",
                            isThinStrip
                              ? nearLeftEdge
                                ? "left-0.5"
                                : "-left-2.5"
                              : nearRightEdge
                                ? "right-0.5"
                                : "-right-2.5"
                          )}
                        >
                          <X className="h-3 w-3 stroke-[2.75]" aria-hidden="true" />
                        </button>

                        {/* Bottom-right resize handle */}
                        <div
                          onPointerDown={(e) =>
                            handleMaskPointerDown(e, mask, "resize")
                          }
                          aria-label={`Resize mask ${index + 1}`}
                          className={cn(
                            "absolute h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-brand bg-white",
                            nearBottomEdge ? "bottom-0.5" : "-bottom-1.5",
                            nearRightEdge ? "right-0.5" : "-right-1.5"
                          )}
                        />
                      </div>
                    );
                  })}

                  {/* In-progress drawn rectangle */}
                  {draftRect ? (
                    <div
                      style={{
                        left: `${draftRect.x * 100}%`,
                        top: `${draftRect.y * 100}%`,
                        width: `${draftRect.width * 100}%`,
                        height: `${draftRect.height * 100}%`,
                      }}
                      className="pointer-events-none absolute rounded-md border-2 border-dashed border-white bg-brand/50"
                    />
                  ) : null}
                </div>
              ) : (
                <div className="folio-skeleton h-56 w-full rounded-xl" />
              )}
            </div>
          )}

          {/* Review mode selector */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onChangeMode("hide_all_guess_one")}
              className={cn(
                "rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                mode === "hide_all_guess_one"
                  ? "border-brand bg-brand-soft/40"
                  : "border-border bg-card hover:bg-surface-subtle"
              )}
            >
              <p className="text-xs font-semibold text-foreground">
                Hide all, test one by one
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Generates one review card per mask, highlighting the target box.
              </p>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode("hide_all_reveal_all")}
              className={cn(
                "rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                mode === "hide_all_reveal_all"
                  ? "border-brand bg-brand-soft/40"
                  : "border-border bg-card hover:bg-surface-subtle"
              )}
            >
              <p className="text-xs font-semibold text-foreground">
                Hide all, reveal together
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Studies all hidden labels as a single interactive diagram card.
              </p>
            </button>
          </div>

          {/* Mask list with optional label / answer inputs */}
          {masks.length > 0 ? (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                Occlusion masks ({masks.length}) — optional hint label & expected answer
              </Label>
              <div
                ref={maskListRef}
                className="max-h-48 space-y-2 overflow-y-auto overscroll-contain pr-1"
              >
                {masks.map((mask, idx) => (
                  <div
                    key={mask.id}
                    ref={(el) => {
                      if (el) {
                        maskRowRefs.current.set(mask.id, el);
                      } else {
                        maskRowRefs.current.delete(mask.id);
                      }
                    }}
                    onClick={() => setSelectedMaskId(mask.id)}
                    className={cn(
                      "grid grid-cols-[auto_1fr_1fr_auto] items-center gap-2 rounded-xl border p-2 transition-colors",
                      selectedMaskId === mask.id
                        ? "border-brand bg-brand-soft/20"
                        : "border-border bg-card"
                    )}
                  >
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-text">
                      {idx + 1}
                    </span>
                    <Input
                      value={mask.label ?? ""}
                      onChange={(e) =>
                        updateMaskMeta(mask.id, { label: e.target.value })
                      }
                      placeholder="Optional label/hint"
                      maxLength={120}
                      className="h-8 text-xs"
                    />
                    <Input
                      value={mask.answer ?? ""}
                      onChange={(e) =>
                        updateMaskMeta(mask.id, { answer: e.target.value })
                      }
                      placeholder="Optional answer text"
                      maxLength={300}
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive-text hover:bg-destructive-soft"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeMask(mask.id);
                      }}
                      aria-label={`Remove mask ${idx + 1}`}
                    >
                      <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Draw at least one mask on the image above to save this occlusion card.
            </p>
          )}
        </>
      )}

      <ImagePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        userId={userId}
        title="Select image for occlusion"
        onSelectImage={(sel) => {
          onChangeImageId(sel.imageId);
          // Reset masks only if replacing with a different image
          if (sel.imageId !== imageId) {
            onChangeMasks([]);
            setSelectedMaskId(null);
          }
        }}
      />
    </div>
  );
}
