"use client";

import * as React from "react";
import { useImageExtent } from "@/hooks/use-image-extent";
import { Expand, ImageOff, RefreshCw } from "lucide-react";
import { resolveStudyImageUrl, type ResolvedStudyImage } from "@/lib/images/storage";
import { StudyImageLightbox } from "@/components/editor/study-image-lightbox";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { imageFrameWidth } from "@/lib/images/layout";
import type { ImageAlignment } from "@/types/database";

interface StudyImageFigureProps {
  userId: string;
  imageId: string;
  widthPercent?: number;
  align?: ImageAlignment;
  /** Text flows beside the image. */
  wrap?: boolean;
  breakBefore?: boolean;
  offsetX?: number;
  offsetY?: number;
  caption?: string;
  alt?: string;
  interactive?: boolean;
  className?: string;
}

export function StudyImageFigure({
  userId,
  imageId,
  widthPercent = 100,
  align = "center",
  wrap = false,
  breakBefore = false,
  offsetX = 0,
  offsetY = 0,
  caption,
  alt,
  interactive = true,
  className,
}: StudyImageFigureProps) {
  const containerRef = React.useRef<HTMLElement | null>(null);
  const [inView, setInView] = React.useState(
    () => typeof IntersectionObserver === "undefined"
  );
  const [attempt, setAttempt] = React.useState(0);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);

  const requestKey = `${userId}:${imageId}:${attempt}`;
  const [fetchState, setFetchState] = React.useState<{
    key: string;
    resolved: ResolvedStudyImage | null;
    error: boolean;
  }>({ key: "", resolved: null, error: false });

  // Lazy load private image blobs only once the figure approaches the viewport
  React.useEffect(() => {
    if (inView) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "220px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  React.useEffect(() => {
    if (!inView || !userId || !imageId) return;
    let cancelled = false;

    void resolveStudyImageUrl(userId, imageId)
      .then((res) => {
        if (cancelled) return;
        setFetchState({
          key: requestKey,
          resolved: res,
          error: !res,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setFetchState({
            key: requestKey,
            resolved: null,
            error: true,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [inView, userId, imageId, requestKey]);

  const resolved = fetchState.key === requestKey ? fetchState.resolved : null;
  const error = fetchState.key === requestKey ? fetchState.error : false;
  const loading = inView && fetchState.key !== requestKey;

  useImageExtent(containerRef, `${offsetX}/${offsetY}/${widthPercent}/${wrap}/${caption}`);
  const wrapped = wrap && align !== "center";
  const alignClass = wrapped
    ? undefined
    : align === "left"
      ? "my-4 clear-both mr-auto"
      : align === "right"
        ? "my-4 clear-both ml-auto"
        : "my-4 clear-both mx-auto";

  return (
    <>
      <figure
        ref={containerRef}
        data-image-wrap={wrapped ? "" : undefined}
        data-image-align={align}
        data-image-break={wrapped && breakBefore ? "" : undefined}
        className={cn("max-w-full", alignClass, className)}
        style={{ width: imageFrameWidth(widthPercent, resolved, wrapped), position: "relative", left: `${offsetX * 100}%`, top: offsetY }}
      >
        {resolved ? (
          <div className="group relative overflow-hidden rounded-[12px] border border-border bg-surface-subtle">
            {interactive ? (
              <>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={`Zoom image${caption ? `: ${caption}` : alt ? `: ${alt}` : ""}`}
                  className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[12px] cursor-zoom-in"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolved.url}
                    alt={alt || caption || "Study attachment"}
                    width={resolved.width}
                    height={resolved.height}
                    loading="lazy"
                    className="w-full h-auto max-h-[540px] object-contain mx-auto block"
                  />
                </button>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-background border border-border px-2.5 py-1 text-xs font-medium text-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                >
                  <Expand className="h-3 w-3" />
                  Zoom
                </span>
              </>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={resolved.url}
                alt={alt || caption || "Study attachment"}
                width={resolved.width}
                height={resolved.height}
                loading="lazy"
                className="w-full h-auto max-h-[540px] object-contain mx-auto block"
              />
            )}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-[12px] border border-border bg-surface-subtle px-4 py-8 text-center">
            <ImageOff
              className="h-5 w-5 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-xs text-muted-foreground">
              Image unavailable or still syncing.
            </p>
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
          <div
            aria-label={loading ? "Loading image" : "Preparing image"}
            className="folio-skeleton h-48 w-full rounded-[12px] border border-border"
          />
        )}

        {caption ? (
          <figcaption className="mt-2 text-center text-xs text-muted-foreground">
            {caption}
          </figcaption>
        ) : null}
      </figure>

      {resolved && interactive ? (
        <StudyImageLightbox
          open={lightboxOpen}
          onOpenChange={setLightboxOpen}
          src={resolved.url}
          alt={alt}
          caption={caption}
        />
      ) : null}
    </>
  );
}
