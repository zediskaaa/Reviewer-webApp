"use client";

import * as React from "react";
import {
  Loader2,
  Move,
  RotateCcw,
} from "lucide-react";
import { DeleteIcon, UploadIcon } from "@/components/icons/folion-icons";
import {
  compressStudyImage,
  type CompressedImageResult,
} from "@/lib/images/compress";
import {
  DEFAULT_MAX_STORED_IMAGE_BYTES,
  MAX_RAW_UPLOAD_BYTES,
  formatBytes,
  formatLimitBytes,
} from "@/lib/images/config";
import { useResolvedStudyImage } from "@/hooks/use-resolved-study-image";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Keeps the cover image at 100% opacity while applying a ~78%-weighted dark scrim
 * (60% top -> 72% upper-mid -> 84% text/pill zone -> 94% bottom footer) so white
 * foreground text and controls stay WCAG AA readable over both bright and dark photos.
 */
export const SUBJECT_COVER_GRADIENT =
  "linear-gradient(180deg, rgba(11, 11, 16, 0.60) 0%, rgba(11, 11, 16, 0.72) 38%, rgba(11, 11, 16, 0.84) 68%, rgba(11, 11, 16, 0.94) 100%)";

export interface SubjectCoverDraft {
  existingImageId: string | null;
  pendingCompressed: CompressedImageResult | null;
  pendingFilename: string | null;
  pendingPreviewUrl: string | null;
  positionX: number;
  positionY: number;
}

export function createInitialCoverDraft(subject?: {
  cover_image_id?: string | null;
  cover_position_x?: number | null;
  cover_position_y?: number | null;
} | null): SubjectCoverDraft {
  return {
    existingImageId: subject?.cover_image_id ?? null,
    pendingCompressed: null,
    pendingFilename: null,
    pendingPreviewUrl: null,
    positionX: subject?.cover_position_x ?? 50,
    positionY: subject?.cover_position_y ?? 50,
  };
}

export function clampCoverPosition(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.round(Math.min(100, Math.max(0, value)));
}

interface SubjectCoverFieldProps {
  userId: string;
  draft: SubjectCoverDraft;
  onChange: (next: SubjectCoverDraft) => void;
  previewTitle?: string;
  previewSubtitle?: string;
  disabled?: boolean;
  uploadProgress?: number | null;
}

interface DragOrigin {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startPosX: number;
  startPosY: number;
  width: number;
  height: number;
}

export function SubjectCoverField({
  userId,
  draft,
  onChange,
  previewTitle,
  previewSubtitle,
  disabled = false,
  uploadProgress = null,
}: SubjectCoverFieldProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const dragOriginRef = React.useRef<DragOrigin | null>(null);

  const [compressing, setCompressing] = React.useState(false);
  const [draggingFile, setDraggingFile] = React.useState(false);
  const [repositioning, setRepositioning] = React.useState(false);
  const [fieldError, setFieldError] = React.useState<string | null>(null);

  const resolvedExisting = useResolvedStudyImage(
    userId,
    draft.pendingPreviewUrl ? null : draft.existingImageId
  );

  const previewUrl = draft.pendingPreviewUrl ?? resolvedExisting?.url ?? null;
  const hasCover = Boolean(draft.pendingPreviewUrl || draft.existingImageId);
  const isCentered = draft.positionX === 50 && draft.positionY === 50;

  const openFilePicker = () => {
    if (disabled || compressing) return;
    fileInputRef.current?.click();
  };

  const handleSelectedFile = async (file: File | null | undefined) => {
    if (!file || disabled || compressing) return;
    setFieldError(null);
    setCompressing(true);

    try {
      const compressed = await compressStudyImage(file);
      const nextPreviewUrl = URL.createObjectURL(compressed.blob);
      if (draft.pendingPreviewUrl) {
        URL.revokeObjectURL(draft.pendingPreviewUrl);
      }
      onChange({
        existingImageId: null,
        pendingCompressed: compressed,
        pendingFilename: file.name || "subject-cover",
        pendingPreviewUrl: nextPreviewUrl,
        positionX: 50,
        positionY: 50,
      });
    } catch (err) {
      setFieldError(
        err instanceof Error
          ? err.message
          : "Could not process image. Use JPG, PNG, or WebP."
      );
    } finally {
      setCompressing(false);
    }
  };

  const handleRemove = () => {
    if (disabled || compressing) return;
    setFieldError(null);
    if (draft.pendingPreviewUrl) {
      URL.revokeObjectURL(draft.pendingPreviewUrl);
    }
    onChange({
      existingImageId: null,
      pendingCompressed: null,
      pendingFilename: null,
      pendingPreviewUrl: null,
      positionX: 50,
      positionY: 50,
    });
  };

  const handleCenter = () => {
    if (disabled || compressing) return;
    onChange({
      ...draft,
      positionX: 50,
      positionY: 50,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || compressing || !previewUrl) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPosX: draft.positionX,
      startPosY: draft.positionY,
      width: rect.width,
      height: rect.height,
    };
    setRepositioning(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;

    const dx = e.clientX - origin.startClientX;
    const dy = e.clientY - origin.startClientY;

    const nextX = clampCoverPosition(
      origin.startPosX - (dx / origin.width) * 100
    );
    const nextY = clampCoverPosition(
      origin.startPosY - (dy / origin.height) * 100
    );

    if (nextX !== draft.positionX || nextY !== draft.positionY) {
      onChange({
        ...draft,
        positionX: nextX,
        positionY: nextY,
      });
    }
  };

  const endPointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragOriginRef.current = null;
    setRepositioning(false);
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || compressing || !previewUrl) return;
    const step = e.shiftKey ? 1 : 5;
    let nextX = draft.positionX;
    let nextY = draft.positionY;

    if (e.key === "ArrowLeft") nextX = clampCoverPosition(draft.positionX + step);
    else if (e.key === "ArrowRight")
      nextX = clampCoverPosition(draft.positionX - step);
    else if (e.key === "ArrowUp")
      nextY = clampCoverPosition(draft.positionY + step);
    else if (e.key === "ArrowDown")
      nextY = clampCoverPosition(draft.positionY - step);
    else if (e.key === "Home" || e.key === "0") {
      nextX = 50;
      nextY = 50;
    } else {
      return;
    }

    e.preventDefault();
    if (nextX !== draft.positionX || nextY !== draft.positionY) {
      onChange({
        ...draft,
        positionX: nextX,
        positionY: nextY,
      });
    }
  };

  const trimmedTitle = previewTitle?.trim();
  const trimmedSubtitle = previewSubtitle?.trim();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="subj-cover-input">Cover image</Label>
        <span className="text-xs text-muted-foreground">Optional</span>
      </div>

      <input
        ref={fileInputRef}
        id="subj-cover-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled || compressing}
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          void handleSelectedFile(picked);
        }}
      />

      {!hasCover ? (
        <div
          role="button"
          tabIndex={disabled || compressing ? -1 : 0}
          aria-label="Upload cover image"
          aria-disabled={disabled || compressing}
          onClick={openFilePicker}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openFilePicker();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !compressing) setDraggingFile(true);
          }}
          onDragLeave={() => setDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDraggingFile(false);
            const dropped = e.dataTransfer.files?.[0];
            void handleSelectedFile(dropped);
          }}
          className={cn(
            "flex min-h-[120px] w-full flex-col items-center justify-center gap-1.5 rounded-[16px] border border-dashed px-4 py-5 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            draggingFile
              ? "border-brand bg-brand-soft/35"
              : "border-border-strong bg-surface-subtle/55 hover:border-brand/60 hover:bg-surface-subtle",
            disabled || compressing
              ? "pointer-events-none opacity-60"
              : "cursor-pointer"
          )}
        >
          {compressing ? (
            <>
              <Loader2
                className="h-5 w-5 animate-spin text-brand-text"
                aria-hidden="true"
              />
              <span className="text-sm font-medium text-foreground">
                Optimizing image...
              </span>
            </>
          ) : (
            <>
              <UploadIcon
                className="h-7 w-7 text-brand-text"
                aria-hidden="true"
              />
              <span className="text-sm font-medium text-foreground">
                Upload cover image
              </span>
              <span className="text-xs text-muted-foreground">
                JPG, PNG, WebP · Max {formatLimitBytes(MAX_RAW_UPLOAD_BYTES)}{" "}
                file · Saved up to{" "}
                {formatLimitBytes(DEFAULT_MAX_STORED_IMAGE_BYTES)}{" "}
                (auto-compressed)
              </span>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div
            ref={stageRef}
            role="group"
            tabIndex={disabled || compressing ? -1 : 0}
            aria-label={`Cover preview positioned at ${draft.positionX}% horizontal, ${draft.positionY}% vertical. Drag or use arrow keys to reposition.`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endPointerDrag}
            onPointerCancel={endPointerDrag}
            onKeyDown={handleStageKeyDown}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled && !compressing) setDraggingFile(true);
            }}
            onDragLeave={() => setDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDraggingFile(false);
              const dropped = e.dataTransfer.files?.[0];
              void handleSelectedFile(dropped);
            }}
            className={cn(
              "relative h-[156px] sm:h-[168px] w-full overflow-hidden rounded-[18px] border bg-[#121218] select-none touch-none transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              draggingFile
                ? "border-brand ring-2 ring-brand/40"
                : "border-border",
              disabled || compressing
                ? "opacity-75"
                : repositioning
                  ? "cursor-grabbing"
                  : "cursor-grab"
            )}
          >
            {previewUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Subject cover preview"
                  draggable={false}
                  style={{
                    objectPosition: `${draft.positionX}% ${draft.positionY}%`,
                  }}
                  className="h-full w-full object-cover transition-opacity duration-200 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  style={{ background: SUBJECT_COVER_GRADIENT }}
                  className="pointer-events-none absolute inset-0"
                />
              </>
            ) : (
              <div className="folio-skeleton h-full w-full" />
            )}

            {/* Minimal drag hint pill */}
            <div className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white/95 backdrop-blur-md">
              <Move className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                {repositioning
                  ? `${draft.positionX}% · ${draft.positionY}%`
                  : "Drag to reposition"}
              </span>
            </div>

            {/* Live card typography framing reference */}
            {trimmedTitle || trimmedSubtitle ? (
              <div className="pointer-events-none absolute inset-x-3.5 bottom-3 space-y-0.5">
                {trimmedTitle ? (
                  <p className="truncate text-sm font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                    {trimmedTitle}
                  </p>
                ) : null}
                {trimmedSubtitle ? (
                  <p className="truncate text-xs text-white/80">
                    {trimmedSubtitle}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Optimizing / uploading overlay */}
            {compressing || uploadProgress !== null ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 backdrop-blur-[2px]">
                <Loader2
                  className="h-5 w-5 animate-spin text-white"
                  aria-hidden="true"
                />
                <span className="text-xs font-medium text-white tabular-nums">
                  {compressing
                    ? "Optimizing..."
                    : `Uploading ${uploadProgress}%`}
                </span>
              </div>
            ) : null}
          </div>

          {/* Compact cover actions bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {draft.pendingCompressed
                ? `${formatBytes(draft.pendingCompressed.byteSize)} · ${
                    draft.pendingCompressed.mimeType === "image/webp"
                      ? "WebP"
                      : "JPEG"
                  }`
                : "Saved cover"}
            </span>

            <div className="flex items-center gap-1.5">
              {!isCentered ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled || compressing}
                  onClick={handleCenter}
                  className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Center
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || compressing}
                onClick={openFilePicker}
                className="h-8 gap-1.5 px-3 text-xs"
              >
                <UploadIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Replace
              </Button>
              <Button
                type="button"
                variant="destructiveOutline"
                size="sm"
                disabled={disabled || compressing}
                onClick={handleRemove}
                className="h-8 gap-1 px-2.5 text-xs"
              >
                <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </Button>
            </div>
          </div>
        </div>
      )}

      {fieldError ? (
        <p role="alert" className="text-xs text-destructive-text">
          {fieldError}
        </p>
      ) : null}
    </div>
  );
}
