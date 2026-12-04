"use client";

import * as React from "react";
import { ImageOff, RefreshCw } from "lucide-react";
import { resolveStudyImageUrl, type ResolvedStudyImage } from "@/lib/images/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ImageOcclusionMask } from "@/types/database";

interface ImageOcclusionViewerProps {
  userId: string;
  imageId: string;
  masks: ImageOcclusionMask[];
  revealedMaskIds: ReadonlySet<string>;
  /** In hide_all_guess_one mode, highlights the active target mask in brand purple */
  activeMaskId?: string | null;
  onToggleMask?: (maskId: string) => void;
  interactive?: boolean;
  className?: string;
}

export function ImageOcclusionViewer({
  userId,
  imageId,
  masks,
  revealedMaskIds,
  activeMaskId = null,
  onToggleMask,
  interactive = true,
  className,
}: ImageOcclusionViewerProps) {
  const [attempt, setAttempt] = React.useState(0);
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

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-surface-subtle p-8 text-center">
        <ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <p className="text-xs text-muted-foreground">
          Unable to load occluded diagram.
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
    );
  }

  if (!resolved) {
    return <div className="folio-skeleton h-64 w-full rounded-2xl border border-border" />;
  }

  const revealedAnswers = masks
    .map((mask, index) => ({ mask, index }))
    .filter(({ mask }) => revealedMaskIds.has(mask.id) && (mask.answer || mask.label));

  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-2xl border border-border bg-surface-subtle select-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolved.url}
          alt="Image occlusion study diagram"
          width={resolved.width}
          height={resolved.height}
          className="block max-h-[440px] w-auto max-w-full object-contain"
          draggable={false}
        />

        {/* Responsive normalized SVG + interactive overlay */}
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {masks.map((mask) => {
            const isRevealed = revealedMaskIds.has(mask.id);
            const isTarget = activeMaskId === mask.id;
            const x = mask.x * 1000;
            const y = mask.y * 1000;
            const w = mask.width * 1000;
            const h = mask.height * 1000;

            return (
              <rect
                key={mask.id}
                x={x}
                y={y}
                width={w}
                height={h}
                rx={12}
                ry={12}
                fill={
                  isRevealed
                    ? "rgba(22, 163, 74, 0.14)"
                    : isTarget
                      ? "#7054E8"
                      : "#26262E"
                }
                stroke={
                  isRevealed
                    ? "#16A34A"
                    : isTarget
                      ? "#FFFFFF"
                      : "#52525B"
                }
                strokeWidth={isTarget ? 5 : 3}
                strokeDasharray={isRevealed ? "10 6" : undefined}
                style={{
                  transition:
                    "fill 280ms cubic-bezier(0.22, 1, 0.36, 1), stroke 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            );
          })}
        </svg>

        {/* Accessible mask overlays positioned with exact normalized percentages */}
        {masks.map((mask, idx) => {
          const isRevealed = revealedMaskIds.has(mask.id);
          const isTarget = activeMaskId === mask.id;
          const badgeContent = (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold shadow-xs transition-[opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                isTarget
                  ? "bg-white text-[#5B3FD6]"
                  : "bg-black/45 text-white",
                isRevealed
                  ? "scale-90 opacity-0 pointer-events-none"
                  : "scale-100 opacity-100"
              )}
            >
              {mask.label ? `${idx + 1}: ${mask.label}` : `#${idx + 1}`}
            </span>
          );

          const positionStyle: React.CSSProperties = {
            left: `${mask.x * 100}%`,
            top: `${mask.y * 100}%`,
            width: `${mask.width * 100}%`,
            height: `${mask.height * 100}%`,
          };

          if (!interactive) {
            return (
              <div
                key={mask.id}
                style={positionStyle}
                aria-hidden="true"
                className="pointer-events-none absolute flex items-center justify-center rounded-md text-xs font-semibold"
              >
                {badgeContent}
              </div>
            );
          }

          return (
            <button
              key={mask.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMask?.(mask.id);
              }}
              style={positionStyle}
              aria-label={
                isRevealed
                  ? `Mask ${idx + 1} revealed${mask.answer ? `: ${mask.answer}` : ""}`
                  : `Reveal occluded region ${idx + 1}${mask.label ? ` (${mask.label})` : ""}`
              }
              className="absolute flex items-center justify-center rounded-md text-xs font-semibold transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer active:scale-[0.98]"
            >
              {badgeContent}
            </button>
          );
        })}
      </div>

      {revealedAnswers.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-2">
          {revealedAnswers.map(({ mask, index }) => (
            <div
              key={mask.id}
              className="folio-panel-reveal inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success-soft px-3 py-1 text-xs text-success-text"
            >
              <span className="font-bold">#{index + 1}</span>
              {mask.label ? (
                <span className="opacity-80">{mask.label}:</span>
              ) : null}
              <span className="font-medium">
                {mask.answer || mask.label}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
