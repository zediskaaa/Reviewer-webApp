"use client";

import * as React from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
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
import { useFloatingDismiss } from "@/hooks/use-floating-dismiss";
import { resolveStudyImageUrl, type ResolvedStudyImage } from "@/lib/images/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ImageAlignment } from "@/types/database";

const WIDTH_PRESETS = [25, 50, 75, 100] as const;

export function StudyImageNodeView({
  node,
  selected,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const { userId } = useWorkspaceAuth();
  const imageId = String(node.attrs.imageId ?? "");
  const widthPercent = Number(node.attrs.widthPercent ?? 100);
  const align = (node.attrs.align as ImageAlignment) || "center";
  const caption = String(node.attrs.caption ?? "");
  const alt = String(node.attrs.alt ?? "");

  const [attempt, setAttempt] = React.useState(0);
  const [editingMeta, setEditingMeta] = React.useState(false);
  const [replaceOpen, setReplaceOpen] = React.useState(false);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);
  const figureRef = React.useRef<HTMLElement | null>(null);

  useFloatingDismiss({
    open: editingMeta,
    refs: [figureRef],
    ignoreSelectors: ['[role="dialog"]'],
    onDismiss: () => setEditingMeta(false),
  });

  const requestKey = `${userId}:${imageId}:${attempt}`;
  const [fetchState, setFetchState] = React.useState<{
    key: string;
    resolved: ResolvedStudyImage | null;
    error: boolean;
  }>({ key: "", resolved: null, error: false });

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

  const clampedWidth = Math.min(100, Math.max(20, Math.round(widthPercent)));
  const alignClass =
    align === "left"
      ? "mr-auto"
      : align === "right"
        ? "ml-auto"
        : "mx-auto";

  return (
    <NodeViewWrapper
      ref={figureRef}
      as="figure"
      contentEditable={false}
      className={cn(
        "group relative my-4 max-w-full select-none rounded-2xl transition-all",
        alignClass,
        selected && "ring-2 ring-brand ring-offset-2 ring-offset-card"
      )}
      style={{ width: `${clampedWidth}%` }}
    >
      {/* Inline editor toolbar shown when selected or hovered */}
      <div
        className={cn(
          "mb-2 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-border bg-popover/95 px-2 py-1.5 shadow-sm backdrop-blur-sm transition-opacity",
          selected || editingMeta
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
        )}
      >
        <div className="flex items-center gap-0.5">
          {WIDTH_PRESETS.map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => updateAttributes({ widthPercent: pct })}
              className={cn(
                "rounded-lg px-2 py-1 text-[11px] font-medium transition-colors",
                clampedWidth === pct
                  ? "bg-brand-soft text-brand-text"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
              aria-label={`Set image width to ${pct}%`}
            >
              {pct}%
            </button>
          ))}
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => updateAttributes({ align: "left" })}
            aria-label="Align image left"
            className={cn(
              "rounded-lg p-1.5 transition-colors",
              align === "left"
                ? "bg-brand-soft text-brand-text"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <AlignLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => updateAttributes({ align: "center" })}
            aria-label="Align image center"
            className={cn(
              "rounded-lg p-1.5 transition-colors",
              align === "center"
                ? "bg-brand-soft text-brand-text"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <AlignCenter className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => updateAttributes({ align: "right" })}
            aria-label="Align image right"
            className={cn(
              "rounded-lg p-1.5 transition-colors",
              align === "right"
                ? "bg-brand-soft text-brand-text"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <AlignRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            disabled={!resolved}
            aria-label="Zoom image preview"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Expand className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setEditingMeta((v) => !v)}
            aria-label="Edit caption and alt text"
            className={cn(
              "rounded-lg p-1.5 transition-colors",
              editingMeta
                ? "bg-brand-soft text-brand-text"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Captions className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setReplaceOpen(true)}
            aria-label="Replace image"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <Replace className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => deleteNode()}
            aria-label="Remove image"
            className="rounded-lg p-1.5 text-destructive-text hover:bg-destructive-soft transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Image surface (responsive inline preview + tap to zoom) */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-surface-subtle">
        {resolved ? (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={`Zoom image${caption ? `: ${caption}` : alt ? `: ${alt}` : ""}`}
            className="block w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolved.url}
              alt={alt || caption || "Study image"}
              width={resolved.width}
              height={resolved.height}
              className="mx-auto block h-auto max-h-[420px] w-full object-contain"
            />
          </button>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
            <ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <p className="text-xs text-muted-foreground">Could not load image preview.</p>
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
          </div>
        ) : (
          <div className="folio-skeleton h-40 w-full" />
        )}
      </div>

      {/* Caption & alt metadata inputs */}
      {editingMeta ? (
        <div className="mt-2 grid gap-2 rounded-xl border border-border bg-surface-subtle p-2.5 sm:grid-cols-2">
          <Input
            value={caption}
            onChange={(e) => updateAttributes({ caption: e.target.value })}
            placeholder="Caption (shown under image)"
            maxLength={300}
            className="h-8 text-xs"
          />
          <Input
            value={alt}
            onChange={(e) => updateAttributes({ alt: e.target.value })}
            placeholder="Alt text (for screen readers)"
            maxLength={300}
            className="h-8 text-xs"
          />
        </div>
      ) : caption ? (
        <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">
          {caption}
        </figcaption>
      ) : null}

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
