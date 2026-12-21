"use client";

import * as React from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { notifyFloatingLayerOpened } from "@/lib/ui/floating-dismiss";

interface StudyImageLightboxProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  alt?: string;
  caption?: string;
}

export function StudyImageLightbox({
  open,
  onOpenChange,
  src,
  alt,
  caption,
}: StudyImageLightboxProps) {
  const [zoom, setZoom] = React.useState<1 | 1.5 | 2>(1);
  const lightboxLayerId = React.useId();

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (!next) setZoom(1);
      onOpenChange(next);
    },
    [onOpenChange]
  );

  React.useEffect(() => {
    if (open) {
      notifyFloatingLayerOpened(lightboxLayerId);
    }
  }, [open, lightboxLayerId]);

  useBackNavigationLayer(open, () => {
    handleOpenChange(false);
    return "close";
  });

  const cycleZoom = () => {
    setZoom((prev) => (prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1));
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        onClick={(event) => event.stopPropagation()}
        className="max-w-[94vw] sm:max-w-[90vw] w-fit max-h-[92vh] p-0 overflow-hidden bg-card border-border-strong gap-0"
      >
        <DialogTitle className="sr-only">
          {alt || caption || "Study image preview"}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Full-size preview of the study image. Use the zoom controls or press Escape to close.
        </DialogDescription>

        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 pr-14">
          <p className="truncate text-xs font-medium text-muted-foreground max-w-[55vw]">
            {caption || alt || "Image preview"}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={cycleZoom}
              className="h-8 px-2.5 text-xs"
              aria-label={zoom === 2 ? "Reset zoom" : "Zoom in"}
            >
              {zoom === 2 ? (
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{Math.round(zoom * 100)}%</span>
            </Button>
          </div>
        </div>

        <div className="overflow-auto max-h-[78vh] flex items-center justify-center bg-surface-subtle p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt || caption || "Study image"}
            onClick={cycleZoom}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: "center center",
            }}
            className="max-h-[70vh] max-w-[84vw] object-contain rounded-[12px] transition-transform duration-200 cursor-zoom-in"
          />
        </div>

        {caption ? (
          <div className="border-t border-border px-4 py-2.5 text-center text-xs text-muted-foreground">
            {caption}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
